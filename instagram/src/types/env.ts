export interface WorkerEnv {
  INSTAGRAM_ACCESS_TOKEN: string;
  INSTAGRAM_ACCOUNT_ID: string;
  WEBHOOK_VERIFY_TOKEN: string;
  META_APP_SECRET: string;
  GEMINI_API_KEY: string;
  GEMINI_MODEL?: string;
  BUSINESS_NAME?: string;
  GRAPH_API_HOST?: string;
  GRAPH_API_VERSION?: string;
  BOT_ENABLED?: string;
  FIREBASE_PROJECT_ID?: string;
  FIREBASE_ORG_ID?: string;
  FIREBASE_SERVICE_ACCOUNT?: string;
  SESSIONS: KVNamespace;
}

export interface AppConfig {
  instagramAccessToken: string;
  instagramAccountId: string;
  webhookVerifyToken: string;
  metaAppSecret: string;
  geminiApiKey: string;
  geminiModel: string;
  businessName: string;
  graphApiHost: string;
  graphApiVersion: string;
  botEnabled: boolean;
  sessions: KVNamespace;
  FIREBASE_PROJECT_ID?: string;
  FIREBASE_ORG_ID?: string;
  FIREBASE_SERVICE_ACCOUNT?: string;
}
