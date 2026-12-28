import { readFileSync } from "node:fs";
import { config as loadDotenv } from "dotenv";

loadDotenv();

export interface AppConfig {
  geminiApiKey: string;
  geminiModel: string;
  businessName: string;
  botEnabled: boolean;
  firebaseProjectId: string;
  firebaseOrgId: string;
  firebaseServiceAccount: string;
}

export function getConfig(): AppConfig {
  const geminiApiKey = process.env.GEMINI_API_KEY?.trim() ?? "";
  if (!geminiApiKey) {
    throw new Error("Missing GEMINI_API_KEY in .env");
  }

  const credentialsPath = process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim() || "../panel/service-account.json";
  const firebaseServiceAccount = process.env.FIREBASE_SERVICE_ACCOUNT?.trim() || readFileSafe(credentialsPath);
  if (!firebaseServiceAccount) {
    throw new Error("Missing FIREBASE_SERVICE_ACCOUNT or GOOGLE_APPLICATION_CREDENTIALS");
  }

  return {
    geminiApiKey,
    geminiModel: process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite",
    businessName: process.env.BUSINESS_NAME?.trim() || "Bright Path English",
    botEnabled: process.env.BOT_ENABLED?.trim().toLowerCase() !== "false",
    firebaseProjectId: process.env.FIREBASE_PROJECT_ID?.trim() || "panel-6e766",
    firebaseOrgId: process.env.FIREBASE_ORG_ID?.trim() || "org-northline",
    firebaseServiceAccount,
  };
}

function readFileSafe(path: string): string {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return "";
  }
}
