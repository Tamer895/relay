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
import {
  firebaseAccessFromEnv,
  loadConsultantSnapshot,
  loadConversationContext,
  persistConsultationTurn,
  phoneFromWhatsAppJid,
  runConsultantTurn,
} from "../../consultant-runtime/src/index.js";
import type { ConsultantSnapshot } from "../../consultant-runtime/src/types.js";
import { getConfig } from "./config.js";
import { extractConversationFacts, generateClientReply } from "./gemini.js";
import {
  acquireChatLock,
  appendTurns,
  claimMessage,
  getDialoguePhase,
  getHistory,
  getProfile,
  getStickyModel,
  loadPanelSnapshot,
  releaseChatLock,
  releaseMessage,
  replaceSession,
  savePanelSnapshot,
} from "./session.js";

const UNAVAILABLE_MESSAGE =
  "Извините, AI-автоответчик сейчас временно недоступен. Попробуйте чуть позже — живой менеджер уже получил ваш контакт и скоро свяжется.";
const TEXT_ONLY_MESSAGE = "Пожалуйста, напишите сообщение текстом.";
const OWN_CONTACT_MESSAGE = "Пожалуйста, отправьте свой контакт.";

const config = getConfig();
const access = firebaseAccessFromEnv({
  FIREBASE_PROJECT_ID: config.firebaseProjectId,
  FIREBASE_ORG_ID: config.firebaseOrgId,
  FIREBASE_SERVICE_ACCOUNT: config.firebaseServiceAccount,
});

const GITHUB_VERSION_URL =
  "https://raw.githubusercontent.com/WhiskeySockets/Baileys/master/packages/baileys/src/Defaults/baileys-version.json";
const WA_SW_URL = "https://web.whatsapp.com/sw.js";
const AUTH_DIR = join(process.cwd(), "auth_info");
const PID_PATH = join(process.cwd(), "data", "baileys.pid");
const CONFLICT_RETRY_MS = 5_000;

let startingSocket = false;
let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
let reconnectAttempt = 0;
let conflictCount = 0;
let socketGeneration = 0;
let currentSock: WASocket | undefined;
let shuttingDown = false;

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
  return Boolean(creds.me || creds.account) && creds.registered !== true;
}

function clearAuthState(): void {
  rmSync(AUTH_DIR, { recursive: true, force: true });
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

function parseStartCommand(text: string): { start: boolean; extra?: string } {
  const match = text.trim().match(/^\/?start(?:\s+([\s\S]+))?$/i);
  if (!match) {
    return { start: false };
  }
  const extra = match[1]?.trim();
  return extra ? { start: true, extra } : { start: true };
}

function startUserText(extra?: string): string {
  if (extra) return extra;
  return "The client opened the chat with /start. Write a natural first message. Do not use a canned greeting.";
}

function knownPhoneFromJid(jid: string): string | null {
  if (!jid.endsWith("@s.whatsapp.net") && !jid.endsWith("@c.us")) {
    return null;
  }
  return phoneFromWhatsAppJid(jid);
}

function unwrapContent(message: WAMessage): WAMessageContent | undefined {
  return extractMessageContent(message.message);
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

function digits(value: string): string {
  return value.replace(/\D/g, "");
}

function phoneFromVcard(vcard: string): string | null {
  const waid = vcard.match(/waid=(\d+)/i)?.[1];
  if (waid && waid.length >= 10) {
    return `+${waid}`;
  }
  const tel = vcard.match(/TEL[^:]*:([^\n\r]+)/i)?.[1];
  const phoneDigits = tel ? digits(tel) : "";
  return phoneDigits.length >= 10 ? `+${phoneDigits}` : null;
}

function nameFromVcard(vcard: string, fallback: string): string {
  const fn = vcard.match(/(?:^|\n)FN(?:;[^:\n]*)?:([^\n\r]+)/i)?.[1];
  return (fn || fallback).trim();
}

interface SharedContact {
  name: string;
  phone: string | null;
}

function contactsFromMessage(message: WAMessage): SharedContact[] | null {
  const content = unwrapContent(message);
  if (!content) {
    return null;
  }

  if (content.contactMessage) {
    const vcard = content.contactMessage.vcard ?? "";
    return [{
      name: nameFromVcard(vcard, content.contactMessage.displayName ?? ""),
      phone: vcard ? phoneFromVcard(vcard) : null,
    }];
  }

  if (content.contactsArrayMessage?.contacts?.length) {
    return content.contactsArrayMessage.contacts.map((contact) => {
      const vcard = contact.vcard ?? "";
      return {
        name: nameFromVcard(vcard, contact.displayName ?? ""),
        phone: vcard ? phoneFromVcard(vcard) : null,
      };
    });
  }

  return null;
}

function hasUserFacingContent(message: WAMessage): boolean {
  const content = unwrapContent(message);
  if (!content) {
    return false;
  }
  return Boolean(
    content.conversation ||
      content.extendedTextMessage ||
      content.imageMessage ||
      content.videoMessage ||
      content.audioMessage ||
      content.documentMessage ||
      content.stickerMessage ||
      content.contactMessage ||
      content.contactsArrayMessage ||
      content.locationMessage ||
      content.liveLocationMessage,
  );
}

function phonesMatch(left: string, right: string): boolean {
  return digits(left) === digits(right);
}

async function resolveWhatsAppSnapshot(): Promise<ConsultantSnapshot | null> {
  try {
    const snapshot = await loadConsultantSnapshot(access, "whatsapp", false, { includeKnowledge: true });
    savePanelSnapshot(snapshot);
    return snapshot;
  } catch (error) {
    console.error("panel snapshot load failed", error);
    return loadPanelSnapshot();
  }
}

async function restoreContextIfNeeded(chatId: string): Promise<void> {
  const history = getHistory(chatId);
  const profile = getProfile(chatId);
  if (history.length > 0 && Object.keys(profile).length > 0) return;
  try {
    const restored = await loadConversationContext(access, "whatsapp", chatId);
    if (history.length === 0 && restored.history.length > 0) {
      replaceSession(chatId, {
        history: restored.history,
        profile: Object.keys(profile).length ? profile : restored.profile,
      });
      console.log("session restored", chatId, restored.history.length);
      return;
    }
    if (Object.keys(profile).length === 0 && Object.keys(restored.profile).length > 0) {
      replaceSession(chatId, { profile: restored.profile });
    }
  } catch (error) {
    console.error("session restore failed", error);
  }
}

async function sendText(sock: WASocket, jid: string, text: string): Promise<void> {
  await sock.sendMessage(jid, { text });
}

async function handleText(
  sock: WASocket,
  message: WAMessage,
  text: string,
  extra: {
    knownPhone?: string | null;
    knownName?: string | null;
    messageId?: string | null;
    reopen?: boolean;
  } = {},
): Promise<void> {
  const remoteJid = message.key.remoteJid;
  const chatId = remoteJid;
  const messageId = extra.messageId ?? message.key.id ?? null;
  if (!remoteJid || !chatId) {
    return;
  }

  console.log("msg in", chatId, text.slice(0, 80));

  if (messageId) {
    const claimed = claimMessage(chatId, messageId);
    if (!claimed) {
      console.log("duplicate message", chatId, messageId);
      return;
    }
  }

  const lock = await acquireChatLock(chatId);
  if (!lock) {
    if (messageId) releaseMessage(chatId, messageId);
    throw new Error("chat lock unavailable");
  }

  let replied = false;
  try {
    await sock.sendPresenceUpdate("composing", remoteJid);
    await restoreContextIfNeeded(chatId);
    if (extra.reopen) {
      replaceSession(chatId, { dialoguePhase: "open" });
    }
    const history = getHistory(chatId);
    const preferredModel = getStickyModel(chatId);
    const profile = getProfile(chatId);
    const dialoguePhase = getDialoguePhase(chatId);
    const snapshot = await resolveWhatsAppSnapshot();
    if (!snapshot) {
      throw new Error("panel snapshot unavailable");
    }
    console.log("turn settings", JSON.stringify({
      name: snapshot.config.name,
      tone: snapshot.config.tone,
      replyLength: snapshot.config.replyLength,
      enabled: snapshot.desiredEnabled,
      knowledge: snapshot.knowledge.length,
      fields: snapshot.fields.map((field) => field.id),
    }));

    const knownName = extra.knownName || message.pushName?.trim() || undefined;
    const knownPhone = extra.knownPhone ?? knownPhoneFromJid(chatId);

    const result = await runConsultantTurn({
      access,
      channel: "whatsapp",
      chatId,
      userText: text,
      history,
      profile,
      dialoguePhase,
      snapshot,
      knownPhone,
      knownName,
      messageId,
      generate: async (systemInstruction, clientMessage) => {
        return generateClientReply(
          config,
          history,
          clientMessage,
          preferredModel,
          systemInstruction,
        );
      },
      extract: async (systemInstruction, payload) => {
        return extractConversationFacts(
          config,
          preferredModel,
          systemInstruction,
          payload,
        );
      },
      onReply: async (reply) => {
        await sendText(sock, remoteJid, reply);
        replied = true;
      },
    });

    appendTurns(
      chatId,
      [
        { role: "user", text },
        { role: "model", text: result.reply },
      ],
      result.model,
      result.profile,
      result.dialoguePhase === "closing" || result.dialoguePhase === "ended" || result.dialoguePhase === "open" ? result.dialoguePhase : null,
    );
    if (!replied) {
      await sendText(sock, remoteJid, result.reply);
      replied = true;
    }
  } catch (error) {
    const errMessage = error instanceof Error ? error.message : String(error);
    console.error("consultant turn failed:", errMessage);
    if (!replied) {
      try {
        await sendText(sock, remoteJid, UNAVAILABLE_MESSAGE);
        replied = true;
      } catch (replyError) {
        console.error("whatsapp reply failed", replyError);
      }
    }
    const snapshot = loadPanelSnapshot();
    if (snapshot) {
      try {
        await persistConsultationTurn(access, {
          channel: "whatsapp",
          chatId,
          userText: text,
          replyText: UNAVAILABLE_MESSAGE,
          profile: getProfile(chatId),
          knownPhone: extra.knownPhone ?? knownPhoneFromJid(chatId),
          snapshot,
          messageId,
          connectionStatus: "error",
        });
      } catch (persistError) {
        console.error("failed turn persist failed", persistError);
      }
    }
  } finally {
    try {
      await sock.sendPresenceUpdate("paused", remoteJid);
    } catch (presenceError) {
      console.error("presence reset failed", presenceError);
    }
    releaseChatLock(chatId, lock);
  }
}

async function handleContact(sock: WASocket, message: WAMessage): Promise<void> {
  const remoteJid = message.key.remoteJid;
  const messageId = message.key.id;
  if (!remoteJid) {
    return;
  }

  const contacts = contactsFromMessage(message) ?? [];
  const contact = contacts.length === 1 ? contacts[0] : undefined;
  const senderPhone = knownPhoneFromJid(remoteJid);
  const ownContact =
    Boolean(contact?.phone) &&
    (!senderPhone || phonesMatch(senderPhone, contact!.phone!));

  if (!ownContact || !contact?.phone) {
    if (messageId) {
      const claimed = claimMessage(remoteJid, messageId);
      if (!claimed) {
        console.log("duplicate message", remoteJid, messageId);
        return;
      }
    }
    try {
      await sendText(sock, remoteJid, OWN_CONTACT_MESSAGE);
    } catch (error) {
      if (messageId) releaseMessage(remoteJid, messageId);
      throw error;
    }
    return;
  }

  const text = `Contact shared: ${contact.name} ${contact.phone}`.trim();
  await handleText(sock, message, text, {
    knownPhone: contact.phone,
    knownName: contact.name || message.pushName?.trim() || undefined,
    messageId: message.key.id ?? null,
  });
}

async function handleNonText(sock: WASocket, message: WAMessage): Promise<void> {
  const remoteJid = message.key.remoteJid;
  const messageId = message.key.id;
  if (!remoteJid) {
    return;
  }

  if (messageId) {
    const claimed = claimMessage(remoteJid, messageId);
    if (!claimed) {
      console.log("duplicate message", remoteJid, messageId);
      return;
    }
  }

  const lock = await acquireChatLock(remoteJid);
  if (!lock) {
    if (messageId) releaseMessage(remoteJid, messageId);
    throw new Error("chat lock unavailable");
  }

  try {
    await sendText(sock, remoteJid, TEXT_ONLY_MESSAGE);
  } catch (error) {
    console.error("text-only reply failed", error);
    if (messageId) releaseMessage(remoteJid, messageId);
    throw error;
  } finally {
    releaseChatLock(remoteJid, lock);
  }
}

async function routeMessage(sock: WASocket, message: WAMessage): Promise<void> {
  const text = extractText(message);
  if (text) {
    const start = parseStartCommand(text);
    if (start.start) {
      console.log("cmd start", message.key.remoteJid);
      await handleText(sock, message, startUserText(start.extra), {
        messageId: message.key.id ?? null,
        reopen: true,
      });
      return;
    }
    await handleText(sock, message, text, {
      messageId: message.key.id ?? null,
    });
    return;
  }

  if (contactsFromMessage(message)) {
    await handleContact(sock, message);
    return;
  }

  if (hasUserFacingContent(message)) {
    await handleNonText(sock, message);
  }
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

    let authState = await useMultiFileAuthState(AUTH_DIR);
    if (sessionLooksBroken(authState.state.creds)) {
      console.log("WhatsApp credentials are incomplete. Clearing auth_info and requesting a new QR.");
      clearAuthState();
      authState = await useMultiFileAuthState(AUTH_DIR);
    }

    const sock = makeWASocket({
      auth: authState.state,
      logger: pino({ level: "silent" }),
      version,
      syncFullHistory: false,
    });
    currentSock = sock;

    sock.ev.on("creds.update", authState.saveCreds);

    sock.ev.on("connection.update", (update) => {
      if (generation !== socketGeneration) {
        return;
      }
      const { connection, lastDisconnect, qr } = update;

      if (qr) {
        console.log("\nScan this QR with WhatsApp → Linked devices:\n");
        qrcode.generate(qr, { small: true });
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

    sock.ev.on("messages.upsert", async ({ messages, type }) => {
      if (generation !== socketGeneration) {
        return;
      }
      if (type !== "notify") {
        return;
      }

      if (!config.botEnabled) {
        console.log("BOT_ENABLED=false, ignoring messages");
        return;
      }

      for (const message of messages) {
        if (message.key.fromMe) {
          continue;
        }

        const remoteJid = message.key.remoteJid ?? "";
        if (
          remoteJid.endsWith("@g.us") ||
          remoteJid.endsWith("@broadcast") ||
          remoteJid === "status@broadcast" ||
          remoteJid.endsWith("@newsletter")
        ) {
          continue;
        }

        try {
          await routeMessage(sock, message);
        } catch (error) {
          console.error("Failed to handle message:", shortError(error));
        }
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
  if (!shuttingDown) {
    scheduleReconnect(reconnectDelayMs(undefined));
  }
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
console.log(`Starting ${config.businessName} WhatsApp bot (Baileys)...`);
if (!config.botEnabled) {
  console.log("BOT_ENABLED=false — messages will be ignored until enabled.");
}
void startSock();
