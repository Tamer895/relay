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
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;
const SESSION_KEY_PREFIX = "ig:session:";
const MESSAGE_TTL_SECONDS = 60 * 60 * 24;
const SNAPSHOT_KEY = "ig:snapshot:instagram";
const SNAPSHOT_TTL_SECONDS = 60 * 60 * 24 * 7;
const MESSAGE_KEY_PREFIX = "ig:message:";
const LOCK_KEY_PREFIX = "ig:lock:";
const LOCK_TTL_SECONDS = 90;
const LOCK_WAIT_ATTEMPTS = 80;

const memoryCache = new Map<string, StoredSession>();

function sessionKey(chatId: string): string {
  return `${SESSION_KEY_PREFIX}${chatId}`;
}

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

async function persist(
  kv: KVNamespace,
  chatId: string,
  session: StoredSession,
): Promise<void> {
  const next: StoredSession = {
    history: trimHistory(session.history),
    stickyModel: session.stickyModel,
    profile: { ...session.profile },
    dialoguePhase: session.dialoguePhase,
    updatedAt: Date.now(),
  };
  memoryCache.set(chatId, next);
  await kv.put(sessionKey(chatId), JSON.stringify(next), {
    expirationTtl: SESSION_TTL_SECONDS,
  });
}

export async function loadSession(
  kv: KVNamespace,
  chatId: string,
): Promise<StoredSession> {
  const cached = memoryCache.get(chatId);
  if (cached) {
    return cloneSession(cached);
  }

  const raw = await kv.get(sessionKey(chatId));
  if (!raw) {
    const empty = emptySession();
    memoryCache.set(chatId, empty);
    return cloneSession(empty);
  }

  try {
    const parsed = JSON.parse(raw) as StoredSession;
    const session: StoredSession = {
      history: Array.isArray(parsed.history)
        ? trimHistory(
            parsed.history.filter(
              (turn): turn is ChatTurn =>
                (turn?.role === "user" || turn?.role === "model") &&
                typeof turn?.text === "string",
            ),
          )
        : [],
      stickyModel:
        typeof parsed.stickyModel === "string"
          ? parsed.stickyModel
          : undefined,
      profile: normalizeProfile(parsed.profile),
      dialoguePhase: normalizeDialoguePhase(parsed.dialoguePhase, "open"),
      updatedAt:
        typeof parsed.updatedAt === "number" ? parsed.updatedAt : Date.now(),
    };
    memoryCache.set(chatId, session);
    return cloneSession(session);
  } catch {
    const empty = emptySession();
    memoryCache.set(chatId, empty);
    return cloneSession(empty);
  }
}

export async function getHistory(
  kv: KVNamespace,
  chatId: string,
): Promise<ChatTurn[]> {
  const session = await loadSession(kv, chatId);
  return session.history;
}

export async function getStickyModel(
  kv: KVNamespace,
  chatId: string,
): Promise<string | undefined> {
  const session = await loadSession(kv, chatId);
  return session.stickyModel;
}

export async function getProfile(
  kv: KVNamespace,
  chatId: string,
): Promise<ClientProfile> {
  const session = await loadSession(kv, chatId);
  return { ...session.profile };
}

export async function getDialoguePhase(
  kv: KVNamespace,
  chatId: string,
): Promise<DialoguePhase> {
  const session = await loadSession(kv, chatId);
  return session.dialoguePhase;
}

export async function appendTurns(
  kv: KVNamespace,
  chatId: string,
  turns: ChatTurn[],
  stickyModel?: string,
  profileUpdates?: ClientProfile | null,
  dialoguePhase?: DialoguePhase | null,
): Promise<void> {
  const session = await loadSession(kv, chatId);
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
  await persist(kv, chatId, session);
}

export async function replaceSession(
  kv: KVNamespace,
  chatId: string,
  patch: {
    history?: ChatTurn[];
    profile?: ClientProfile;
    dialoguePhase?: DialoguePhase;
    stickyModel?: string;
  },
): Promise<void> {
  const session = await loadSession(kv, chatId);
  if (patch.history) session.history = trimHistory(patch.history);
  if (patch.profile) session.profile = normalizeProfile(patch.profile);
  if (patch.dialoguePhase) {
    session.dialoguePhase = normalizeDialoguePhase(patch.dialoguePhase, session.dialoguePhase);
  }
  if (patch.stickyModel) session.stickyModel = patch.stickyModel;
  await persist(kv, chatId, session);
}

export async function claimInstagramMessage(
  kv: KVNamespace,
  chatId: string,
  messageId: string,
): Promise<boolean> {
  const key = `${MESSAGE_KEY_PREFIX}${chatId}:${messageId}`;
  if (await kv.get(key)) return false;
  await kv.put(key, "1", { expirationTtl: MESSAGE_TTL_SECONDS });
  return true;
}

export async function releaseInstagramMessage(
  kv: KVNamespace,
  chatId: string,
  messageId: string,
): Promise<void> {
  await kv.delete(`${MESSAGE_KEY_PREFIX}${chatId}:${messageId}`);
}

export async function acquireChatLock(
  kv: KVNamespace,
  chatId: string,
): Promise<string | null> {
  const key = `${LOCK_KEY_PREFIX}${chatId}`;
  const token = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  for (let attempt = 0; attempt < LOCK_WAIT_ATTEMPTS; attempt += 1) {
    const current = await kv.get(key);
    if (!current) {
      await kv.put(key, token, { expirationTtl: LOCK_TTL_SECONDS });
      const stored = await kv.get(key);
      if (stored === token) return token;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  console.error("chat lock timeout", chatId);
  return null;
}

export async function releaseChatLock(
  kv: KVNamespace,
  chatId: string,
  token: string | null,
): Promise<void> {
  if (!token) return;
  const key = `${LOCK_KEY_PREFIX}${chatId}`;
  const current = await kv.get(key);
  if (current === token) await kv.delete(key);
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

export async function savePanelSnapshot(
  kv: KVNamespace,
  snapshot: ConsultantSnapshot,
): Promise<void> {
  await kv.put(SNAPSHOT_KEY, JSON.stringify(snapshot), {
    expirationTtl: SNAPSHOT_TTL_SECONDS,
  });
}

export async function loadPanelSnapshot(
  kv: KVNamespace,
): Promise<ConsultantSnapshot | null> {
  const raw = await kv.get(SNAPSHOT_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    return isConsultantSnapshot(parsed) ? parsed : null;
  } catch {
    return null;
  }
}
