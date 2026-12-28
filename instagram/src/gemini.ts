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
  model: string;
}

function modelAttemptOrder(preferredModel?: string): string[] {
  const chain = [...GEMINI_FALLBACK_MODELS];
  if (!preferredModel) {
    return chain;
  }

  const preferredIndex = chain.indexOf(
    preferredModel as (typeof GEMINI_FALLBACK_MODELS)[number],
  );
  if (preferredIndex <= 0) {
    return chain;
  }

  return [
    preferredModel,
    ...chain.filter((model) => model !== preferredModel),
  ];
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
): Promise<{ text: string; model: string }> {
  const models = modelAttemptOrder(preferredModel).slice(0, 3);
  const errors: string[] = [];

  for (const model of models) {
    try {
      const text = await callGeminiOnce(
        config,
        model,
        history,
        userMessage,
        systemInstruction,
        json,
        timeoutMs,
      );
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
): Promise<GenerateReplyResult> {
  const generated = await generateWithFallback(
    config,
    history,
    userMessage,
    preferredModel,
    systemInstruction,
    false,
    12_000,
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
): Promise<ExtractFactsResult> {
  const generated = await generateWithFallback(
    config,
    [],
    payload,
    preferredModel,
    systemInstruction,
    true,
    8_000,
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
    model: generated.model,
  };
}
