import makeWASocket, {
  DEFAULT_CONNECTION_CONFIG,
  DisconnectReason,
  fetchLatestWaWebVersion,
  useMultiFileAuthState,
  type WAMessage,
  type WASocket,
  type WAVersion,
  type proto,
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
  markChannelStatus,
  phoneFromWhatsAppJid,
} from "../../consultant-runtime/src/index.js";
import { getConfig } from "./config.js";
import { createWhatsAppConsultant, type WhatsAppTransport } from "./consultant.js";
import {
  contactsFromMessage,
  extractText,
  hasUserFacingContent,
  isPrivateChat,
  messageTimestampMs,
} from "./messages.js";
import { loadSentMessage, rememberSentMessage } from "./session.js";

const DECRYPT_FAILURE_HEADER = "Failed to decrypt message with any known session...";
const DUPLICATE_KEY_ERROR = "Key used already or never filled";
const writeConsoleError = console.error.bind(console);
let pendingDecryptHeader: unknown[] | null = null;
let duplicateDecryptCount = 0;
let duplicateDecryptReported = false;

function flushPendingDecryptHeader(): void {
  if (!pendingDecryptHeader) return;
  const args = pendingDecryptHeader;
  pendingDecryptHeader = null;
  writeConsoleError(...args);
}

// libsignal prints these through console.error for every redelivered message whose key was already used.
console.error = (...args: unknown[]) => {
  const first = typeof args[0] === "string" ? args[0] : "";
  if (first === DECRYPT_FAILURE_HEADER) {
    flushPendingDecryptHeader();
    pendingDecryptHeader = args;
    return;
  }
  if (pendingDecryptHeader && first.startsWith("Session error:")) {
    if (first.includes(DUPLICATE_KEY_ERROR)) {
      pendingDecryptHeader = null;
      duplicateDecryptCount += 1;
      if (!duplicateDecryptReported) {
        duplicateDecryptReported = true;
        writeConsoleError("WhatsApp skipped a repeated message that was already decrypted (key used already). Further repeats are counted and hidden.");
      }
      return;
    }
    flushPendingDecryptHeader();
  } else {
    flushPendingDecryptHeader();
  }
  writeConsoleError(...args);
};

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
const OFFLINE_MESSAGE_MAX_AGE_MS = 2 * 60 * 60 * 1000;
const OUTBOUND_POLL_MS = 60_000;
const PERSIST_RETRY_MS = 60_000;

let startingSocket = false;
let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
let reconnectAttempt = 0;
let conflictCount = 0;
let socketGeneration = 0;
let currentSock: WASocket | undefined;
let shuttingDown = false;
let whatsappReady = false;
let outboundTimer: ReturnType<typeof setInterval> | undefined;
let persistTimer: ReturnType<typeof setInterval> | undefined;
const lidPhones = new Map<string, string>();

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

function socketTransport(): WhatsAppTransport | null {
  const sock = currentSock;
  if (!sock || !whatsappReady || shuttingDown) {
    return null;
  }
  return {
    async sendText(jid, text) {
      const sent = await sock.sendMessage(jid, { text });
      if (sent?.key.id && sent.message) {
        rememberSentMessage(sent.key.id, sent.message);
      }
    },
    async setPresence(jid, state) {
      await sock.sendPresenceUpdate(state, jid);
    },
  };
}

const consultant = createWhatsAppConsultant({ access, config, transport: socketTransport });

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

function clearAuthState(): void {
  rmSync(AUTH_DIR, { recursive: true, force: true });
}

async function loadAuthState() {
  try {
    return await useMultiFileAuthState(AUTH_DIR);
  } catch (error) {
    console.error("WhatsApp auth files are unreadable.", shortError(error));
    clearAuthState();
    console.log("WhatsApp session ended. Scan a new QR to connect.");
    return await useMultiFileAuthState(AUTH_DIR);
  }
}

function closeCurrentSocket(): void {
  whatsappReady = false;
  const sock = currentSock;
  currentSock = undefined;
  if (!sock) {
    return;
  }
  try {
    sock.ev.removeAllListeners("connection.update");
    sock.ev.removeAllListeners("messages.upsert");
    sock.ev.removeAllListeners("creds.update");
    sock.ev.removeAllListeners("chats.phoneNumberShare");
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

function jidUser(jid: string): string {
  return jid.split("@")[0]?.split(":")[0] ?? "";
}

function knownPhoneFromJid(jid: string): string | null {
  if (!jid.endsWith("@s.whatsapp.net") && !jid.endsWith("@c.us")) {
    return null;
  }
  const user = jidUser(jid);
  return user ? phoneFromWhatsAppJid(`${user}@s.whatsapp.net`) : null;
}

function rememberLidPhone(lid: string | null | undefined, phoneJid: string | null | undefined): void {
  if (!lid || !phoneJid) {
    return;
  }
  const phone = knownPhoneFromJid(phoneJid);
  if (!phone) {
    return;
  }
  lidPhones.set(lid, phone);
  const lidUser = jidUser(lid);
  if (lidUser) {
    lidPhones.set(`${lidUser}@lid`, phone);
  }
}

function knownPhoneFromMessage(message: WAMessage): string | null {
  const remoteJid = message.key.remoteJid ?? "";
  const fromRemote = knownPhoneFromJid(remoteJid);
  if (fromRemote) {
    return fromRemote;
  }
  const senderPn = message.key.senderPn;
  if (senderPn) {
    rememberLidPhone(remoteJid, senderPn);
    const fromSender = knownPhoneFromJid(senderPn);
    if (fromSender) {
      return fromSender;
    }
  }
  return lidPhones.get(remoteJid) ?? lidPhones.get(`${jidUser(remoteJid)}@lid`) ?? null;
}

function isFreshOfflineMessage(message: WAMessage): boolean {
  const timestamp = messageTimestampMs(message);
  if (!timestamp) {
    return false;
  }
  if (Date.now() - timestamp > OFFLINE_MESSAGE_MAX_AGE_MS) {
    return false;
  }
  return Boolean(extractText(message) || contactsFromMessage(message) || hasUserFacingContent(message));
}

async function writeConnectionStatus(status: "connected" | "disconnected" | "error"): Promise<void> {
  try {
    await markChannelStatus(access, "whatsapp", status);
  } catch (error) {
    console.error("failed to write WhatsApp connection status", shortError(error));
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

    const authState = await loadAuthState();
    if (authState.state.creds.me) {
      console.log("WhatsApp session has paired credentials. Reconnecting.");
    }

    const sock = makeWASocket({
      auth: authState.state,
      logger: pino({ level: "silent" }),
      version,
      syncFullHistory: false,
      getMessage: async (key) => {
        const stored = loadSentMessage(key.id);
        return stored ? (stored as proto.IMessage) : undefined;
      },
    });
    currentSock = sock;

    sock.ev.on("creds.update", authState.saveCreds);
    sock.ev.on("chats.phoneNumberShare", ({ lid, jid }) => {
      rememberLidPhone(lid, jid);
    });

    sock.ev.on("connection.update", (update) => {
      if (generation !== socketGeneration) {
        return;
      }
      const { connection, lastDisconnect, qr, isNewLogin } = update;

      if (isNewLogin) {
        console.log("WhatsApp pairing succeeded. Expect a restart, then reconnect with saved credentials.");
      }

      if (connection) {
        console.log(
          "WhatsApp connection:",
          connection,
          "me:",
          authState.state.creds.me?.id ?? "none",
        );
      }

      if (qr) {
        console.log("\nScan this QR with WhatsApp → Linked devices:\n");
        qrcode.generate(qr, { small: true });
        void writeConnectionStatus("disconnected");
      }

      if (connection === "open") {
        reconnectAttempt = 0;
        conflictCount = 0;
        whatsappReady = true;
        console.log("WhatsApp connected. Bot is ready.");
        void writeConnectionStatus("connected");
        void consultant.retryPendingPersists().catch((error) => console.error("pending persist retry failed", shortError(error)));
      }

      if (connection === "close") {
        whatsappReady = false;
        void writeConnectionStatus("disconnected");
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

    sock.ev.on("messages.upsert", ({ messages, type }) => {
      if (generation !== socketGeneration) {
        return;
      }
      if (type !== "notify" && type !== "append") {
        return;
      }

      if (!config.botEnabled) {
        console.log("BOT_ENABLED=false, ignoring messages");
        return;
      }

      const incoming = messages
        .filter((message) => !message.key.fromMe)
        .filter((message) => isPrivateChat(message.key.remoteJid ?? ""))
        .filter((message) => type !== "append" || isFreshOfflineMessage(message))
        .sort((left, right) => messageTimestampMs(left) - messageTimestampMs(right));

      for (const message of incoming) {
        void consultant.handleMessage(message, knownPhoneFromMessage(message)).catch((error) => {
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
  flushPendingDecryptHeader();
  if (duplicateDecryptCount > 0) {
    console.log(`Repeated messages skipped during decryption: ${duplicateDecryptCount}`);
  }
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = undefined;
  }
  if (outboundTimer) {
    clearInterval(outboundTimer);
    outboundTimer = undefined;
  }
  if (persistTimer) {
    clearInterval(persistTimer);
    persistTimer = undefined;
  }
  closeCurrentSocket();
  void writeConnectionStatus("disconnected").finally(() => {
    releaseProcessLock();
    process.exit(0);
  });
}

function errorDetails(error: unknown): string {
  if (error instanceof Error) return error.stack || error.message;
  return shortError(error);
}

// Reconnection belongs to connection.update, which fires when the socket actually closes.
// A rejected background request from Baileys must not tear down a working connection.
process.on("unhandledRejection", (reason) => {
  console.error("unhandled rejection", errorDetails(reason));
});

process.on("uncaughtException", (error) => {
  console.error("uncaught exception", errorDetails(error));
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
outboundTimer = setInterval(() => {
  void consultant.dispatchOutbound();
}, OUTBOUND_POLL_MS);
persistTimer = setInterval(() => {
  void consultant.retryPendingPersists().catch((error) => console.error("pending persist retry failed", shortError(error)));
}, PERSIST_RETRY_MS);
