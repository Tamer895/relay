import { config as loadDotenv } from "dotenv";

loadDotenv();

export interface AppConfig {
  geminiApiKey: string;
  botEnabled: boolean;
}

export function getConfig(): AppConfig {
  const geminiApiKey = process.env.GEMINI_API_KEY?.trim() ?? "";
  if (!geminiApiKey) {
    throw new Error("Missing GEMINI_API_KEY in .env");
  }

  return {
    geminiApiKey,
    botEnabled: process.env.BOT_ENABLED?.trim().toLowerCase() !== "false",
  };
}
