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
const SESSION_KEY_PREFIX = "tg:session:";
const UPDATE_KEY_PREFIX = "tg:update:";
const UPDATE_TTL_SECONDS = 60 * 60 * 24;
const SNAPSHOT_KEY = "tg:snapshot:telegram";
const SNAPSHOT_TTL_SECONDS = 60 * 60 * 24 * 7;
const MESSAGE_KEY_PREFIX = "tg:message:";
const LOCK_KEY_PREFIX = "tg:lock:";
const LOCK_TTL_SECONDS = 60;
const LOCK_WAIT_ATTEMPTS = 16;
const CLAIM_STALE_MS = 60_000;
const PENDING_PERSIST_KEY = "tg:pending-persist";
const PENDING_PERSIST_PREFIX = "tg:pending-persist:";
const SNAPSHOT_FRESH_MS = 30_000;

const memoryCache = new Map<string, StoredSession>();
const processedMessageIds = new Set<string>();
const MAX_PROCESSED_IDS = 2000;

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

export async function readSession(kv: KVNamespace, chatId: string) {
  const session = await loadSession(kv, chatId)
  return {
    history: session.history,
    stickyModel: session.stickyModel,
    profile: {...session.profile},
    dialoguePhase: session.dialoguePhase,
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

type ClaimState = {state: "processing" | "done"; at: number};

function parseClaim(raw: string | null): ClaimState | null {
  if (!raw) return null;
  if (raw === "1") return {state: "done", at: 0};
  try {
    const parsed = JSON.parse(raw) as Partial<ClaimState>;
    if (parsed.state === "processing" || parsed.state === "done") {
      return {state: parsed.state, at: typeof parsed.at === "number" ? parsed.at : 0};
    }
  } catch {
    return {state: "done", at: 0};
  }
  return {state: "done", at: 0};
}

async function claimKey(kv: KVNamespace, key: string): Promise<boolean> {
  const current = parseClaim(await kv.get(key));
  if (current?.state === "done") return false;
  if (current?.state === "processing" && Date.now() - current.at < CLAIM_STALE_MS) return false;
  await kv.put(key, JSON.stringify({state: "processing", at: Date.now()} satisfies ClaimState), {
    expirationTtl: UPDATE_TTL_SECONDS,
  });
  return true;
}

async function completeKey(kv: KVNamespace, key: string): Promise<void> {
  await kv.put(key, JSON.stringify({state: "done", at: Date.now()} satisfies ClaimState), {
    expirationTtl: UPDATE_TTL_SECONDS,
  });
}

export async function claimTelegramMessage(
  kv: KVNamespace,
  chatId: string,
  messageId: string,
): Promise<boolean> {
  return claimKey(kv, `${MESSAGE_KEY_PREFIX}${chatId}:${messageId}`);
}

export async function telegramMessageCompleted(
  kv: KVNamespace,
  chatId: string,
  messageId: string,
): Promise<boolean> {
  return parseClaim(await kv.get(`${MESSAGE_KEY_PREFIX}${chatId}:${messageId}`))?.state === "done";
}

export async function completeTelegramMessage(
  kv: KVNamespace,
  chatId: string,
  messageId: string,
): Promise<void> {
  await completeKey(kv, `${MESSAGE_KEY_PREFIX}${chatId}:${messageId}`);
}

export async function releaseTelegramMessage(
  kv: KVNamespace,
  chatId: string,
  messageId: string,
): Promise<void> {
  await kv.delete(`${MESSAGE_KEY_PREFIX}${chatId}:${messageId}`);
}

const ORDER_KEY_PREFIX = "tg:order:";
const ORDER_WAIT_ATTEMPTS = 40;

function orderKey(chatId: string, messageId: string): string {
  return `${ORDER_KEY_PREFIX}${chatId}:${messageId}`;
}

export async function registerChatMessage(kv: KVNamespace, chatId: string, messageId: string): Promise<void> {
  const key = orderKey(chatId, messageId);
  const current = parseClaim(await kv.get(key));
  if (current?.state === "done") return;
  if (current?.state === "processing" && Date.now() - current.at < CLAIM_STALE_MS) return;
  await kv.put(key, JSON.stringify({state: "processing", at: Date.now()} satisfies ClaimState), {
    expirationTtl: UPDATE_TTL_SECONDS,
  });
}

export async function completeChatMessageOrder(kv: KVNamespace, chatId: string, messageId: string): Promise<void> {
  await kv.put(orderKey(chatId, messageId), JSON.stringify({state: "done", at: Date.now()} satisfies ClaimState), {
    expirationTtl: UPDATE_TTL_SECONDS,
  });
}

export async function waitForEarlierChatMessages(kv: KVNamespace, chatId: string, messageId: string): Promise<void> {
  const currentId = Number(messageId);
  if (!Number.isFinite(currentId)) return;
  const prefix = `${ORDER_KEY_PREFIX}${chatId}:`;
  for (let attempt = 0; attempt < ORDER_WAIT_ATTEMPTS; attempt += 1) {
    let earlierPending = false;
    let cursor: string | undefined;
    do {
      const listed = await kv.list({prefix, cursor});
      for (const key of listed.keys) {
        const earlierId = Number(key.name.slice(prefix.length));
        if (!Number.isFinite(earlierId) || earlierId >= currentId) continue;
        const state = parseClaim(await kv.get(key.name));
        if (state?.state === "processing" && Date.now() - state.at < CLAIM_STALE_MS) {
          earlierPending = true;
          break;
        }
      }
      cursor = listed.list_complete || earlierPending ? undefined : listed.cursor;
    } while (cursor);
    if (!earlierPending) return;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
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

export async function telegramUpdateState(
  kv: KVNamespace,
  updateId: string,
): Promise<"processing" | "done" | null> {
  return parseClaim(await kv.get(`${UPDATE_KEY_PREFIX}${updateId}`))?.state ?? null;
}

export async function claimTelegramUpdate(
  kv: KVNamespace,
  updateId: string,
): Promise<boolean> {
  const key = `${UPDATE_KEY_PREFIX}${updateId}`;
  const current = parseClaim(await kv.get(key));
  if (current?.state === "done") return false;
  if (current?.state === "processing" && Date.now() - current.at < CLAIM_STALE_MS) return false;
  if (!current && !markMessageProcessed(updateId)) return false;
  if (current?.state === "processing") processedMessageIds.add(updateId);
  await kv.put(key, JSON.stringify({state: "processing", at: Date.now()} satisfies ClaimState), {
    expirationTtl: UPDATE_TTL_SECONDS,
  });
  return true;
}

export async function completeTelegramUpdate(
  kv: KVNamespace,
  updateId: string,
): Promise<void> {
  await completeKey(kv, `${UPDATE_KEY_PREFIX}${updateId}`);
}

export async function releaseTelegramUpdate(
  kv: KVNamespace,
  updateId: string,
): Promise<void> {
  processedMessageIds.delete(updateId);
  await kv.delete(`${UPDATE_KEY_PREFIX}${updateId}`);
}

export function markMessageProcessed(messageId: string): boolean {
  if (processedMessageIds.has(messageId)) {
    return false;
  }

  processedMessageIds.add(messageId);

  if (processedMessageIds.size > MAX_PROCESSED_IDS) {
    const oldest = processedMessageIds.values().next().value;
    if (oldest !== undefined) {
      processedMessageIds.delete(oldest);
    }
  }

  return true;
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

export function isPanelSnapshotFresh(snapshot: ConsultantSnapshot): boolean {
  return typeof snapshot.loadedAt === "number" && Date.now() - snapshot.loadedAt < SNAPSHOT_FRESH_MS;
}

export interface PendingPersist {
  id: string;
  payload: Record<string, unknown>;
}

function pendingItem(value: unknown): PendingPersist | null {
  if (!value || typeof value !== "object") return null;
  const item = value as PendingPersist;
  return typeof item.id === "string" && item.payload && typeof item.payload === "object" ? item : null;
}

export async function loadPendingPersists(kv: KVNamespace): Promise<PendingPersist[]> {
  const items: PendingPersist[] = [];
  const legacy = await kv.get(PENDING_PERSIST_KEY);
  if (legacy) {
    try {
      const parsed = JSON.parse(legacy) as unknown;
      if (Array.isArray(parsed)) {
        for (const value of parsed) {
          const item = pendingItem(value);
          if (item) items.push(item);
        }
      }
    } catch {
      // ignore unreadable legacy queue
    }
  }
  let cursor: string | undefined;
  do {
    const listed = await kv.list({prefix: PENDING_PERSIST_PREFIX, cursor});
    for (const key of listed.keys) {
      const raw = await kv.get(key.name);
      if (!raw) continue;
      try {
        const item = pendingItem(JSON.parse(raw));
        if (item && !items.some((existing) => existing.id === item.id)) items.push(item);
      } catch {
        // ignore unreadable item
      }
    }
    cursor = listed.list_complete ? undefined : listed.cursor;
  } while (cursor);
  return items.sort((left, right) => {
    const leftAt = Number(left.payload.queuedAt ?? 0);
    const rightAt = Number(right.payload.queuedAt ?? 0);
    return leftAt - rightAt;
  });
}

export async function savePendingPersist(kv: KVNamespace, item: PendingPersist): Promise<void> {
  const key = `${PENDING_PERSIST_PREFIX}${encodeURIComponent(item.id)}`;
  await kv.put(key, JSON.stringify(item), {expirationTtl: SNAPSHOT_TTL_SECONDS});
}

export async function deletePendingPersist(kv: KVNamespace, id: string): Promise<void> {
  await kv.delete(`${PENDING_PERSIST_PREFIX}${encodeURIComponent(id)}`);
}

export async function clearLegacyPendingPersists(kv: KVNamespace): Promise<void> {
  await kv.delete(PENDING_PERSIST_KEY);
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
