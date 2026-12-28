import type { AppConfig, WorkerEnv } from "./types/env.js";

export function getConfig(env: WorkerEnv): AppConfig {
  const botToken = env.BOT_TOKEN?.trim();
  const webhookSecret = env.TELEGRAM_WEBHOOK_SECRET?.trim();
  const geminiApiKey = env.GEMINI_API_KEY?.trim();

  if (!botToken || !geminiApiKey) {
    throw new Error("Missing required secrets: BOT_TOKEN and/or GEMINI_API_KEY");
  }
  if (!env.SESSIONS) {
    throw new Error("Missing required binding: SESSIONS");
  }

  return {
    botToken,
    webhookSecret: webhookSecret || "",
    geminiApiKey,
    geminiModel: env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite",
    businessName: env.BUSINESS_NAME?.trim() || "Bright Path English",
    botEnabled: env.BOT_ENABLED?.trim().toLowerCase() !== "false",
    sessions: env.SESSIONS,
  };
}
