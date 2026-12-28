import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import type { ConsultantSnapshot } from "../../consultant-runtime/src/types.js";

export type ChatRole = "user" | "model";

export interface ChatTurn {
  role: ChatRole;
  text: string;
}

export type ClientProfile = Record<string, string>;

export type DialoguePhase = "open" | "closing" | "ended";

const DIALOGUE_PHASES = new Set<DialoguePhase>(["open", "closing", "ended"]);

interface StoredSession {
  history: ChatTurn[];
  stickyModel?: string;
  profile: ClientProfile;
  dialoguePhase: DialoguePhase;
  updatedAt: number;
}

export interface SessionState {
  history: ChatTurn[];
  stickyModel?: string;
  profile: ClientProfile;
  dialoguePhase: DialoguePhase;
}

type ClaimState = "processing" | "done";

const MAX_TURNS = 20;
const SESSION_TTL_MS = 60 * 60 * 24 * 7 * 1000;
const MESSAGE_TTL_MS = 60 * 60 * 24 * 1000;
const SNAPSHOT_TTL_MS = 60 * 60 * 24 * 7 * 1000;
const STORE_PATH = join(process.cwd(), "data", "sessions.json");
const CLAIMS_PATH = join(process.cwd(), "data", "processed.json");
const SNAPSHOT_PATH = join(process.cwd(), "data", "snapshot.json");
const SENT_PATH = join(process.cwd(), "data", "sent-messages.json");
const PERSIST_QUEUE_PATH = join(process.cwd(), "data", "pending-persist.json");
const SENT_TTL_MS = 60 * 60 * 24 * 1000;
const SENT_LIMIT = 256;

const memoryCache = new Map<string, StoredSession>();
const processedMessages = new Map<string, { state: ClaimState; at: number }>();
const sentMessages = new Map<string, { savedAt: number; message: unknown }>();
let storeLoaded = false;
let claimsLoaded = false;
let sentLoaded = false;

function emptySession(): StoredSession {
  return {
    history: [],
    profile: {},
    dialoguePhase: "open",
    updatedAt: Date.now(),
  };
}

export function normalizeDialoguePhase(
  raw: unknown,
  fallback: DialoguePhase = "open",
): DialoguePhase {
  if (typeof raw !== "string") {
    return fallback;
  }
  const value = raw.trim().toLowerCase() as DialoguePhase;
  return DIALOGUE_PHASES.has(value) ? value : fallback;
}

function trimHistory(history: ChatTurn[]): ChatTurn[] {
  if (history.length <= MAX_TURNS) {
    return history;
  }
  return history.slice(history.length - MAX_TURNS);
}

function normalizeProfile(raw: unknown): ClientProfile {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {};
  }

  const profile: ClientProfile = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof key !== "string" || !key.trim()) {
      continue;
    }
    if (typeof value !== "string") {
      continue;
    }
    const trimmed = value.trim();
    if (!trimmed) {
      continue;
    }
    profile[key.trim()] = trimmed;
  }
  return profile;
}

export function mergeProfileUpdates(
  current: ClientProfile,
  updates?: ClientProfile | null,
): ClientProfile {
  if (!updates) {
    return { ...current };
  }

  const next = { ...current };
  for (const [key, value] of Object.entries(updates)) {
    if (typeof key !== "string" || !key.trim()) {
      continue;
    }
    if (typeof value !== "string") {
      continue;
    }
    const trimmed = value.trim();
    if (!trimmed) {
      continue;
    }
    next[key.trim()] = trimmed;
  }
  return next;
}

function cloneSession(session: StoredSession): StoredSession {
  return {
    history: [...session.history],
    stickyModel: session.stickyModel,
    profile: { ...session.profile },
    dialoguePhase: session.dialoguePhase,
    updatedAt: session.updatedAt,
  };
}

function ensureStoreLoaded(): void {
  if (storeLoaded) {
    return;
  }
  storeLoaded = true;

  if (!existsSync(STORE_PATH)) {
    return;
  }

  try {
    const raw = readFileSync(STORE_PATH, "utf8");
    const parsed = JSON.parse(raw) as Record<string, StoredSession>;
    const now = Date.now();

    for (const [chatId, value] of Object.entries(parsed)) {
      if (!value || typeof value !== "object") {
        continue;
      }
      const updatedAt =
        typeof value.updatedAt === "number" ? value.updatedAt : 0;
      if (updatedAt > 0 && now - updatedAt > SESSION_TTL_MS) {
        continue;
      }

      memoryCache.set(chatId, {
        history: Array.isArray(value.history)
          ? trimHistory(
              value.history.filter(
                (turn): turn is ChatTurn =>
                  (turn?.role === "user" || turn?.role === "model") &&
                  typeof turn?.text === "string",
              ),
            )
          : [],
        stickyModel:
          typeof value.stickyModel === "string"
            ? value.stickyModel
            : undefined,
        profile: normalizeProfile(value.profile),
        dialoguePhase: normalizeDialoguePhase(value.dialoguePhase, "open"),
        updatedAt: updatedAt || now,
      });
    }
  } catch (error) {
    console.error("Failed to load sessions.json:", error);
  }
}

function persistAll(): void {
  ensureStoreLoaded();
  mkdirSync(dirname(STORE_PATH), { recursive: true });

  const payload: Record<string, StoredSession> = {};
  for (const [chatId, session] of memoryCache.entries()) {
    payload[chatId] = {
      history: trimHistory(session.history),
      stickyModel: session.stickyModel,
      profile: { ...session.profile },
      dialoguePhase: session.dialoguePhase,
      updatedAt: session.updatedAt,
    };
  }

  writeFileSync(STORE_PATH, JSON.stringify(payload, null, 2), "utf8");
}

function persistOne(chatId: string, session: StoredSession): void {
  ensureStoreLoaded();
  const next: StoredSession = {
    history: trimHistory(session.history),
    stickyModel: session.stickyModel,
    profile: { ...session.profile },
    dialoguePhase: session.dialoguePhase,
    updatedAt: Date.now(),
  };
  memoryCache.set(chatId, next);
  persistAll();
}

function loadSession(chatId: string): StoredSession {
  ensureStoreLoaded();
  const cached = memoryCache.get(chatId);
  if (cached) {
    return cloneSession(cached);
  }
  const empty = emptySession();
  memoryCache.set(chatId, empty);
  return cloneSession(empty);
}

export function readSession(chatId: string): SessionState {
  const session = loadSession(chatId);
  return {
    history: session.history,
    stickyModel: session.stickyModel,
    profile: session.profile,
    dialoguePhase: session.dialoguePhase,
  };
}

export function getHistory(chatId: string): ChatTurn[] {
  return loadSession(chatId).history;
}

export function getProfile(chatId: string): ClientProfile {
  return { ...loadSession(chatId).profile };
}

export function appendTurns(
  chatId: string,
  turns: ChatTurn[],
  stickyModel?: string,
  profileUpdates?: ClientProfile | null,
  dialoguePhase?: DialoguePhase | null,
): void {
  const session = loadSession(chatId);
  session.history.push(...turns);
  if (stickyModel) {
    session.stickyModel = stickyModel;
  }
  if (profileUpdates) {
    session.profile = mergeProfileUpdates(session.profile, profileUpdates);
  }
  if (dialoguePhase) {
    session.dialoguePhase = normalizeDialoguePhase(
      dialoguePhase,
      session.dialoguePhase,
    );
  }
  persistOne(chatId, session);
}

export function replaceSession(
  chatId: string,
  patch: {
    history?: ChatTurn[];
    profile?: ClientProfile;
    dialoguePhase?: DialoguePhase;
    stickyModel?: string;
  },
): void {
  const session = loadSession(chatId);
  if (patch.history) session.history = trimHistory(patch.history);
  if (patch.profile) session.profile = normalizeProfile(patch.profile);
  if (patch.dialoguePhase) {
    session.dialoguePhase = normalizeDialoguePhase(patch.dialoguePhase, session.dialoguePhase);
  }
  if (patch.stickyModel) session.stickyModel = patch.stickyModel;
  persistOne(chatId, session);
}

function claimKey(chatId: string, messageId: string): string {
  return `${chatId}:${messageId}`;
}

function ensureClaimsLoaded(): void {
  if (claimsLoaded) return;
  claimsLoaded = true;
  if (!existsSync(CLAIMS_PATH)) return;
  try {
    const parsed = JSON.parse(readFileSync(CLAIMS_PATH, "utf8")) as Record<string, unknown>;
    const now = Date.now();
    for (const [key, raw] of Object.entries(parsed)) {
      // Claims still "processing" on disk belong to a run that stopped mid-turn, so the message may be handled again.
      const claim = typeof raw === "number"
        ? { state: "done" as const, at: raw }
        : raw && typeof raw === "object" && (raw as { state?: unknown }).state === "done" && typeof (raw as { at?: unknown }).at === "number"
          ? { state: "done" as const, at: (raw as { at: number }).at }
          : null;
      if (claim && now - claim.at <= MESSAGE_TTL_MS) {
        processedMessages.set(key, claim);
      }
    }
  } catch (error) {
    console.error("Failed to load processed.json:", error);
  }
}

function persistClaims(): void {
  mkdirSync(dirname(CLAIMS_PATH), { recursive: true });
  const payload: Record<string, { state: ClaimState; at: number }> = {};
  const now = Date.now();
  for (const [key, claim] of processedMessages.entries()) {
    if (now - claim.at <= MESSAGE_TTL_MS) payload[key] = claim;
    else processedMessages.delete(key);
  }
  writeFileSync(CLAIMS_PATH, JSON.stringify(payload, null, 2), "utf8");
}

export function claimMessage(chatId: string, messageId: string): boolean {
  ensureClaimsLoaded();
  const key = claimKey(chatId, messageId);
  const existing = processedMessages.get(key);
  if (existing && Date.now() - existing.at <= MESSAGE_TTL_MS) {
    return false;
  }
  processedMessages.set(key, { state: "processing", at: Date.now() });
  persistClaims();
  return true;
}

export function messageClaimState(chatId: string, messageId: string): ClaimState | null {
  ensureClaimsLoaded();
  return processedMessages.get(claimKey(chatId, messageId))?.state ?? null;
}

export function completeMessage(chatId: string, messageId: string): void {
  ensureClaimsLoaded();
  processedMessages.set(claimKey(chatId, messageId), { state: "done", at: Date.now() });
  persistClaims();
}

export function releaseMessage(chatId: string, messageId: string): void {
  ensureClaimsLoaded();
  processedMessages.delete(claimKey(chatId, messageId));
  persistClaims();
}

function isConsultantSnapshot(value: unknown): value is ConsultantSnapshot {
  if (!value || typeof value !== "object") return false;
  const snapshot = value as Partial<ConsultantSnapshot>;
  return Boolean(
    snapshot.config &&
      typeof snapshot.config === "object" &&
      typeof snapshot.desiredEnabled === "boolean",
  );
}

export function savePanelSnapshot(snapshot: ConsultantSnapshot): void {
  mkdirSync(dirname(SNAPSHOT_PATH), { recursive: true });
  writeFileSync(
    SNAPSHOT_PATH,
    JSON.stringify({ savedAt: Date.now(), snapshot }, null, 2),
    "utf8",
  );
}

function ensureSentLoaded(): void {
  if (sentLoaded) return;
  sentLoaded = true;
  if (!existsSync(SENT_PATH)) return;
  try {
    const parsed = JSON.parse(readFileSync(SENT_PATH, "utf8")) as Record<
      string,
      { savedAt?: number; message?: unknown }
    >;
    const now = Date.now();
    for (const [id, row] of Object.entries(parsed)) {
      if (!id || typeof row?.savedAt !== "number" || now - row.savedAt > SENT_TTL_MS) {
        continue;
      }
      if (row.message) {
        sentMessages.set(id, { savedAt: row.savedAt, message: row.message });
      }
    }
  } catch (error) {
    console.error("Failed to load sent-messages.json:", error);
  }
}

function persistSentMessages(): void {
  mkdirSync(dirname(SENT_PATH), { recursive: true });
  const payload: Record<string, { savedAt: number; message: unknown }> = {};
  const rows = [...sentMessages.entries()]
    .sort((left, right) => right[1].savedAt - left[1].savedAt)
    .slice(0, SENT_LIMIT);
  sentMessages.clear();
  for (const [id, row] of rows) {
    sentMessages.set(id, row);
    payload[id] = row;
  }
  writeFileSync(SENT_PATH, JSON.stringify(payload), "utf8");
}

export function rememberSentMessage(id: string, message: unknown): void {
  if (!id || !message) return;
  ensureSentLoaded();
  sentMessages.set(id, { savedAt: Date.now(), message });
  persistSentMessages();
}

export function loadSentMessage(id: string | null | undefined): unknown {
  if (!id) return undefined;
  ensureSentLoaded();
  const row = sentMessages.get(id);
  if (!row) return undefined;
  if (Date.now() - row.savedAt > SENT_TTL_MS) {
    sentMessages.delete(id);
    persistSentMessages();
    return undefined;
  }
  return row.message;
}

export function loadPanelSnapshot(): ConsultantSnapshot | null {
  if (!existsSync(SNAPSHOT_PATH)) return null;
  try {
    const parsed = JSON.parse(readFileSync(SNAPSHOT_PATH, "utf8")) as {
      savedAt?: number;
      snapshot?: unknown;
    };
    if (typeof parsed.savedAt === "number" && Date.now() - parsed.savedAt > SNAPSHOT_TTL_MS) {
      return null;
    }
    return isConsultantSnapshot(parsed.snapshot) ? parsed.snapshot : null;
  } catch {
    return null;
  }
}

export interface PendingPersist {
  id: string;
  inboundOnly: boolean;
  chatId: string;
  userText: string;
  replyText: string;
  profile: ClientProfile;
  knownPhone?: string | null;
  snapshot?: ConsultantSnapshot;
  messageId?: string | null;
  firstResponseMs?: number;
  handoffRequested?: boolean;
  connectionStatus?: "connected" | "error";
  createdAt: number;
}

let persistQueueLoaded = false;
let persistQueue: PendingPersist[] = [];

function ensurePersistQueueLoaded(): void {
  if (persistQueueLoaded) return;
  persistQueueLoaded = true;
  try {
    const raw = JSON.parse(readFileSync(PERSIST_QUEUE_PATH, "utf8")) as unknown;
    const loaded = Array.isArray(raw) ? raw.filter(isPendingPersist) : [];
    const hadSnapshot = loaded.some((item) => Boolean(item.snapshot));
    persistQueue = loaded.map((item) => {
      const { snapshot: _snapshot, ...rest } = item;
      return rest;
    });
    if (hadSnapshot) {
      persistQueueFile();
    }
  } catch {
    persistQueue = [];
  }
}

function isPendingPersist(value: unknown): value is PendingPersist {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<PendingPersist>;
  return typeof item.id === "string"
    && typeof item.chatId === "string"
    && typeof item.userText === "string"
    && typeof item.replyText === "string"
    && typeof item.inboundOnly === "boolean"
    && typeof item.createdAt === "number";
}

function persistQueueFile(): void {
  mkdirSync(dirname(PERSIST_QUEUE_PATH), { recursive: true });
  writeFileSync(PERSIST_QUEUE_PATH, JSON.stringify(persistQueue), "utf8");
}

export function enqueuePersist(item: PendingPersist): void {
  ensurePersistQueueLoaded();
  persistQueue = persistQueue.filter((existing) => existing.id !== item.id);
  const { snapshot: _snapshot, ...stored } = item;
  persistQueue.push(stored);
  persistQueueFile();
}

export function listPendingPersists(): PendingPersist[] {
  ensurePersistQueueLoaded();
  return [...persistQueue];
}

export function removePendingPersist(id: string): void {
  ensurePersistQueueLoaded();
  persistQueue = persistQueue.filter((item) => item.id !== id);
  persistQueueFile();
}

const DELIVERED_OUTBOUND_PATH = join(process.cwd(), "data", "delivered-outbound.json");
let deliveredOutbound: Set<string> | null = null;

function loadDeliveredOutbound(): Set<string> {
  if (deliveredOutbound) return deliveredOutbound;
  deliveredOutbound = new Set();
  try {
    const parsed = JSON.parse(readFileSync(DELIVERED_OUTBOUND_PATH, "utf8")) as unknown;
    if (Array.isArray(parsed)) {
      for (const id of parsed) {
        if (typeof id === "string" && id) deliveredOutbound.add(id);
      }
    }
  } catch {
    deliveredOutbound = new Set();
  }
  return deliveredOutbound;
}

export function wasOutboundDelivered(id: string): boolean {
  return loadDeliveredOutbound().has(id);
}

export function rememberOutboundDelivered(id: string): void {
  const delivered = loadDeliveredOutbound();
  delivered.add(id);
  mkdirSync(dirname(DELIVERED_OUTBOUND_PATH), { recursive: true });
  writeFileSync(DELIVERED_OUTBOUND_PATH, JSON.stringify([...delivered]), "utf8");
}
