import {
  firebaseAccessFromEnv,
  loadConsultantSnapshot,
  loadConversationContext,
  persistConsultationTurn,
  runConsultantTurn,
} from "../../consultant-runtime/src/index.js";
import type { ConsultantSnapshot } from "../../consultant-runtime/src/types.js";
import { extractConversationFacts, generateClientReply } from "./gemini.js";
import {
  fetchSenderProfile,
  sendSenderAction,
  sendTextMessage,
} from "./instagram.js";
import {
  acquireChatLock,
  appendTurns,
  claimInstagramMessage,
  getDialoguePhase,
  getHistory,
  getProfile,
  getStickyModel,
  loadPanelSnapshot,
  releaseChatLock,
  releaseInstagramMessage,
  replaceSession,
  savePanelSnapshot,
} from "./session.js";
import type { AppConfig } from "./types/env.js";
import type {
  IncomingInstagramMessage,
  InstagramWebhookPayload,
} from "./types/meta.js";

const UNAVAILABLE_MESSAGE =
  "Извините, AI-автоответчик сейчас временно недоступен. Попробуйте чуть позже — живой менеджер уже получил ваш контакт и скоро свяжется.";
const TEXT_ONLY_MESSAGE = "Пожалуйста, напишите сообщение текстом.";

export function extractIncomingMessages(
  payload: InstagramWebhookPayload,
): IncomingInstagramMessage[] {
  const results: IncomingInstagramMessage[] = [];

  for (const entry of payload.entry ?? []) {
    const accountId = entry.id ?? "";

    for (const event of entry.messaging ?? []) {
      if (event.reaction || event.read || event.delivery) {
        continue;
      }

      const senderId = event.sender?.id;
      const message = event.message;
      if (!senderId || !message || message.is_echo) {
        continue;
      }

      const text = message.text?.trim() || undefined;
      const hasMedia = Array.isArray(message.attachments) && message.attachments.length > 0;
      if (!text && !hasMedia) {
        continue;
      }

      const messageId = message.mid ?? `${senderId}:${event.timestamp ?? ""}`;
      results.push({
        messageId,
        senderId,
        accountId,
        text,
        hasMedia,
      });
    }
  }

  return results;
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

async function resolveInstagramSnapshot(
  access: ReturnType<typeof firebaseAccessFromEnv>,
  kv: AppConfig["sessions"],
): Promise<ConsultantSnapshot | null> {
  try {
    const snapshot = await loadConsultantSnapshot(access, "instagram", false, { includeKnowledge: true });
    await savePanelSnapshot(kv, snapshot);
    return snapshot;
  } catch (error) {
    console.error("panel snapshot load failed", error);
    return loadPanelSnapshot(kv);
  }
}

async function restoreContextIfNeeded(
  access: ReturnType<typeof firebaseAccessFromEnv>,
  kv: AppConfig["sessions"],
  chatId: string,
): Promise<void> {
  const history = await getHistory(kv, chatId);
  const profile = await getProfile(kv, chatId);
  if (history.length > 0 && Object.keys(profile).length > 0) return;
  try {
    const restored = await loadConversationContext(access, "instagram", chatId);
    if (history.length === 0 && restored.history.length > 0) {
      await replaceSession(kv, chatId, {
        history: restored.history,
        profile: Object.keys(profile).length ? profile : restored.profile,
      });
      console.log("session restored", chatId, restored.history.length);
      return;
    }
    if (Object.keys(profile).length === 0 && Object.keys(restored.profile).length > 0) {
      await replaceSession(kv, chatId, { profile: restored.profile });
    }
  } catch (error) {
    console.error("session restore failed", error);
  }
}

async function handleText(
  config: AppConfig,
  chatId: string,
  text: string,
  extra: {
    messageId?: string | null;
    reopen?: boolean;
  } = {},
): Promise<void> {
  const kv = config.sessions;
  console.log("msg in", chatId, text.slice(0, 80));

  if (extra.messageId) {
    const claimed = await claimInstagramMessage(kv, chatId, extra.messageId);
    if (!claimed) {
      console.log("duplicate message", chatId, extra.messageId);
      return;
    }
  }

  const lock = await acquireChatLock(kv, chatId);
  if (!lock) {
    if (extra.messageId) await releaseInstagramMessage(kv, chatId, extra.messageId);
    throw new Error("chat lock unavailable");
  }

  let replied = false;
  let access: ReturnType<typeof firebaseAccessFromEnv> | null = null;
  try {
    try {
      await sendSenderAction(config, chatId, "typing_on");
    } catch (error) {
      console.error("instagram typing failed", error);
    }
    access = firebaseAccessFromEnv(config);
    await restoreContextIfNeeded(access, kv, chatId);
    if (extra.reopen) {
      await replaceSession(kv, chatId, { dialoguePhase: "open" });
    }
    const history = await getHistory(kv, chatId);
    const preferredModel = await getStickyModel(kv, chatId);
    const profile = await getProfile(kv, chatId);
    const dialoguePhase = await getDialoguePhase(kv, chatId);
    const snapshot = await resolveInstagramSnapshot(access, kv);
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

    const sender = await fetchSenderProfile(config, chatId);
    const knownName = sender.name || sender.username;

    const result = await runConsultantTurn({
      access,
      channel: "instagram",
      chatId,
      userText: text,
      history,
      profile,
      dialoguePhase,
      snapshot,
      knownName,
      messageId: extra.messageId,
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
        await sendTextMessage(config, chatId, reply);
        replied = true;
      },
    });

    await appendTurns(
      kv,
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
      await sendTextMessage(config, chatId, result.reply);
      replied = true;
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("consultant turn failed:", message);
    if (!replied) {
      try {
        await sendTextMessage(config, chatId, UNAVAILABLE_MESSAGE);
        replied = true;
      } catch (replyError) {
        console.error("instagram reply failed", replyError);
        if (extra.messageId) {
          await releaseInstagramMessage(kv, chatId, extra.messageId).catch(() => undefined);
        }
      }
    }
    const snapshot = await loadPanelSnapshot(kv);
    if (snapshot && access) {
      try {
        await persistConsultationTurn(access, {
          channel: "instagram",
          chatId,
          userText: text,
          replyText: UNAVAILABLE_MESSAGE,
          profile: await getProfile(kv, chatId),
          snapshot,
          messageId: extra.messageId,
          connectionStatus: "error",
        });
      } catch (persistError) {
        console.error("failed turn persist failed", persistError);
      }
    }
  } finally {
    try {
      await sendSenderAction(config, chatId, "typing_off");
    } catch (error) {
      console.error("instagram typing reset failed", error);
    }
    await releaseChatLock(kv, chatId, lock);
  }
}

async function handleNonText(
  config: AppConfig,
  chatId: string,
  messageId: string,
): Promise<void> {
  const kv = config.sessions;
  const claimed = await claimInstagramMessage(kv, chatId, messageId);
  if (!claimed) {
    console.log("duplicate message", chatId, messageId);
    return;
  }

  const lock = await acquireChatLock(kv, chatId);
  if (!lock) {
    await releaseInstagramMessage(kv, chatId, messageId);
    throw new Error("chat lock unavailable");
  }

  try {
    await sendTextMessage(config, chatId, TEXT_ONLY_MESSAGE);
  } catch (error) {
    console.error("text-only reply failed", error);
    await releaseInstagramMessage(kv, chatId, messageId);
    throw error;
  } finally {
    await releaseChatLock(kv, chatId, lock);
  }
}

export async function handleIncomingMessage(
  config: AppConfig,
  message: IncomingInstagramMessage,
): Promise<void> {
  if (
    message.accountId &&
    message.accountId !== config.instagramAccountId
  ) {
    console.warn(
      `Ignoring message for unexpected account_id=${message.accountId}`,
    );
    return;
  }

  const chatId = message.senderId;

  if (message.text) {
    if (message.text.startsWith("/") && !parseStartCommand(message.text).start) {
      return;
    }
    const start = parseStartCommand(message.text);
    if (start.start) {
      console.log("cmd start", chatId, start.extra ? "with payload" : "empty");
      await handleText(config, chatId, startUserText(start.extra), {
        messageId: message.messageId,
        reopen: true,
      });
      return;
    }
    await handleText(config, chatId, message.text, {
      messageId: message.messageId,
    });
    return;
  }

  if (message.hasMedia) {
    await handleNonText(config, chatId, message.messageId);
  }
}

export async function releaseIncomingClaim(
  config: AppConfig,
  message: IncomingInstagramMessage,
): Promise<void> {
  await releaseInstagramMessage(config.sessions, message.senderId, message.messageId);
}
