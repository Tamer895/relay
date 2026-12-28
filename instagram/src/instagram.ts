import type { AppConfig } from "./types/env.js";

interface GraphResult {
  message_id?: string;
  name?: string;
  username?: string;
  error?: {
    message?: string;
    type?: string;
    code?: number;
  };
}

export interface InstagramSenderProfile {
  name?: string;
  username?: string;
}

function graphUrl(config: AppConfig, path: string): string {
  return `https://${config.graphApiHost}/${config.graphApiVersion}/${path}`;
}

async function graphRequest(
  config: AppConfig,
  path: string,
  init?: RequestInit,
): Promise<GraphResult> {
  const response = await fetch(graphUrl(config, path), {
    ...init,
    headers: {
      Authorization: `Bearer ${config.instagramAccessToken}`,
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  const data = (await response.json()) as GraphResult;
  if (!response.ok) {
    const message =
      data.error?.message ?? `Instagram API error (${response.status})`;
    throw new Error(message);
  }
  return data;
}

/** Unified Login Send API: POST graph.facebook.com/{IG_ID}/messages with System User token. */
export async function sendTextMessage(
  config: AppConfig,
  recipientId: string,
  text: string,
): Promise<void> {
  await graphRequest(config, `${config.instagramAccountId}/messages`, {
    method: "POST",
    body: JSON.stringify({
      recipient: { id: recipientId },
      message: { text },
    }),
  });
}

export async function sendSenderAction(
  config: AppConfig,
  recipientId: string,
  action: "typing_on" | "typing_off",
): Promise<void> {
  await graphRequest(config, `${config.instagramAccountId}/messages`, {
    method: "POST",
    body: JSON.stringify({
      recipient: { id: recipientId },
      sender_action: action,
    }),
  });
}

export async function fetchSenderProfile(
  config: AppConfig,
  senderId: string,
): Promise<InstagramSenderProfile> {
  try {
    const data = await graphRequest(
      config,
      `${encodeURIComponent(senderId)}?fields=name,username`,
    );
    return {
      name: data.name?.trim() || undefined,
      username: data.username?.trim() || undefined,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("instagram profile lookup failed", message);
    return {};
  }
}
