export interface WorkerEnv {
  BOT_TOKEN: string;
  TELEGRAM_WEBHOOK_SECRET?: string;
  GEMINI_API_KEY: string;
  GEMINI_MODEL?: string;
  BUSINESS_NAME?: string;
  BOT_ENABLED?: string;
  FIREBASE_PROJECT_ID?: string;
  FIREBASE_ORG_ID?: string;
  FIREBASE_SERVICE_ACCOUNT?: string;
  SESSIONS: KVNamespace;
}

export interface AppConfig {
  botToken: string;
  webhookSecret: string;
  geminiApiKey: string;
  geminiModel: string;
  businessName: string;
  botEnabled: boolean;
  sessions: KVNamespace;
}
