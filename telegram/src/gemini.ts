import type { ChatTurn, ClientProfile, DialoguePhase } from "./session.js";
import type { AppConfig } from "./types/env.js";

/** Light multilingual models: try in order on API errors (high demand, etc.). */
export const GEMINI_FALLBACK_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-3.6-flash",
] as const;

interface GeminiResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>;
    };
  }>;
  error?: {
    message?: string;
  };
}

export interface GenerateReplyResult {
  text: string;
  model: string;
  profileUpdates: ClientProfile;
  dialoguePhase: DialoguePhase | null;
}

export interface ExtractFactsResult {
  profileUpdates: ClientProfile;
  dialoguePhase: DialoguePhase | null;
  correctedFields: string[];
  handoffRequested: boolean;
  model: string;
}

export function modelAttemptOrder(preferredModel?: string, configuredModel?: string): string[] {
  const order: string[] = [];
  for (const model of [preferredModel, configuredModel, ...GEMINI_FALLBACK_MODELS]) {
    const name = model?.trim();
    if (name && !order.includes(name)) order.push(name);
  }
  return order;
}

function extractJsonObject(raw: string): unknown | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }

  try {
    return JSON.parse(trimmed);
  } catch {
    // continue
  }

  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) {
    try {
      return JSON.parse(fenced[1].trim());
    } catch {
      // continue
    }
  }

  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start >= 0 && end > start) {
    try {
      return JSON.parse(trimmed.slice(start, end + 1));
    } catch {
      return null;
    }
  }

  return null;
}

function normalizeProfileUpdates(raw: unknown): ClientProfile {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {};
  }

  const updates: ClientProfile = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof key !== "string" || !key.trim()) {
      continue;
    }
    if (value === null || value === undefined) {
      continue;
    }
    if (typeof value === "string") {
      const trimmed = value.trim();
      if (trimmed) {
        updates[key.trim()] = trimmed;
      }
      continue;
    }
    if (typeof value === "number" || typeof value === "boolean") {
      updates[key.trim()] = String(value);
    }
  }
  return updates;
}

function parseDialoguePhaseField(raw: unknown): DialoguePhase | null {
  if (typeof raw !== "string") {
    return null;
  }
  const normalized = raw.trim().toLowerCase();
  if (
    normalized === "open" ||
    normalized === "closing" ||
    normalized === "ended"
  ) {
    return normalized;
  }
  return null;
}

function parseCorrectedFields(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter(Boolean);
}

async function callGeminiOnce(
  config: AppConfig,
  model: string,
  history: ChatTurn[],
  userMessage: string,
  systemInstruction: string,
  json: boolean,
  timeoutMs: number,
): Promise<string> {
  const contents = [
    ...history.map((turn) => ({
      role: turn.role === "model" ? "model" : "user",
      parts: [{ text: turn.text }],
    })),
    {
      role: "user",
      parts: [{ text: userMessage }],
    },
  ];

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(config.geminiApiKey)}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        system_instruction: {
          parts: [{ text: systemInstruction }],
        },
        contents,
        generationConfig: json ? { responseMimeType: "application/json" } : {},
      }),
    });

    const data = (await response.json()) as GeminiResponse;

    if (!response.ok) {
      throw new Error(
        data.error?.message ?? `Gemini API error (${response.status})`,
      );
    }

    const text = data.candidates?.[0]?.content?.parts
      ?.map((part) => part.text ?? "")
      .join("")
      .trim();

    if (!text) {
      throw new Error("Gemini returned an empty reply");
    }

    return text;
  } finally {
    clearTimeout(timer);
  }
}

async function generateWithFallback(
  config: AppConfig,
  history: ChatTurn[],
  userMessage: string,
  preferredModel: string | undefined,
  systemInstruction: string,
  json: boolean,
  timeoutMs: number,
  deadline: number,
  validate?: (text: string) => boolean,
): Promise<{ text: string; model: string }> {
  const models = modelAttemptOrder(preferredModel, config.geminiModel);
  const errors: string[] = [];

  for (const model of models) {
    const remaining = deadline - Date.now();
    if (remaining < 1_000) {
      errors.push(`${model}: skipped, time budget exhausted`);
      break;
    }
    try {
      const text = await callGeminiOnce(
        config,
        model,
        history,
        userMessage,
        systemInstruction,
        json,
        Math.min(timeoutMs, remaining),
      );
      if (validate && !validate(text)) {
        throw new Error("Gemini returned invalid JSON");
      }
      console.log("gemini ok", model, text.slice(0, 80));
      return { text, model };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error("gemini error:", model, message);
      errors.push(`${model}: ${message}`);
    }
  }

  throw new Error(`All Gemini models failed. ${errors.join(" | ")}`);
}

export async function generateClientReply(
  config: AppConfig,
  history: ChatTurn[],
  userMessage: string,
  preferredModel: string | undefined,
  systemInstruction: string,
  deadline = Date.now() + 20_000,
): Promise<GenerateReplyResult> {
  const generated = await generateWithFallback(
    config,
    history,
    userMessage,
    preferredModel,
    systemInstruction,
    false,
    7_000,
    Math.min(deadline, Date.now() + 14_000),
  );
  return {
    text: generated.text,
    model: generated.model,
    profileUpdates: {},
    dialoguePhase: null,
  };
}

export async function extractConversationFacts(
  config: AppConfig,
  preferredModel: string | undefined,
  systemInstruction: string,
  payload: string,
  deadline = Date.now() + 20_000,
): Promise<ExtractFactsResult> {
  const generated = await generateWithFallback(
    config,
    [],
    payload,
    preferredModel,
    systemInstruction,
    true,
    5_000,
    deadline,
    (text) => {
      const parsed = extractJsonObject(text);
      return Boolean(parsed && typeof parsed === "object" && !Array.isArray(parsed));
    },
  );
  const parsed = extractJsonObject(generated.text);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Gemini extraction returned invalid JSON");
  }
  const obj = parsed as Record<string, unknown>;
  return {
    profileUpdates: normalizeProfileUpdates(obj.profile_updates),
    dialoguePhase: parseDialoguePhaseField(obj.dialogue_phase),
    correctedFields: parseCorrectedFields(obj.correctedFields),
    handoffRequested: obj.handoffRequested === true || obj.handoffRequested === "true",
    model: generated.model,
  };
}
