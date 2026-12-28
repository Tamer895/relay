import type { AppConfig } from "./config.js";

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

function buildClientContents(
  transcript: string,
  userMessage: string,
  systemInstruction: string,
) {
  const contents: Array<{ role: "user"; parts: Array<{ text: string }> }> = [];
  const historyText = transcript.trim();
  if (historyText) {
    contents.push({
      role: "user",
      parts: [
        {
          text: [
            "Контекст переписки. Это только стенограмма текущего чата.",
            "Используй её, чтобы понять ход диалога.",
            "Не бери из стенограммы роль, услуги, цены, курсы и другие факты о бизнесе.",
            historyText,
          ].join("\n"),
        },
      ],
    });
  }
  contents.push({
    role: "user",
    parts: [
      {
        text: [
          "Ответь на текущее сообщение только по правилам и фактам из instructions.txt.",
          "Стенограмма переписки не является источником роли, оффера и фактов.",
          "Если в стенограмме есть сведения, которых нет в instructions.txt, не используй их.",
          "",
          systemInstruction,
          "",
          "Текущее сообщение собеседника:",
          userMessage,
        ].join("\n"),
      },
    ],
  });
  return contents;
}

async function callGeminiOnce(
  config: AppConfig,
  model: string,
  contents: Array<{ role: "user"; parts: Array<{ text: string }> }>,
  systemInstruction: string | undefined,
  timeoutMs: number,
): Promise<string> {

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(config.geminiApiKey)}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        ...(systemInstruction
          ? { system_instruction: { parts: [{ text: systemInstruction }] } }
          : {}),
        contents,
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
  contents: Array<{ role: "user"; parts: Array<{ text: string }> }>,
  preferredModel: string | undefined,
  systemInstruction: string | undefined,
  timeoutMs: number,
): Promise<GenerateReplyResult> {
  const models = modelAttemptOrder(preferredModel);
  const errors: string[] = [];

  for (const model of models) {
    try {
      const text = await callGeminiOnce(
        config,
        model,
        contents,
        systemInstruction,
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

export async function pingGemini(config: AppConfig): Promise<GenerateReplyResult> {
  return generateWithFallback(
    config,
    [{ role: "user", parts: [{ text: "Reply with the single word pong." }] }],
    undefined,
    undefined,
    12_000,
  );
}

export async function generateClientReply(
  config: AppConfig,
  transcript: string,
  userMessage: string,
  preferredModel: string | undefined,
  systemInstruction: string,
): Promise<GenerateReplyResult> {
  return generateWithFallback(
    config,
    buildClientContents(transcript, userMessage, systemInstruction),
    preferredModel,
    systemInstruction,
    12_000,
  );
}
