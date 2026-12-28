import { Hono } from "hono";
import { getConfig } from "./config.js";
import { verifyMetaSignature } from "./crypto.js";
import {
  extractIncomingMessages,
  handleIncomingMessage,
  releaseIncomingClaim,
} from "./webhook.js";
import type { WorkerEnv } from "./types/env.js";
import type { InstagramWebhookPayload } from "./types/meta.js";

type AppVariables = {
  Bindings: WorkerEnv;
};

const app = new Hono<AppVariables>();

app.get("/health", (c) => {
  const businessName = c.env.BUSINESS_NAME?.trim() || "Bright Path English";
  return c.json({ ok: true, business: businessName });
});

app.get("/privacy", (c) => {
  const businessName = c.env.BUSINESS_NAME?.trim() || "Bright Path English";
  return c.html(`<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Политика конфиденциальности — ${businessName}</title>
  <style>
    body { font-family: system-ui, sans-serif; line-height: 1.5; max-width: 40rem; margin: 0 auto; padding: 2rem 1.25rem; color: #111; }
    h1 { font-size: 1.5rem; margin-bottom: 0.5rem; }
    h2 { font-size: 1.1rem; margin-top: 1.75rem; }
    p, li { color: #333; }
    .muted { color: #666; font-size: 0.9rem; }
  </style>
</head>
<body>
  <h1>Политика конфиденциальности</h1>
  <p class="muted">${businessName} — Instagram Direct AI-помощник</p>
  <p>Эта страница описывает, как наш Instagram-бот обрабатывает данные при общении в Direct.</p>

  <h2>Какие данные мы получаем</h2>
  <ul>
    <li>Instagram-scoped ID отправителя (технический идентификатор чата);</li>
    <li>имя и username профиля Instagram, если Meta их отдаёт;</li>
    <li>текст входящих сообщений, которые вы отправляете боту;</li>
    <li>служебные метаданные доставки сообщений от Meta (Instagram Messaging API).</li>
  </ul>

  <h2>Для чего используем данные</h2>
  <p>Только чтобы отвечать на ваши вопросы о курсах и услугах ${businessName}: понять запрос, сформировать ответ и отправить его в Instagram Direct.</p>

  <h2>С кем делимся данными</h2>
  <ul>
    <li><strong>Meta (Instagram)</strong> — доставка сообщений через официальный Messaging API;</li>
    <li><strong>Google Gemini</strong> — генерация текста ответа и извлечение фактов из диалога;</li>
    <li><strong>Firebase / панель</strong> — хранение переписки и заявки для менеджера.</li>
  </ul>
  <p>Мы не продаём данные и не передаём их третьим лицам для рекламы.</p>

  <h2>Хранение</h2>
  <p>Краткая история диалога хранится в Cloudflare KV, чтобы отвечать в контексте разговора. Переписка, факты консультации и заявка сохраняются в Firestore панели, чтобы менеджер мог продолжить общение.</p>
  <p>Google Gemini получает текст сообщения и нужный контекст диалога только для подготовки ответа.</p>

  <h2>Ваши права</h2>
  <p>Вы можете прекратить переписку в любой момент. Чтобы удалить связанные данные, напишите нам — мы очистим доступную нам информацию о диалоге.</p>

  <h2>Контакты</h2>
  <p>По вопросам конфиденциальности: через Instagram Direct аккаунта ${businessName} или менеджера учебного центра.</p>

  <p class="muted">Последнее обновление: ${new Date().toISOString().slice(0, 10)}</p>
</body>
</html>`);
});

app.get("/auth/callback", (c) => {
  const code = c.req.query("code");
  const error = c.req.query("error");
  const errorDescription = c.req.query("error_description");

  if (error) {
    console.error("OAuth callback error:", error, errorDescription ?? "");
    return c.html(
      `<!doctype html><html><head><meta charset="utf-8"><title>Ошибка входа</title></head><body style="font-family:sans-serif;padding:2rem"><h1>Не удалось войти</h1><p>Можно закрыть это окно и попробовать снова в Meta.</p></body></html>`,
      400,
    );
  }

  if (code) {
    console.log("OAuth callback received (code present, not logged)");
  } else {
    console.log("OAuth callback opened without code");
  }

  return c.html(
    `<!doctype html><html><head><meta charset="utf-8"><title>Вход выполнен</title></head><body style="font-family:sans-serif;padding:2rem"><h1>Вход выполнен</h1><p>Можно закрыть это окно и вернуться в Meta Developers.</p></body></html>`,
  );
});

app.get("/webhook", (c) => {
  const verifyToken = c.env.WEBHOOK_VERIFY_TOKEN?.trim() ?? "";
  const mode = c.req.query("hub.mode");
  const token = c.req.query("hub.verify_token");
  const challenge = c.req.query("hub.challenge");

  if (
    mode === "subscribe" &&
    verifyToken.length > 0 &&
    token === verifyToken &&
    typeof challenge === "string"
  ) {
    console.log("Webhook verified");
    return c.text(challenge, 200);
  }

  return c.text("Forbidden", 403);
});

app.post("/webhook", async (c) => {
  const config = getConfig(c.env);
  const rawBody = await c.req.arrayBuffer();
  const signature = c.req.header("x-hub-signature-256") ?? undefined;

  const validSignature = await verifyMetaSignature(
    rawBody,
    signature,
    config.metaAppSecret,
  );
  if (!validSignature) {
    console.warn("Invalid Meta webhook signature");
    return c.text("Unauthorized", 401);
  }

  if (!config.botEnabled) {
    console.log("BOT_ENABLED=false, ignoring messages");
    return c.text("", 200);
  }

  let payload: InstagramWebhookPayload;
  try {
    payload = JSON.parse(
      new TextDecoder().decode(rawBody),
    ) as InstagramWebhookPayload;
  } catch {
    return c.text("Bad Request", 400);
  }

  const messages = extractIncomingMessages(payload);
  console.log("webhook POST", messages.length, "messages");

  c.executionCtx.waitUntil(
    (async () => {
      for (const message of messages) {
        try {
          await handleIncomingMessage(config, message);
        } catch (error) {
          console.error("Failed to handle incoming message:", error);
          await releaseIncomingClaim(config, message).catch(() => undefined);
        }
      }
    })(),
  );

  return c.text("", 200);
});

app.all("*", (c) => c.text("Not Found", 404));

export default app;
