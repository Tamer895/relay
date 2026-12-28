import type { WAMessage } from "@whiskeysockets/baileys";
import {
  dispatchPendingOutbound,
  loadConsultantSnapshot,
  loadConversationContext,
  persistConsultationTurn,
  PERSIST_FAILED_REPLY,
  runConsultantTurn,
} from "../../consultant-runtime/src/index.js";
import type { ConsultantSnapshot, FirebaseAccess, PersistTurnInput } from "../../consultant-runtime/src/types.js";
import type { AppConfig } from "./config.js";
import { extractConversationFacts, generateClientReply } from "./gemini.js";
import {
  contactsFromMessage,
  extractText,
  hasUserFacingContent,
  parseStartCommand,
  phonesMatch,
  startUserText,
} from "./messages.js";
import {
  appendTurns,
  claimMessage,
  completeMessage,
  enqueuePersist,
  getHistory,
  getProfile,
  listPendingPersists,
  loadPanelSnapshot,
  messageClaimState,
  readSession,
  releaseMessage,
  rememberOutboundDelivered,
  removePendingPersist,
  replaceSession,
  savePanelSnapshot,
  wasOutboundDelivered,
  type PendingPersist,
} from "./session.js";

export const UNAVAILABLE_MESSAGE =
  "Извините, AI-автоответчик сейчас временно недоступен. Попробуйте чуть позже — живой менеджер уже получил ваш контакт и скоро свяжется.";
export const TEXT_ONLY_MESSAGE = "Пожалуйста, напишите сообщение текстом.";
export const OWN_CONTACT_MESSAGE = "Пожалуйста, отправьте свой контакт.";

const MODEL_BUDGET_MS = 16_000;
const CHAT_TASK_TIMEOUT_MS = 90_000;
const QUOTA_BACKOFF_MS = 5 * 60_000;

export interface WhatsAppTransport {
  sendText(jid: string, text: string): Promise<void>;
  setPresence(jid: string, state: "composing" | "paused"): Promise<void>;
}

export interface WhatsAppConsultantOptions {
  access: FirebaseAccess;
  config: AppConfig;
  transport: () => WhatsAppTransport | null;
}

interface TextExtra {
  knownPhone?: string | null;
  knownName?: string | null;
  reopen?: boolean;
}

function shortError(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return String(error);
}

function isQuotaError(message: string): boolean {
  return message.includes("429") || message.includes("Quota exceeded");
}

export function createWhatsAppConsultant(options: WhatsAppConsultantOptions) {
  const { access, config } = options;
  const chatQueues = new Map<string, Promise<void>>();
  const background = new Set<Promise<unknown>>();
  let persistChain: Promise<unknown> = Promise.resolve();
  let persistBackoffUntil = 0;
  let dispatchingOutbound = false;
  let outboundBackoffUntil = 0;

  function track(task: Promise<unknown>): void {
    const guarded = task.catch((error) => console.error("background task failed", shortError(error)));
    background.add(guarded);
    void guarded.finally(() => background.delete(guarded));
  }

  function transport(): WhatsAppTransport {
    const current = options.transport();
    if (!current) throw new Error("whatsapp not connected");
    return current;
  }

  function enqueueChat(chatId: string, task: () => Promise<void>): Promise<void> {
    const previous = chatQueues.get(chatId) ?? Promise.resolve();
    const run = previous.then(async () => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const timeout = new Promise<void>((resolve) => {
        timer = setTimeout(() => {
          console.error("chat task timeout, continuing queue", chatId);
          resolve();
        }, CHAT_TASK_TIMEOUT_MS);
      });
      try {
        await Promise.race([task(), timeout]);
      } finally {
        clearTimeout(timer);
      }
    });
    const tail = run.catch((error) => console.error("chat task failed", chatId, shortError(error)));
    chatQueues.set(chatId, tail);
    void tail.finally(() => {
      if (chatQueues.get(chatId) === tail) chatQueues.delete(chatId);
    });
    return tail;
  }

  async function resolveSnapshot(): Promise<ConsultantSnapshot | null> {
    try {
      const snapshot = await loadConsultantSnapshot(access, "whatsapp", true, { includeKnowledge: true });
      try {
        savePanelSnapshot(snapshot);
      } catch (error) {
        console.error("panel snapshot save failed", shortError(error));
      }
      return snapshot;
    } catch (error) {
      console.error("panel snapshot load failed", shortError(error));
      return loadPanelSnapshot();
    }
  }

  async function restoreContextIfNeeded(chatId: string): Promise<void> {
    const session = readSession(chatId);
    if (session.history.length > 0) return;
    try {
      const restored = await loadConversationContext(access, "whatsapp", chatId);
      if (restored.history.length > 0) {
        replaceSession(chatId, {
          history: restored.history,
          profile: Object.keys(session.profile).length ? session.profile : restored.profile,
        });
        console.log("session restored", chatId, restored.history.length);
        return;
      }
      if (Object.keys(session.profile).length === 0 && Object.keys(restored.profile).length > 0) {
        replaceSession(chatId, { profile: restored.profile });
      }
    } catch (error) {
      console.error("session restore failed", shortError(error));
    }
  }

  function queueFailedPersist(payload: PersistTurnInput): void {
    const item: PendingPersist = {
      id: `${payload.chatId}:${payload.messageId ?? Date.now()}:turn`,
      inboundOnly: false,
      chatId: payload.chatId,
      userText: payload.userText,
      replyText: payload.replyText,
      profile: payload.profile,
      knownPhone: payload.knownPhone,
      messageId: payload.messageId,
      firstResponseMs: payload.firstResponseMs ?? undefined,
      handoffRequested: payload.handoffRequested,
      connectionStatus: payload.connectionStatus,
      createdAt: Date.now(),
    };
    enqueuePersist(item);
    console.log("persist queued", payload.chatId, item.id);
  }

  async function flushPendingPersists(chatId?: string): Promise<boolean> {
    const pending = listPendingPersists().filter((item) => !chatId || item.chatId === chatId);
    if (!pending.length) return true;
    if (Date.now() < persistBackoffUntil) return false;
    let snapshot = loadPanelSnapshot();
    if (!snapshot) snapshot = await resolveSnapshot();
    if (!snapshot) {
      console.error("persist retry skipped, panel snapshot unavailable");
      return false;
    }
    const blockedChats = new Set<string>();
    for (const item of pending) {
      if (blockedChats.has(item.chatId)) continue;
      if (Date.now() < persistBackoffUntil) {
        blockedChats.add(item.chatId);
        continue;
      }
      try {
        await persistConsultationTurn(access, {
          channel: "whatsapp",
          chatId: item.chatId,
          userText: item.userText,
          replyText: item.replyText,
          profile: item.profile,
          knownPhone: item.knownPhone,
          snapshot: item.snapshot ?? snapshot,
          deferredPersist: true,
          messageId: item.messageId,
          firstResponseMs: item.firstResponseMs,
          handoffRequested: item.handoffRequested,
          connectionStatus: item.connectionStatus,
          inboundOnly: item.inboundOnly,
        });
        removePendingPersist(item.id);
        console.log("persist retry saved", item.chatId, item.id);
      } catch (error) {
        const message = shortError(error);
        console.error("persist retry failed", item.chatId, message);
        blockedChats.add(item.chatId);
        if (isQuotaError(message)) persistBackoffUntil = Date.now() + QUOTA_BACKOFF_MS;
      }
    }
    return blockedChats.size === 0;
  }

  function retryPendingPersists(chatId?: string): Promise<boolean> {
    const run = persistChain.then(() => flushPendingPersists(chatId));
    persistChain = run.catch(() => undefined);
    return run;
  }

  async function dispatchOutbound(): Promise<void> {
    if (dispatchingOutbound || Date.now() < outboundBackoffUntil) return;
    const current = options.transport();
    if (!current) return;
    dispatchingOutbound = true;
    try {
      const sent = await dispatchPendingOutbound(access, "whatsapp", async (chatId, text) => {
        await current.sendText(chatId, text);
        appendTurns(chatId, [{ role: "model", text }], undefined, undefined, null);
      }, 10, {
        wasDelivered: wasOutboundDelivered,
        rememberDelivered: rememberOutboundDelivered,
      });
      outboundBackoffUntil = 0;
      if (sent > 0) console.log("whatsapp outbound sent", sent);
    } catch (error) {
      const message = shortError(error);
      console.error("whatsapp outbound dispatch failed", message);
      if (isQuotaError(message)) outboundBackoffUntil = Date.now() + QUOTA_BACKOFF_MS;
    } finally {
      dispatchingOutbound = false;
    }
  }

  function afterTurn(): void {
    track(dispatchOutbound());
    track(retryPendingPersists());
  }

  function claim(chatId: string, messageId: string | null): boolean {
    if (!messageId) return true;
    if (claimMessage(chatId, messageId)) return true;
    console.log("duplicate message", chatId, messageId, messageClaimState(chatId, messageId));
    return false;
  }

  async function handleText(message: WAMessage, text: string, knownPhone: string | null, extra: TextExtra = {}): Promise<void> {
    const chatId = message.key.remoteJid;
    if (!chatId) return;
    const messageId = message.key.id ?? null;
    console.log("msg in", chatId, text.slice(0, 80));
    if (!claim(chatId, messageId)) return;

    const phone = extra.knownPhone ?? knownPhone;
    let replied = false;
    const startedAt = Date.now();
    const timings: Record<string, number> = {};
    const send = async (reply: string) => {
      await transport().sendText(chatId, reply);
      replied = true;
      if (messageId) completeMessage(chatId, messageId);
    };

    try {
      void transport().setPresence(chatId, "composing").catch((error) => console.error("typing presence failed", shortError(error)));
      await retryPendingPersists(chatId).catch((error) => console.error("pending persist retry failed", shortError(error)));
      await restoreContextIfNeeded(chatId);
      if (extra.reopen) replaceSession(chatId, { dialoguePhase: "open" });
      const session = readSession(chatId);
      const history = session.history;
      const preferredModel = session.stickyModel;
      const snapshot = await resolveSnapshot();
      timings.prepareMs = Date.now() - startedAt;
      if (!snapshot) throw new Error("panel snapshot unavailable");
      console.log("turn settings", JSON.stringify({
        name: snapshot.config.name,
        tone: snapshot.config.tone,
        replyLength: snapshot.config.replyLength,
        enabled: snapshot.desiredEnabled,
        knowledge: snapshot.knowledge.length,
        fields: snapshot.fields.map((field) => field.id),
      }));

      const modelDeadline = Date.now() + MODEL_BUDGET_MS;
      let replyModel: string | undefined;
      const result = await runConsultantTurn({
        access,
        channel: "whatsapp",
        chatId,
        userText: text,
        history,
        profile: session.profile,
        dialoguePhase: session.dialoguePhase,
        snapshot,
        knownPhone: phone,
        knownName: extra.knownName,
        messageId,
        persistBeforeReply: false,
        persistRequired: true,
        replyBeforePersist: true,
        pendingHandoff: false,
        onReply: async (reply) => {
          const replyStarted = Date.now();
          await send(reply);
          timings.replyMs = Date.now() - replyStarted;
          timings.beforeReplyMs = replyStarted - startedAt;
        },
        onPersistFailure: async (error, reply, failedProfile, handoffRequested) => {
          console.error("whatsapp persist failed after reply", shortError(error));
          queueFailedPersist({
            channel: "whatsapp",
            chatId,
            userText: text,
            replyText: reply,
            profile: failedProfile,
            knownPhone: phone,
            snapshot,
            messageId,
            handoffRequested,
          });
        },
        generate: async (systemInstruction, clientMessage) => {
          const generateStarted = Date.now();
          const generated = await generateClientReply(
            config,
            history,
            clientMessage,
            preferredModel,
            systemInstruction,
            modelDeadline,
          );
          timings.generateMs = Date.now() - generateStarted;
          replyModel = generated.model;
          return generated;
        },
        extract: async (systemInstruction, payload) => {
          const extractStarted = Date.now();
          try {
            return await extractConversationFacts(
              config,
              replyModel || preferredModel,
              systemInstruction,
              payload,
              modelDeadline,
            );
          } finally {
            timings.extractMs = Date.now() - extractStarted;
          }
        },
      });

      if (!replied) await send(result.reply);
      timings.turnMs = Date.now() - startedAt;
      if (timings.beforeReplyMs !== undefined) {
        timings.persistMs = Math.max(0, timings.turnMs - timings.beforeReplyMs - (timings.replyMs ?? 0));
      }
      timings.persisted = result.persisted ? 1 : 0;
      console.log("whatsapp turn timing", JSON.stringify(timings));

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
    } catch (error) {
      const message = shortError(error);
      console.error("consultant turn failed:", message);
      const persistFailure = message.includes("firestore") || message.includes("persist");
      const fallbackReply = persistFailure ? PERSIST_FAILED_REPLY : UNAVAILABLE_MESSAGE;
      let sentFallback = false;
      if (!replied) {
        try {
          await send(fallbackReply);
          sentFallback = true;
        } catch (replyError) {
          console.error("whatsapp reply failed", shortError(replyError));
        }
      }
      try {
        const history = getHistory(chatId);
        const last = history[history.length - 1];
        if (!(last?.role === "user" && last.text === text)) {
          appendTurns(
            chatId,
            replied
              ? [{ role: "user", text }, { role: "model", text: fallbackReply }]
              : [{ role: "user", text }],
          );
        }
      } catch (historyError) {
        console.error("failed turn history save failed", shortError(historyError));
      }
      const snapshot = loadPanelSnapshot();
      if (sentFallback && snapshot && !persistFailure) {
        const payload: PersistTurnInput = {
          channel: "whatsapp",
          chatId,
          userText: text,
          replyText: UNAVAILABLE_MESSAGE,
          profile: getProfile(chatId),
          knownPhone: phone,
          snapshot,
          messageId,
          connectionStatus: "error",
        };
        try {
          await persistConsultationTurn(access, payload);
        } catch (persistError) {
          console.error("failed turn persist failed", shortError(persistError));
          queueFailedPersist({ ...payload, connectionStatus: "connected" });
        }
      }
      if (messageId && !replied) releaseMessage(chatId, messageId);
    } finally {
      const current = options.transport();
      if (current) void current.setPresence(chatId, "paused").catch((error) => console.error("presence reset failed", shortError(error)));
      afterTurn();
    }
  }

  async function replyOnce(message: WAMessage, text: string): Promise<void> {
    const chatId = message.key.remoteJid;
    if (!chatId) return;
    const messageId = message.key.id ?? null;
    if (!claim(chatId, messageId)) return;
    try {
      await transport().sendText(chatId, text);
      if (messageId) completeMessage(chatId, messageId);
    } catch (error) {
      if (messageId) releaseMessage(chatId, messageId);
      throw error;
    }
  }

  async function handleContact(message: WAMessage, knownPhone: string | null): Promise<void> {
    const contacts = contactsFromMessage(message) ?? [];
    const contact = contacts.length === 1 ? contacts[0] : undefined;
    const ownContact = Boolean(contact?.phone && knownPhone && phonesMatch(knownPhone, contact.phone));
    if (!ownContact || !contact?.phone) {
      await replyOnce(message, OWN_CONTACT_MESSAGE);
      return;
    }
    const text = `Contact shared: ${contact.name} ${contact.phone}`.trim();
    await handleText(message, text, knownPhone, {
      knownPhone: contact.phone,
      knownName: contact.name || undefined,
    });
  }

  async function routeMessage(message: WAMessage, knownPhone: string | null): Promise<void> {
    const text = extractText(message);
    if (text) {
      const start = parseStartCommand(text);
      if (start.start) {
        console.log("cmd start", message.key.remoteJid);
        await handleText(message, startUserText(start.extra), knownPhone, { reopen: true });
        return;
      }
      await handleText(message, text, knownPhone);
      return;
    }

    if (contactsFromMessage(message)) {
      await handleContact(message, knownPhone);
      return;
    }

    if (hasUserFacingContent(message)) {
      await replyOnce(message, TEXT_ONLY_MESSAGE);
    }
  }

  return {
    handleMessage(message: WAMessage, knownPhone: string | null): Promise<void> {
      const chatId = message.key.remoteJid;
      if (!chatId) return Promise.resolve();
      return enqueueChat(chatId, () => routeMessage(message, knownPhone));
    },
    retryPendingPersists,
    dispatchOutbound,
    async idle(): Promise<void> {
      while (chatQueues.size || background.size) {
        await Promise.all([...chatQueues.values(), ...background]);
      }
    },
  };
}
