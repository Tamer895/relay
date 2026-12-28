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

const MAX_TURNS = 20;
const SESSION_TTL_MS = 60 * 60 * 24 * 7 * 1000;
const MESSAGE_TTL_MS = 60 * 60 * 24 * 1000;
const SNAPSHOT_TTL_MS = 60 * 60 * 24 * 7 * 1000;
const LOCK_TTL_MS = 90_000;
const LOCK_WAIT_ATTEMPTS = 80;
const STORE_PATH = join(process.cwd(), "data", "sessions.json");
const CLAIMS_PATH = join(process.cwd(), "data", "processed.json");
const SNAPSHOT_PATH = join(process.cwd(), "data", "snapshot.json");

const memoryCache = new Map<string, StoredSession>();
const processedMessages = new Map<string, number>();
const chatLocks = new Map<string, { token: string; expiresAt: number }>();
let storeLoaded = false;
let claimsLoaded = false;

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

export function getHistory(chatId: string): ChatTurn[] {
  return loadSession(chatId).history;
}

export function getStickyModel(chatId: string): string | undefined {
  return loadSession(chatId).stickyModel;
}

export function getProfile(chatId: string): ClientProfile {
  return { ...loadSession(chatId).profile };
}

export function getDialoguePhase(chatId: string): DialoguePhase {
  return loadSession(chatId).dialoguePhase;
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
    const parsed = JSON.parse(readFileSync(CLAIMS_PATH, "utf8")) as Record<string, number>;
    const now = Date.now();
    for (const [key, claimedAt] of Object.entries(parsed)) {
      if (typeof claimedAt === "number" && now - claimedAt <= MESSAGE_TTL_MS) {
        processedMessages.set(key, claimedAt);
      }
    }
  } catch (error) {
    console.error("Failed to load processed.json:", error);
  }
}

function persistClaims(): void {
  mkdirSync(dirname(CLAIMS_PATH), { recursive: true });
  const payload: Record<string, number> = {};
  const now = Date.now();
  for (const [key, claimedAt] of processedMessages.entries()) {
    if (now - claimedAt <= MESSAGE_TTL_MS) payload[key] = claimedAt;
  }
  writeFileSync(CLAIMS_PATH, JSON.stringify(payload, null, 2), "utf8");
}

export function claimMessage(chatId: string, messageId: string): boolean {
  ensureClaimsLoaded();
  const key = claimKey(chatId, messageId);
  const existing = processedMessages.get(key);
  if (existing && Date.now() - existing <= MESSAGE_TTL_MS) {
    return false;
  }
  processedMessages.set(key, Date.now());
  persistClaims();
  return true;
}

export function releaseMessage(chatId: string, messageId: string): void {
  ensureClaimsLoaded();
  processedMessages.delete(claimKey(chatId, messageId));
  persistClaims();
}

export async function acquireChatLock(chatId: string): Promise<string | null> {
  const token = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  for (let attempt = 0; attempt < LOCK_WAIT_ATTEMPTS; attempt += 1) {
    const current = chatLocks.get(chatId);
    if (!current || current.expiresAt <= Date.now()) {
      chatLocks.set(chatId, { token, expiresAt: Date.now() + LOCK_TTL_MS });
      const stored = chatLocks.get(chatId);
      if (stored?.token === token) return token;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  console.error("chat lock timeout", chatId);
  return null;
}

export function releaseChatLock(chatId: string, token: string | null): void {
  if (!token) return;
  const current = chatLocks.get(chatId);
  if (current?.token === token) chatLocks.delete(chatId);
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
