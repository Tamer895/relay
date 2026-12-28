import type { AppConfig, WorkerEnv } from "./types/env.js";

export function getConfig(env: WorkerEnv): AppConfig {
  const required: Array<keyof WorkerEnv> = [
    "INSTAGRAM_ACCESS_TOKEN",
    "INSTAGRAM_ACCOUNT_ID",
    "WEBHOOK_VERIFY_TOKEN",
    "META_APP_SECRET",
    "GEMINI_API_KEY",
  ];

  const missing = required.filter((key) => {
    const value = env[key];
    return typeof value !== "string" || !value.trim();
  });
  if (missing.length > 0) {
    throw new Error(`Missing required secrets/vars: ${missing.join(", ")}`);
  }
  if (!env.SESSIONS) {
    throw new Error("Missing required binding: SESSIONS");
  }

  return {
    instagramAccessToken: env.INSTAGRAM_ACCESS_TOKEN,
    instagramAccountId: env.INSTAGRAM_ACCOUNT_ID,
    webhookVerifyToken: env.WEBHOOK_VERIFY_TOKEN,
    metaAppSecret: env.META_APP_SECRET.trim(),
    geminiApiKey: env.GEMINI_API_KEY,
    geminiModel: env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite",
    businessName: env.BUSINESS_NAME?.trim() || "Bright Path English",
    graphApiHost: env.GRAPH_API_HOST?.trim() || "graph.facebook.com",
    graphApiVersion: env.GRAPH_API_VERSION?.trim() || "v21.0",
    botEnabled: env.BOT_ENABLED?.trim().toLowerCase() !== "false",
    sessions: env.SESSIONS,
    FIREBASE_PROJECT_ID: env.FIREBASE_PROJECT_ID,
    FIREBASE_ORG_ID: env.FIREBASE_ORG_ID,
    FIREBASE_SERVICE_ACCOUNT: env.FIREBASE_SERVICE_ACCOUNT,
  };
}
