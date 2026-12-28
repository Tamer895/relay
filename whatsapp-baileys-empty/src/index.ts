import makeWASocket, {
  DEFAULT_CONNECTION_CONFIG,
  DisconnectReason,
  extractMessageContent,
  fetchLatestWaWebVersion,
  useMultiFileAuthState,
  type AuthenticationCreds,
  type WAMessage,
  type WAMessageContent,
  type WASocket,
  type WAVersion,
} from "@whiskeysockets/baileys";
import { Boom } from "@hapi/boom";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import pino from "pino";
import qrcode from "qrcode-terminal";
import { getConfig } from "./config.js";
import { generateClientReply, pingGemini } from "./gemini.js";
import {
  chatMessageCount,
  getChatTranscript,
  getOldestMessage,
  getStickyModel,
  saveChatMessage,
  setStickyModel,
} from "./history.js";
import { buildSystemInstruction, loadConsultantInstructions } from "./prompt.js";

const config = getConfig();

const GITHUB_VERSION_URL =
  "https://raw.githubusercontent.com/WhiskeySockets/Baileys/master/packages/baileys/src/Defaults/baileys-version.json";
const WA_SW_URL = "https://web.whatsapp.com/sw.js";
const AUTH_DIR = join(process.cwd(), "auth_info");
const PID_PATH = join(process.cwd(), "data", "baileys.pid");
const CONFLICT_RETRY_MS = 5_000;
const HISTORY_FETCH_COUNT = 50;
const HISTORY_FETCH_ROUNDS = 5;
const HISTORY_WAIT_MS = 2_500;
const UNAVAILABLE_MESSAGE =
  "Извините, консультант сейчас временно недоступен. Попробуйте чуть позже.";
const TEXT_ONLY_MESSAGE = "Пожалуйста, напишите сообщение текстом.";

let startingSocket = false;
let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
let reconnectAttempt = 0;
let conflictCount = 0;
let socketGeneration = 0;
let currentSock: WASocket | undefined;
let shuttingDown = false;

const chatQueues = new Map<string, Promise<void>>();
const historyWaiters = new Map<string, Array<() => void>>();
const historyFetchDone = new Set<string>();

function shortError(error: unknown): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }
  if (error && typeof error === "object" && "message" in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string" && message) {
      return message;
    }
  }
  return String(error);
}

function isPidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function acquireProcessLock(): void {
  mkdirSync(join(process.cwd(), "data"), { recursive: true });
  if (existsSync(PID_PATH)) {
    const pid = Number(readFileSync(PID_PATH, "utf8").trim());
    if (Number.isInteger(pid) && pid > 0 && pid !== process.pid && isPidAlive(pid)) {
      console.error("WhatsApp bot is already running. Stop the other npm start first.");
      process.exit(1);
    }
  }
  writeFileSync(PID_PATH, String(process.pid), "utf8");
}

function releaseProcessLock(): void {
  try {
    if (!existsSync(PID_PATH)) {
      return;
    }
    const pid = Number(readFileSync(PID_PATH, "utf8").trim());
    if (pid === process.pid) {
      unlinkSync(PID_PATH);
    }
  } catch (error) {
    console.error("failed to release pid lock", shortError(error));
  }
}

function sessionLooksBroken(creds: AuthenticationCreds): boolean {
  return !creds?.noiseKey || !creds?.signedIdentityKey || !creds?.signedPreKey;
}

function pairingStarted(creds: AuthenticationCreds): boolean {
  return Boolean(creds.me || creds.account);
}

function clearAuthState(): void {
  rmSync(AUTH_DIR, { recursive: true, force: true });
}

async function loadAuthState(): Promise<Awaited<ReturnType<typeof useMultiFileAuthState>>> {
  try {
    const authState = await useMultiFileAuthState(AUTH_DIR);
    if (sessionLooksBroken(authState.state.creds)) {
      console.log("WhatsApp auth files are incomplete. Clearing auth_info and requesting a new QR.");
      clearAuthState();
      return useMultiFileAuthState(AUTH_DIR);
    }
    if (pairingStarted(authState.state.creds)) {
      console.log("WhatsApp pairing credentials found. Reconnecting without a new QR.");
    }
    return authState;
  } catch (error) {
    console.error("WhatsApp auth files are unreadable", shortError(error));
    clearAuthState();
    return useMultiFileAuthState(AUTH_DIR);
  }
}

function closeCurrentSocket(): void {
  const sock = currentSock;
  currentSock = undefined;
  if (!sock) {
    return;
  }
  try {
    sock.ev.removeAllListeners("connection.update");
    sock.ev.removeAllListeners("messages.upsert");
    sock.ev.removeAllListeners("messaging-history.set");
    sock.ev.removeAllListeners("creds.update");
    sock.end(undefined);
  } catch (error) {
    console.error("failed to close WhatsApp socket", shortError(error));
  }
}

function scheduleReconnect(delayMs: number): void {
  if (shuttingDown) {
    return;
  }
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
  }
  reconnectTimer = setTimeout(() => {
    reconnectTimer = undefined;
    void startSock();
  }, delayMs);
}

function isWaVersion(value: unknown): value is WAVersion {
  return (
    Array.isArray(value) &&
    value.length === 3 &&
    value.every((part) => typeof part === "number" && Number.isFinite(part))
  );
}

function parseClientRevision(source: string): WAVersion | null {
  const match = source.match(/\\?"client_revision\\?":\s*(\d+)/);
  if (!match?.[1]) {
    return null;
  }
  const revision = Number(match[1]);
  if (!Number.isFinite(revision) || revision <= 0) {
    return null;
  }
  return [2, 3000, revision];
}

async function fetchText(url: string): Promise<string> {
  const response = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0" },
  });
  if (!response.ok) {
    throw new Error(`${url} ${response.status}`);
  }
  return response.text();
}

async function resolveWaVersion(): Promise<{ version: WAVersion; source: string }> {
  try {
    const latest = await fetchLatestWaWebVersion({});
    if (latest.isLatest && isWaVersion(latest.version)) {
      return { version: latest.version, source: "wa-web" };
    }
    console.error("wa web version lookup failed", shortError(latest.error ?? "stale version"));
  } catch (error) {
    console.error("wa web version lookup failed", shortError(error));
  }

  try {
    const version = parseClientRevision(await fetchText(WA_SW_URL));
    if (version) {
      return { version, source: "sw.js" };
    }
    console.error("sw.js version lookup failed: client_revision missing");
  } catch (error) {
    console.error("sw.js version lookup failed", shortError(error));
  }

  try {
    const response = await fetch(GITHUB_VERSION_URL);
    if (response.ok) {
      const data = (await response.json()) as { version?: unknown };
      if (isWaVersion(data.version)) {
        return { version: data.version, source: "baileys-github" };
      }
    } else {
      console.error("github version lookup failed", response.status);
    }
  } catch (error) {
    console.error("github version lookup failed", shortError(error));
  }

  return {
    version: DEFAULT_CONNECTION_CONFIG.version,
    source: "bundled",
  };
}

function reconnectDelayMs(statusCode: number | undefined): number {
  if (statusCode === DisconnectReason.restartRequired) {
    return 0;
  }
  return Math.min(30_000, 1_000 * 2 ** Math.min(reconnectAttempt, 5));
}

function isPrivateChat(jid: string): boolean {
  return Boolean(jid) &&
    !jid.endsWith("@g.us") &&
    !jid.endsWith("@broadcast") &&
    jid !== "status@broadcast" &&
    !jid.endsWith("@newsletter");
}

function timestampOf(message: WAMessage): number {
  const raw = message.messageTimestamp;
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return raw;
  }
  if (raw && typeof raw === "object" && "toNumber" in raw) {
    const value = (raw as { toNumber: () => number }).toNumber();
    if (Number.isFinite(value)) {
      return value;
    }
  }
  return Math.floor(Date.now() / 1000);
}

function unwrapContent(message: WAMessage): WAMessageContent | undefined {
  return extractMessageContent(message.message) ?? undefined;
}

function captionOf(content: WAMessageContent | null | undefined): string | undefined {
  const caption =
    content?.imageMessage?.caption ||
    content?.videoMessage?.caption ||
    content?.documentMessage?.caption;
  const trimmed = caption?.trim();
  return trimmed || undefined;
}

function extractText(message: WAMessage): string | undefined {
  const content = unwrapContent(message);
  if (!content) {
    return undefined;
  }
  if (content.conversation?.trim()) {
    return content.conversation.trim();
  }
  if (content.extendedTextMessage?.text?.trim()) {
    return content.extendedTextMessage.text.trim();
  }
  return captionOf(content);
}

function messageKind(message: WAMessage): string {
  const content = unwrapContent(message);
  if (!content) {
    return "empty";
  }
  const keys = Object.keys(content).filter((key) => key !== "messageContextInfo");
  return keys[0] ?? "empty";
}

function historyText(message: WAMessage): string | undefined {
  const text = extractText(message);
  if (text) {
    return text;
  }
  const kind = messageKind(message);
  if (kind === "empty") {
    return undefined;
  }
  return `[${kind}]`;
}

function notifyHistoryWaiters(chatId: string): void {
  const waiters = historyWaiters.get(chatId) ?? [];
  historyWaiters.delete(chatId);
  for (const resolve of waiters) {
    resolve();
  }
}

function waitForHistory(chatId: string): Promise<void> {
  return new Promise((resolve) => {
    const waiters = historyWaiters.get(chatId) ?? [];
    const timer = setTimeout(() => {
      const current = historyWaiters.get(chatId) ?? [];
      historyWaiters.set(
        chatId,
        current.filter((item) => item !== onHistory),
      );
      resolve();
    }, HISTORY_WAIT_MS);

    function onHistory(): void {
      clearTimeout(timer);
      resolve();
    }

    waiters.push(onHistory);
    historyWaiters.set(chatId, waiters);
  });
}

function enqueueChat(chatId: string, task: () => Promise<void>): Promise<void> {
  const previous = chatQueues.get(chatId) ?? Promise.resolve();
  const next = previous.then(task, task);
  chatQueues.set(chatId, next.then(() => undefined, () => undefined));
  return next;
}

function rememberMessage(message: WAMessage): { chatId: string; inserted: boolean } | null {
  const chatId = message.key.remoteJid ?? "";
  const messageId = message.key.id;
  if (!isPrivateChat(chatId) || !messageId) {
    return null;
  }

  const text = historyText(message);
  if (!text) {
    return null;
  }

  const inserted = saveChatMessage(chatId, {
    id: messageId,
    fromMe: Boolean(message.key.fromMe),
    text,
    timestamp: timestampOf(message),
  });
  notifyHistoryWaiters(chatId);
  return { chatId, inserted };
}

async function fetchOlderHistory(sock: WASocket, chatId: string): Promise<void> {
  if (historyFetchDone.has(chatId)) {
    return;
  }

  for (let round = 0; round < HISTORY_FETCH_ROUNDS; round += 1) {
    const oldest = getOldestMessage(chatId);
    if (!oldest) {
      break;
    }

    const before = chatMessageCount(chatId);
    try {
      await sock.fetchMessageHistory(
        HISTORY_FETCH_COUNT,
        {
          remoteJid: chatId,
          id: oldest.id,
          fromMe: oldest.fromMe,
        },
        oldest.timestamp,
      );
    } catch (error) {
      console.error("history fetch failed", chatId, shortError(error));
      break;
    }

    await waitForHistory(chatId);
    if (chatMessageCount(chatId) <= before) {
      break;
    }
  }

  historyFetchDone.add(chatId);
}

async function sendText(sock: WASocket, jid: string, text: string): Promise<string | undefined> {
  const sent = await sock.sendMessage(jid, { text });
  return sent?.key.id ?? undefined;
}

async function replyToClient(
  sock: WASocket,
  chatId: string,
  userText: string,
  currentMessageId: string,
): Promise<void> {
  const instructions = loadConsultantInstructions();
  if (!instructions) {
    const sentId = await sendText(sock, chatId, UNAVAILABLE_MESSAGE);
    saveChatMessage(chatId, {
      id: sentId ?? `local-unavailable-${Date.now()}`,
      fromMe: true,
      text: UNAVAILABLE_MESSAGE,
      timestamp: Math.floor(Date.now() / 1000),
    });
    return;
  }

  try {
    await sock.sendPresenceUpdate("composing", chatId);
  } catch (error) {
    console.error("presence composing failed", shortError(error));
  }

  try {
    const transcript = getChatTranscript(chatId, currentMessageId);
    const generated = await generateClientReply(
      config,
      transcript,
      userText,
      getStickyModel(chatId),
      buildSystemInstruction(instructions),
    );
    const sentId = await sendText(sock, chatId, generated.text);
    saveChatMessage(chatId, {
      id: sentId ?? `local-reply-${Date.now()}`,
      fromMe: true,
      text: generated.text,
      timestamp: Math.floor(Date.now() / 1000),
    });
    setStickyModel(chatId, generated.model);
  } catch (error) {
    console.error("consultant turn failed", shortError(error));
    const sentId = await sendText(sock, chatId, UNAVAILABLE_MESSAGE);
    saveChatMessage(chatId, {
      id: sentId ?? `local-unavailable-${Date.now()}`,
      fromMe: true,
      text: UNAVAILABLE_MESSAGE,
      timestamp: Math.floor(Date.now() / 1000),
    });
  } finally {
    try {
      await sock.sendPresenceUpdate("paused", chatId);
    } catch (error) {
      console.error("presence reset failed", shortError(error));
    }
  }
}

async function handleLiveMessage(sock: WASocket, message: WAMessage): Promise<void> {
  const remembered = rememberMessage(message);
  if (!remembered) {
    return;
  }
  const { chatId, inserted } = remembered;
  if (!inserted) {
    console.log("duplicate message", chatId, message.key.id);
    return;
  }

  if (message.key.fromMe) {
    return;
  }

  if (!config.botEnabled) {
    console.log("BOT_ENABLED=false, ignoring reply", chatId);
    return;
  }

  const text = extractText(message);
  const messageId = message.key.id;
  if (!messageId) {
    return;
  }

  await enqueueChat(chatId, async () => {
    await fetchOlderHistory(sock, chatId);
    if (!text) {
      if (historyText(message)) {
        const sentId = await sendText(sock, chatId, TEXT_ONLY_MESSAGE);
        saveChatMessage(chatId, {
          id: sentId ?? `local-text-only-${Date.now()}`,
          fromMe: true,
          text: TEXT_ONLY_MESSAGE,
          timestamp: Math.floor(Date.now() / 1000),
        });
      }
      return;
    }

    console.log("msg in", chatId, text.slice(0, 80));
    await replyToClient(sock, chatId, text, messageId);
  });
}

async function resetBrokenSession(reason: string): Promise<void> {
  console.log(reason);
  closeCurrentSocket();
  clearAuthState();
  conflictCount = 0;
  reconnectAttempt = 0;
  console.log("WhatsApp session ended. Scan a new QR to connect.");
  scheduleReconnect(0);
}

async function startSock(): Promise<void> {
  if (startingSocket || shuttingDown) {
    return;
  }
  startingSocket = true;
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = undefined;
  }

  socketGeneration += 1;
  const generation = socketGeneration;
  closeCurrentSocket();

  try {
    const { version, source } = await resolveWaVersion();
    if (generation !== socketGeneration || shuttingDown) {
      return;
    }
    console.log("whatsapp web version", version.join("."), source);

    const authState = await loadAuthState();

    const sock = makeWASocket({
      auth: authState.state,
      logger: pino({ level: "silent" }),
      version,
      browser: DEFAULT_CONNECTION_CONFIG.browser,
      syncFullHistory: true,
      shouldSyncHistoryMessage: () => true,
    });
    currentSock = sock;

    sock.ev.on("creds.update", authState.saveCreds);

    sock.ev.on("connection.update", (update) => {
      if (generation !== socketGeneration) {
        return;
      }
      const { connection, lastDisconnect, qr, isNewLogin } = update;

      if (qr) {
        console.log("\nScan this QR with WhatsApp → Linked devices:\n");
        qrcode.generate(qr, { small: true });
      }

      if (isNewLogin) {
        console.log("WhatsApp pairing succeeded. Waiting for the required restart.");
      }

      if (connection === "open") {
        reconnectAttempt = 0;
        conflictCount = 0;
        console.log("WhatsApp connected. Bot is ready.");
      }

      if (connection === "close") {
        const error = lastDisconnect?.error as Boom | undefined;
        const statusCode = error?.output?.statusCode;
        console.log(
          "Connection closed.",
          "status:",
          statusCode,
          error?.message ?? "",
        );

        if (statusCode === DisconnectReason.loggedOut) {
          void resetBrokenSession("WhatsApp logged this device out.");
          return;
        }

        if (statusCode === DisconnectReason.restartRequired) {
          console.log("WhatsApp asked to restart after pairing. Reconnecting with saved credentials.");
          scheduleReconnect(0);
          return;
        }

        if (statusCode === DisconnectReason.connectionReplaced) {
          conflictCount += 1;
          closeCurrentSocket();
          if (conflictCount > 1) {
            console.error("WhatsApp session was replaced by another client. Stop the other connection and restart npm start.");
            return;
          }
          scheduleReconnect(CONFLICT_RETRY_MS);
          return;
        }

        const delay = reconnectDelayMs(statusCode);
        reconnectAttempt += 1;
        scheduleReconnect(delay);
      }
    });

    sock.ev.on("messaging-history.set", ({ messages }) => {
      if (generation !== socketGeneration) {
        return;
      }
      let saved = 0;
      for (const message of messages ?? []) {
        if (rememberMessage(message)?.inserted) {
          saved += 1;
        }
      }
      if (saved > 0) {
        console.log("history sync saved", saved);
      }
    });

    sock.ev.on("messages.upsert", ({ messages, type }) => {
      if (generation !== socketGeneration) {
        return;
      }
      if (type !== "notify" && type !== "append") {
        return;
      }

      for (const message of messages) {
        if (type === "append") {
          rememberMessage(message);
          continue;
        }
        void handleLiveMessage(sock, message).catch((error) => {
          console.error("Failed to handle message:", shortError(error));
        });
      }
    });
  } catch (error) {
    console.error("failed to start WhatsApp socket", shortError(error));
    if (generation === socketGeneration) {
      const delay = reconnectDelayMs(undefined);
      reconnectAttempt += 1;
      scheduleReconnect(delay);
    }
  } finally {
    startingSocket = false;
  }
}

function shutdown(signal: string): void {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;
  console.log(`Stopping WhatsApp bot (${signal})`);
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = undefined;
  }
  closeCurrentSocket();
  releaseProcessLock();
  process.exit(0);
}

process.on("unhandledRejection", (reason) => {
  console.error("unhandled rejection", shortError(reason));
});

process.on("uncaughtException", (error) => {
  console.error("uncaught exception", shortError(error));
  if (!shuttingDown) {
    scheduleReconnect(reconnectDelayMs(undefined));
  }
});

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("exit", releaseProcessLock);

acquireProcessLock();
console.log("Starting WhatsApp consultant (Baileys)...");
if (!config.botEnabled) {
  console.log("BOT_ENABLED=false — replies will be ignored until enabled.");
}

void pingGemini(config)
  .then((result) => {
    console.log("gemini ping ok", result.model, result.text.slice(0, 80));
  })
  .catch((error) => {
    console.error("gemini ping failed", shortError(error));
  });
void startSock();
