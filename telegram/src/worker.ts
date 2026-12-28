import { Bot, webhookCallback } from "grammy";
import {
  dispatchPendingOutbound,
  firebaseAccessFromEnv,
  loadConsultantSnapshot,
  loadConversationContext,
  persistConsultationTurn,
  PERSIST_FAILED_REPLY,
  runConsultantTurn,
} from "../../consultant-runtime/src/index.js";
import { getConfig } from "./config.js";
import { extractConversationFacts, generateClientReply } from "./gemini.js";
import {
  acquireChatLock,
  appendTurns,
  claimTelegramMessage,
  claimTelegramUpdate,
  telegramUpdateState,
  telegramMessageCompleted,
  registerChatMessage,
  completeChatMessageOrder,
  waitForEarlierChatMessages,
  completeTelegramMessage,
  completeTelegramUpdate,
  loadPanelSnapshot,
  loadPendingPersists,
  readSession,
  releaseChatLock,
  releaseTelegramMessage,
  releaseTelegramUpdate,
  replaceSession,
  savePanelSnapshot,
  savePendingPersist,
  deletePendingPersist,
  clearLegacyPendingPersists,
  getHistory,
  getProfile,
} from "./session.js";
import type { ConsultantSnapshot, PersistTurnInput } from "../../consultant-runtime/src/types.js";
import { requirePanelMember } from "./panelAuth.js";
import type { AppConfig, WorkerEnv } from "./types/env.js";

const UNAVAILABLE_MESSAGE =
  "Извините, AI-автоответчик сейчас временно недоступен. Попробуйте чуть позже — живой менеджер уже получил ваш контакт и скоро свяжется.";
const TEXT_ONLY_MESSAGE = "Пожалуйста, напишите сообщение текстом.";
const OWN_CONTACT_MESSAGE = "Пожалуйста, отправьте свой контакт.";

function timingSafeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let mismatch = 0;
  for (let i = 0; i < left.length; i += 1) {
    mismatch |= left.charCodeAt(i) ^ right.charCodeAt(i);
  }
  return mismatch === 0;
}

async function resolveTelegramSnapshot(
  access: ReturnType<typeof firebaseAccessFromEnv>,
  kv: AppConfig["sessions"],
): Promise<ConsultantSnapshot | null> {
  try {
    const snapshot = await loadConsultantSnapshot(access, "telegram", true, { includeKnowledge: true });
    await savePanelSnapshot(kv, snapshot).catch((error) => console.error("panel snapshot save failed", error));
    return snapshot;
  } catch (error) {
    console.error("panel snapshot load failed", error);
    return loadPanelSnapshot(kv);
  }
}

function botInfoFromToken(token: string) {
  const id = Number(token.split(":")[0]);
  return {
    id: Number.isFinite(id) && id > 0 ? id : 1,
    is_bot: true as const,
    first_name: "Consultant",
    username: "wrng23bot",
    can_join_groups: true,
    can_read_all_group_messages: false,
    supports_inline_queries: false,
    can_connect_to_business: false,
    has_main_web_app: false,
    has_topics_enabled: false,
    allows_users_to_create_topics: false,
    can_manage_bots: false,
    supports_join_request_queries: false,
  };
}

async function queueFailedPersist(kv: KVNamespace, payload: PersistTurnInput): Promise<void> {
  const id = `${payload.chatId}:${payload.messageId ?? Date.now()}`;
  await savePendingPersist(kv, {
    id,
    payload: JSON.parse(JSON.stringify({...payload, deferredPersist: true, queuedAt: Date.now()})) as Record<string, unknown>,
  });
}

async function retryPendingPersists(
  access: ReturnType<typeof firebaseAccessFromEnv>,
  kv: KVNamespace,
  chatId?: string,
): Promise<boolean> {
  const legacy = await kv.get("tg:pending-persist");
  if (legacy) {
    for (const item of await loadPendingPersists(kv)) await savePendingPersist(kv, item);
    await clearLegacyPendingPersists(kv);
  }
  const pending = await loadPendingPersists(kv);
  if (!pending.length) return true;
  const blockedChats = new Set<string>();
  for (const item of pending) {
    const itemChat = String(item.payload.chatId ?? "");
    if (chatId && itemChat !== chatId) continue;
    if (blockedChats.has(itemChat)) continue;
    try {
      await persistConsultationTurn(access, item.payload as unknown as PersistTurnInput);
      await deletePendingPersist(kv, item.id);
    } catch (error) {
      console.error("pending persist retry failed", error);
      blockedChats.add(itemChat);
    }
  }
  return blockedChats.size === 0;
}

function startUserText(payload: string | undefined): string {
  const extra = payload?.trim();
  if (extra) return extra;
  return "The client opened the chat with /start. Write a natural first message. Do not use a canned greeting.";
}

async function restoreContextIfNeeded(
  access: ReturnType<typeof firebaseAccessFromEnv>,
  kv: AppConfig["sessions"],
  chatId: string,
): Promise<void> {
  const session = await readSession(kv, chatId);
  if (session.history.length > 0) return;
  try {
    const restored = await loadConversationContext(access, "telegram", chatId);
    if (restored.history.length > 0) {
      await replaceSession(kv, chatId, {
        history: restored.history,
        profile: Object.keys(session.profile).length ? session.profile : restored.profile,
      });
      console.log("session restored", chatId, restored.history.length);
      return;
    }
    if (Object.keys(session.profile).length === 0 && Object.keys(restored.profile).length > 0) {
      await replaceSession(kv, chatId, { profile: restored.profile });
    }
  } catch (error) {
    console.error("session restore failed", error);
  }
}

function createBot(config: AppConfig, env: WorkerEnv) {
  const bot = new Bot(config.botToken, { botInfo: botInfoFromToken(config.botToken) });
  const kv = config.sessions;
  const access = firebaseAccessFromEnv(env);

  bot.command("start", async (ctx) => {
    const chatId = String(ctx.chat.id);
    const payload = typeof ctx.match === "string" ? ctx.match : "";
    console.log("cmd /start", chatId, payload ? "with payload" : "empty");
    await handleText(ctx, access, config, chatId, startUserText(payload), {
      telegramUsername: ctx.from?.username ?? null,
      messageId: ctx.message?.message_id ? String(ctx.message.message_id) : null,
      reopen: true,
    });
  });

  bot.on("message:contact", async (ctx) => {
    const chatId = String(ctx.chat.id);
    const contact = ctx.message.contact;
    if (contact.user_id && ctx.from?.id && contact.user_id !== ctx.from.id) {
      await ctx.reply(OWN_CONTACT_MESSAGE);
      return;
    }
    const phone = contact.phone_number;
    const name = [contact.first_name, contact.last_name].filter(Boolean).join(" ");
    const text = `Contact shared: ${name} ${phone}`.trim();
    await handleText(ctx, access, config, chatId, text, {
      knownPhone: phone,
      knownName: name,
      telegramUsername: ctx.from?.username ?? null,
      messageId: ctx.message.message_id ? String(ctx.message.message_id) : null,
    });
  });

  bot.on("message:text", async (ctx) => {
    const text = ctx.message.text.trim();
    if (text.startsWith("/")) return;
    const chatId = String(ctx.chat.id);
    await handleText(ctx, access, config, chatId, text, {
      telegramUsername: ctx.from?.username ?? null,
      messageId: ctx.message.message_id ? String(ctx.message.message_id) : null,
    });
  });

  bot.on("message", async (ctx) => {
    if (ctx.message.text || ctx.message.contact) return;
    await ctx.reply(TEXT_ONLY_MESSAGE);
  });

  return bot;
}

async function handleText(
  ctx: { reply: (text: string) => Promise<unknown>; replyWithChatAction: (action: "typing") => Promise<unknown> },
  access: ReturnType<typeof firebaseAccessFromEnv>,
  config: AppConfig,
  chatId: string,
  text: string,
  extra: {
    knownPhone?: string;
    knownName?: string;
    telegramUsername?: string | null;
    messageId?: string | null;
    reopen?: boolean;
  } = {},
) {
  const kv = config.sessions;
  console.log("msg in", chatId, text.slice(0, 80));

  if (extra.messageId) {
    const claimed = await claimTelegramMessage(kv, chatId, extra.messageId);
    if (!claimed) {
      console.log("duplicate message", chatId, extra.messageId);
      return;
    }
  }

  if (extra.messageId) await waitForEarlierChatMessages(kv, chatId, extra.messageId);
  const lock = await acquireChatLock(kv, chatId);
  if (!lock) {
    if (extra.messageId) await releaseTelegramMessage(kv, chatId, extra.messageId);
    throw new Error("chat lock unavailable");
  }
  let replied = false;
  const startedAt = Date.now();
  const timings: Record<string, number> = {};
  try {
    void ctx.replyWithChatAction("typing").catch((error) => console.error("typing action failed", error));
    await retryPendingPersists(access, kv, chatId).catch((error) => console.error("pending persist retry failed", error));
    await restoreContextIfNeeded(access, kv, chatId);
    if (extra.reopen) {
      await replaceSession(kv, chatId, { dialoguePhase: "open" });
    }
    const session = await readSession(kv, chatId);
    const history = session.history;
    const preferredModel = session.stickyModel;
    const profile = session.profile;
    const dialoguePhase = session.dialoguePhase;
    const snapshot = await resolveTelegramSnapshot(access, kv);
    timings.prepareMs = Date.now() - startedAt;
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

    const modelDeadline = Date.now() + 16_000;
    let replyModel: string | undefined;
    const result = await runConsultantTurn({
      access,
      channel: "telegram",
      chatId,
      userText: text,
      history,
      profile,
      dialoguePhase,
      snapshot,
      knownPhone: extra.knownPhone,
      knownName: extra.knownName,
      telegramUsername: extra.telegramUsername,
      messageId: extra.messageId,
      persistBeforeReply: false,
      persistRequired: true,
      replyBeforePersist: true,
      pendingHandoff: false,
      onReply: async (reply) => {
        const replyStarted = Date.now();
        await ctx.reply(reply);
        replied = true;
        timings.replyMs = Date.now() - replyStarted;
        timings.beforeReplyMs = replyStarted - startedAt;
      },
      onPersistFailure: async (error, reply, failedProfile, handoffRequested) => {
        console.error("telegram persist failed after reply", error);
        await queueFailedPersist(kv, {
          channel: "telegram",
          chatId,
          userText: text,
          replyText: reply,
          profile: failedProfile,
          knownPhone: extra.knownPhone,
          telegramUsername: extra.telegramUsername,
          snapshot,
          messageId: extra.messageId,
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

    if (!replied) {
      await ctx.reply(result.reply);
      replied = true;
    }
    timings.turnMs = Date.now() - startedAt;
    if (timings.beforeReplyMs !== undefined) {
      timings.persistMs = Math.max(0, timings.turnMs - timings.beforeReplyMs - (timings.replyMs ?? 0));
    }
    timings.persisted = result.persisted ? 1 : 0;
    console.log("telegram turn timing", JSON.stringify(timings));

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
    if (extra.messageId) await completeTelegramMessage(kv, chatId, extra.messageId);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("consultant turn failed:", message);
    if (!replied) {
      try {
        await ctx.reply(message.includes("firestore") || message.includes("persist") ? PERSIST_FAILED_REPLY : UNAVAILABLE_MESSAGE);
        replied = true;
      } catch (replyError) {
        console.error("telegram reply failed", replyError);
      }
    }
    const fallbackReply = message.includes("firestore") || message.includes("persist") ? PERSIST_FAILED_REPLY : UNAVAILABLE_MESSAGE;
    try {
      const history = await getHistory(kv, chatId);
      const last = history[history.length - 1];
      if (!(last?.role === "user" && last.text === text)) {
        await appendTurns(
          kv,
          chatId,
          replied
            ? [{ role: "user", text }, { role: "model", text: fallbackReply }]
            : [{ role: "user", text }],
        );
      }
    } catch (historyError) {
      console.error("failed turn history save failed", historyError);
    }
    const snapshot = await loadPanelSnapshot(kv);
    if (snapshot && !message.includes("persist") && !message.includes("firestore")) {
      try {
        await persistConsultationTurn(access, {
          channel: "telegram",
          chatId,
          userText: text,
          replyText: UNAVAILABLE_MESSAGE,
          profile: await getProfile(kv, chatId),
          telegramUsername: extra.telegramUsername,
          snapshot,
          messageId: extra.messageId,
          connectionStatus: "error",
        });
      } catch (persistError) {
        console.error("failed turn persist failed", persistError);
        await queueFailedPersist(kv, {
          channel: "telegram",
          chatId,
          userText: text,
          replyText: UNAVAILABLE_MESSAGE,
          profile: await getProfile(kv, chatId),
          telegramUsername: extra.telegramUsername,
          snapshot,
          messageId: extra.messageId,
          connectionStatus: "connected",
        }).catch((queueError) => console.error("failed to queue turn persist", queueError));
      }
    }
    if (extra.messageId) {
      if (replied) await completeTelegramMessage(kv, chatId, extra.messageId);
      else await releaseTelegramMessage(kv, chatId, extra.messageId);
    }
    if (!replied) throw error;
  } finally {
    await releaseChatLock(kv, chatId, lock);
  }
}

function corsHeaders(request: Request): HeadersInit {
  const origin = request.headers.get("Origin") ?? "";
  const allowed = origin.startsWith("http://localhost:") || origin.startsWith("http://127.0.0.1:");
  return {
    "Access-Control-Allow-Origin": allowed ? origin : "http://localhost:5174",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };
}

async function deliverTelegramOutbound(env: WorkerEnv): Promise<number> {
  const botToken = env.BOT_TOKEN?.trim();
  if (!botToken) throw new Error("Missing required secrets: BOT_TOKEN");
  const access = firebaseAccessFromEnv(env);
  const bot = new Bot(botToken, { botInfo: botInfoFromToken(botToken) });
  return dispatchPendingOutbound(access, "telegram", async (chatId, text) => {
    await bot.api.sendMessage(chatId, text);
  });
}

export default {
  async fetch(request: Request, env: WorkerEnv, ctx?: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === "OPTIONS" && url.pathname === "/outbound") {
      return new Response(null, { status: 204, headers: corsHeaders(request) });
    }

    if (request.method === "GET") {
      return Response.json({
        ok: true,
        business: env.BUSINESS_NAME?.trim() || "Bright Path English",
      });
    }

    if (request.method === "POST" && url.pathname === "/outbound") {
      try {
        await requirePanelMember(request, env);
        const sent = await deliverTelegramOutbound(env);
        return Response.json({ ok: true, sent }, { headers: corsHeaders(request) });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        const status = message === "unauthorized" ? 401 : 500;
        console.error("outbound dispatch failed", message);
        return Response.json({ ok: false }, { status, headers: corsHeaders(request) });
      }
    }

    if (request.method !== "POST") {
      return new Response("Method Not Allowed", { status: 405 });
    }

    const config = getConfig(env);
    const receivedSecret = request.headers.get("X-Telegram-Bot-Api-Secret-Token") ?? "";
    if (config.webhookSecret && !timingSafeEqual(receivedSecret, config.webhookSecret)) {
      return new Response("Unauthorized", { status: 401 });
    }
    if (!config.botEnabled) {
      console.log("BOT_ENABLED=false, ignoring webhook");
      return new Response("ok", { status: 200 });
    }

    console.log("webhook POST");
    const background = (task: Promise<unknown>) => {
      const guarded = task.catch((error) => console.error("background task failed", error));
      if (ctx) ctx.waitUntil(guarded);
      else void guarded;
    };
    const access = firebaseAccessFromEnv(env);

    let updateId: string | undefined;
    let chatId: string | undefined;
    let messageId: string | undefined;
    try {
      const payload = await request.clone().json() as {
        update_id?: number;
        message?: { message_id?: number; chat?: { id?: number } };
      };
      if (typeof payload.update_id === "number") {
        updateId = String(payload.update_id);
        const claimed = await claimTelegramUpdate(config.sessions, updateId);
        if (!claimed) {
          const state = await telegramUpdateState(config.sessions, updateId);
          console.log("duplicate update", payload.update_id, state);
          if (state === "processing") return new Response("processing", { status: 503 });
          return new Response("ok", { status: 200 });
        }
      }
      if (typeof payload.message?.chat?.id === "number") chatId = String(payload.message.chat.id);
      if (typeof payload.message?.message_id === "number") messageId = String(payload.message.message_id);
      if (chatId && messageId) await registerChatMessage(config.sessions, chatId, messageId);
      const bot = createBot(config, env);
      const response = await webhookCallback(bot, "cloudflare-mod", {
        timeoutMilliseconds: Infinity,
      })(request);
      if (updateId) await completeTelegramUpdate(config.sessions, updateId);
      if (chatId && messageId) {
        const messageState = await config.sessions.get(`tg:message:${chatId}:${messageId}`);
        const handled = !messageState || messageState === "1" || messageState.includes('"done"');
        if (handled) await completeChatMessageOrder(config.sessions, chatId, messageId);
      }
      background(deliverTelegramOutbound(env));
      background(retryPendingPersists(access, config.sessions));
      return response;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error("webhook error:", message);
      if (updateId) {
        await releaseTelegramUpdate(config.sessions, updateId).catch(() => undefined);
      }
      if (chatId && messageId && !(await telegramMessageCompleted(config.sessions, chatId, messageId).catch(() => false))) {
        await releaseTelegramMessage(config.sessions, chatId, messageId).catch(() => undefined);
        await config.sessions.delete(`tg:order:${chatId}:${messageId}`).catch(() => undefined);
      } else if (chatId && messageId) {
        await completeChatMessageOrder(config.sessions, chatId, messageId).catch(() => undefined);
      }
      return new Response("Internal Server Error", { status: 500 });
    }
  },
};
