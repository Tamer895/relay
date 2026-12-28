import { firebaseAccessFromEnv, getDoc } from "../../consultant-runtime/src/index.js";
import type { WorkerEnv } from "./types/env.js";

interface JwtHeader {
  alg?: string;
  kid?: string;
}

interface JwtPayload {
  aud?: string;
  iss?: string;
  sub?: string;
  exp?: number;
}

interface JwkSet {
  keys?: Array<JsonWebKey & { kid?: string }>;
}

function decodeBase64Url(value: string): Uint8Array {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (value.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function decodeJson<T>(value: string): T {
  return JSON.parse(new TextDecoder().decode(decodeBase64Url(value))) as T;
}

async function verifyFirebaseIdToken(token: string, projectId: string): Promise<string> {
  const [headerPart, payloadPart, signaturePart] = token.split(".");
  if (!headerPart || !payloadPart || !signaturePart) throw new Error("unauthorized");

  const header = decodeJson<JwtHeader>(headerPart);
  const payload = decodeJson<JwtPayload>(payloadPart);
  if (header.alg !== "RS256" || !header.kid || !payload.sub) throw new Error("unauthorized");
  if (payload.aud !== projectId || payload.iss !== `https://securetoken.google.com/${projectId}`) {
    throw new Error("unauthorized");
  }
  if (!payload.exp || payload.exp * 1000 <= Date.now()) throw new Error("unauthorized");

  const response = await fetch("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com");
  if (!response.ok) throw new Error("unauthorized");
  const jwks = await response.json() as JwkSet;
  const jwk = jwks.keys?.find((item) => item.kid === header.kid);
  if (!jwk) throw new Error("unauthorized");

  const key = await crypto.subtle.importKey(
    "jwk",
    jwk,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["verify"],
  );
  const signature = decodeBase64Url(signaturePart);
  const signed = new TextEncoder().encode(`${headerPart}.${payloadPart}`);
  const signatureBytes = new Uint8Array(signature);
  const signedBytes = new Uint8Array(signed);
  const valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, signatureBytes, signedBytes);
  if (!valid) throw new Error("unauthorized");
  return payload.sub;
}

export async function requirePanelMember(request: Request, env: WorkerEnv): Promise<string> {
  const header = request.headers.get("Authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) throw new Error("unauthorized");

  const projectId = env.FIREBASE_PROJECT_ID?.trim() || "panel-6e766";
  const uid = await verifyFirebaseIdToken(token, projectId);
  const access = firebaseAccessFromEnv(env);
  const user = await getDoc(access, `users/${uid}`);
  if (!user || user.organizationId !== access.orgId) throw new Error("unauthorized");
  const member = await getDoc(access, `organizations/${access.orgId}/members/${uid}`);
  if (!member || (typeof member.status === "string" && member.status !== "active")) {
    throw new Error("unauthorized");
  }
  return uid;
}
