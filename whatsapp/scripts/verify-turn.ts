import { generateKeyPairSync } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { WAMessage } from "@whiskeysockets/baileys";
import type { FirebaseAccess } from "../../consultant-runtime/src/types.js";
import type { AppConfig } from "../src/config.js";

const workdir = mkdtempSync(join(tmpdir(), "wa-verify-"));
mkdirSync(join(workdir, "data"), { recursive: true });
const now = Date.now();
writeFileSync(join(workdir, "data", "processed.json"), JSON.stringify({
  "77010000009@s.whatsapp.net:interrupted": { state: "processing", at: now },
  "77010000009@s.whatsapp.net:finished": { state: "done", at: now },
}));
process.chdir(workdir);

const { createWhatsAppConsultant, OWN_CONTACT_MESSAGE, TEXT_ONLY_MESSAGE, UNAVAILABLE_MESSAGE } = await import("../src/consultant.ts");
const { HANDOFF_REPLY } = await import("../../consultant-runtime/src/prompt.ts");

const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const access: FirebaseAccess = {
  projectId: "local-test",
  orgId: "org-test",
  account: {
    client_email: "test@example.com",
    private_key: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
    project_id: "local-test",
  },
};
const config: AppConfig = {
  geminiApiKey: "test-key",
  geminiModel: "gemini-3.5-flash-lite",
  businessName: "Test",
  botEnabled: true,
  firebaseProjectId: "local-test",
  firebaseOrgId: "org-test",
  firebaseServiceAccount: "{}",
};

type Stored = Record<string, unknown>;
const docs = new Map<string, Stored>();
const events: string[] = [];
const replyPrompts: string[] = [];
let commitCalls = 0;
let messageQueries = 0;
let knowledgeReads = 0;
let commitFailure: "none" | "error" | "quota" = "none";
let geminiFails = false;
let snapshotFails = false;
let knowledgeContent = "";
const slowReplies = new Map<string, number>();

function encode(value: unknown): unknown {
  if (value === null || value === undefined) return { nullValue: null };
  if (typeof value === "boolean") return { booleanValue: value };
  if (typeof value === "number") return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
  if (value instanceof Date) return { timestampValue: value.toISOString() };
  if (Array.isArray(value)) return { arrayValue: { values: value.map(encode) } };
  if (typeof value === "object") {
    return { mapValue: { fields: Object.fromEntries(Object.entries(value as Stored).map(([key, item]) => [key, encode(item)])) } };
  }
  return { stringValue: String(value) };
}

function decode(value: any): unknown {
  if (!value || typeof value !== "object") return null;
  if ("nullValue" in value) return null;
  if ("booleanValue" in value) return value.booleanValue;
  if ("integerValue" in value) return Number(value.integerValue);
  if ("doubleValue" in value) return value.doubleValue;
  if ("timestampValue" in value) return value.timestampValue;
  if ("stringValue" in value) return value.stringValue;
  if ("arrayValue" in value) return (value.arrayValue.values ?? []).map(decode);
  if ("mapValue" in value) return Object.fromEntries(Object.entries(value.mapValue.fields ?? {}).map(([key, item]) => [key, decode(item)]));
  return null;
}

function documentPath(url: string): string {
  const marker = "/documents/";
  const index = url.indexOf(marker);
  return decodeURIComponent(url.slice(index + marker.length).split("?")[0] ?? "");
}

function toDocument(path: string, data: Stored) {
  return {
    name: `projects/local-test/databases/(default)/documents/${path}`,
    fields: Object.fromEntries(Object.entries(data).map(([key, value]) => [key, encode(value)])),
  };
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = input instanceof Request ? input.url : String(input);
  if (url.startsWith("https://oauth2.googleapis.com/token")) {
    return Response.json({ access_token: "test-token", expires_in: 3600 });
  }
  if (url.includes("generativelanguage.googleapis.com")) {
    if (geminiFails) return Response.json({ error: { message: "model unavailable" } }, { status: 503 });
    const body = JSON.parse(String(init?.body ?? "{}"));
    const json = body.generationConfig?.responseMimeType === "application/json";
    if (json) {
      events.push("gemini:extract");
      return Response.json({ candidates: [{ content: { parts: [{ text: '{"profile_updates":{"goal":"IELTS"},"dialogue_phase":"open","correctedFields":[],"handoffRequested":false}' }] } }] });
    }
    const contents = body.contents as Array<{ parts: Array<{ text: string }> }>;
    const clientMessage = contents[contents.length - 1]?.parts?.[0]?.text ?? "";
    for (const [marker, delay] of slowReplies) {
      if (clientMessage.includes(marker)) await sleep(delay);
    }
    events.push("gemini:reply");
    replyPrompts.push(String(body.system_instruction?.parts?.[0]?.text ?? ""));
    return Response.json({ candidates: [{ content: { parts: [{ text: "Здравствуйте! Чем могу помочь?" }] } }] });
  }
  if (url.includes(":commit")) {
    commitCalls += 1;
    events.push("firestore:commit");
    if (commitFailure === "error") return Response.json({ error: { message: "commit unavailable" } }, { status: 400 });
    if (commitFailure === "quota") return Response.json({ error: { message: "Quota exceeded." } }, { status: 429 });
    const body = JSON.parse(String(init?.body ?? "{}")) as { writes?: Array<{ update?: { name?: string; fields?: Record<string, unknown> }; updateMask?: unknown }> };
    for (const write of body.writes ?? []) {
      const path = decodeURIComponent((write.update?.name ?? "").split("/documents/")[1] ?? "");
      const incoming = Object.fromEntries(Object.entries(write.update?.fields ?? {}).map(([key, value]) => [key, decode(value)]));
      docs.set(path, write.updateMask ? { ...(docs.get(path) ?? {}), ...incoming } : incoming);
    }
    return Response.json({ writeResults: [] });
  }
  if (url.includes(":runQuery")) {
    const body = JSON.parse(String(init?.body ?? "{}"));
    const parent = documentPath(url.replace(":runQuery", ""));
    const collectionId = body.structuredQuery?.from?.[0]?.collectionId;
    if (collectionId === "messages") messageQueries += 1;
    if (collectionId !== "messages" && collectionId !== "leads") return Response.json([]);
    const filter = body.structuredQuery?.where?.fieldFilter;
    const rows = [...docs.entries()]
      .filter(([path]) => path.startsWith(`${parent}/`) && path.slice(parent.length + 1).split("/").length === 2 && path.slice(parent.length + 1).split("/")[0] === collectionId)
      .filter(([, data]) => !filter || data[filter.field.fieldPath] === decode(filter.value))
      .sort(([, left], [, right]) => String(right.createdAt).localeCompare(String(left.createdAt)))
      .map(([path, data]) => ({ document: toDocument(path, data) }));
    return Response.json(rows);
  }
  if (url.includes("firestore.googleapis.com")) {
    const path = documentPath(url);
    const method = init?.method ?? "GET";
    if (method === "PATCH") {
      const body = JSON.parse(String(init?.body ?? "{}"));
      const incoming = Object.fromEntries(Object.entries(body.fields ?? {}).map(([key, value]) => [key, decode(value)]));
      docs.set(path, url.includes("updateMask") ? { ...(docs.get(path) ?? {}), ...incoming } : incoming);
      events.push(`firestore:patch:${path}`);
      return Response.json({ name: path });
    }
    if (url.includes("pageSize=")) {
      if (path.endsWith("/knowledgeBase")) {
        knowledgeReads += 1;
        if (snapshotFails) return Response.json({ error: { message: "knowledge unavailable" } }, { status: 400 });
        if (knowledgeContent) {
          return Response.json({ documents: [toDocument(`${path}/kb-new`, { id: "kb-new", title: "ГАГС", content: knowledgeContent, active: true })] });
        }
      }
      return Response.json({ documents: [] });
    }
    const data = docs.get(path);
    if (!data) {
      if (path.endsWith("/settings/assistantDefaults")) {
        return Response.json(toDocument(path, { name: "Consultant", goal: "Помочь клиенту", workMode: "always" }));
      }
      return new Response(JSON.stringify({ error: { message: "not found" } }), { status: 404 });
    }
    return Response.json(toDocument(path, data));
  }
  return new Response("unexpected", { status: 500 });
}) as typeof fetch;

let transportDown = false;
const consultant = createWhatsAppConsultant({
  access,
  config,
  transport: () => transportDown ? null : {
    async sendText(jid: string, text: string) {
      events.push(`reply:${jid}:${text}`);
    },
    async setPresence(jid: string, state: string) {
      events.push(`presence:${jid}:${state}`);
    },
  },
});

const failures: string[] = [];
function check(label: string, condition: boolean, detail?: unknown) {
  if (condition) console.log("PASS", label);
  else {
    failures.push(label);
    console.log("FAIL", label, detail === undefined ? "" : JSON.stringify(detail));
  }
}

let messageCounter = 0;
function textMessage(chat: string, text: string, id = `m${++messageCounter}`): WAMessage {
  return { key: { remoteJid: chat, id, fromMe: false }, message: { conversation: text }, messageTimestamp: Math.floor(Date.now() / 1000) } as WAMessage;
}

function phoneOf(chat: string): string {
  return `+${chat.split("@")[0]}`;
}

async function deliver(message: WAMessage) {
  await consultant.handleMessage(message, phoneOf(message.key.remoteJid ?? ""));
  await consultant.idle();
}

function safe(chat: string) {
  return chat.replace(/[^a-zA-Z0-9_-]/g, "_");
}

function panelMessages(chat: string) {
  const prefix = `organizations/org-test/conversations/conv-whatsapp-${safe(chat)}/messages/`;
  return [...docs.entries()]
    .filter(([path]) => path.startsWith(prefix))
    .map(([, data]) => data)
    .sort((left, right) => String(left.createdAt).localeCompare(String(right.createdAt)));
}

function leadOf(chat: string) {
  return docs.get(`organizations/org-test/leads/lead-whatsapp-${safe(chat)}`);
}

function replies(chat?: string) {
  return events.filter((item) => item.startsWith(chat ? `reply:${chat}:` : "reply:")).map((item) => item.split(":").slice(2).join(":"));
}

function pendingQueue(): Array<{ chatId: string; userText: string }> {
  const path = join(workdir, "data", "pending-persist.json");
  return existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : [];
}

async function main() {
  const chat = "77010000001@s.whatsapp.net";
  events.length = 0;
  await deliver(textMessage(chat, "Здравствуйте", "first"));
  const replyIndex = events.findIndex((item) => item.startsWith("reply:"));
  const commitIndex = events.indexOf("firestore:commit");
  check("client receives the generated reply", replies(chat)[0] === "Здравствуйте! Чем могу помочь?", events);
  check("typing presence is shown during the turn", events.includes(`presence:${chat}:composing`), events);
  check("reply is sent before the panel write is committed", replyIndex >= 0 && commitIndex > replyIndex, events);
  check("WhatsApp turn writes the panel in one commit", events.filter((item) => item === "firestore:commit").length === 1 && !events.some((item) => item.startsWith("firestore:patch")), events);
  check("incoming message and reply are stored for the panel", panelMessages(chat).length === 2, panelMessages(chat));
  const first = leadOf(chat);
  check("first turn creates the WhatsApp lead with the phone as temporary name", first?.name === "+77010000001" && first?.phone === "+77010000001", first);
  check("WhatsApp lead is not paused", first?.botPaused === false, first?.botPaused);
  check("qualification from extraction is stored", JSON.stringify(first?.qualification ?? {}).includes("IELTS"), first?.qualification);
  check("channel status is connected after the turn", docs.get("organizations/org-test/assistants/whatsapp")?.connectionStatus === "connected");

  const repliesBefore = replies().length;
  await deliver(textMessage(chat, "Здравствуйте", "first"));
  check("redelivered message does not get a second reply", replies().length === repliesBefore, replies());

  const interruptedChat = "77010000009@s.whatsapp.net";
  await deliver(textMessage(interruptedChat, "После перезапуска", "interrupted"));
  check("message left in processing by a stopped run is handled again", replies(interruptedChat).length === 1, replies(interruptedChat));
  await deliver(textMessage(interruptedChat, "Уже отвечено", "finished"));
  check("message completed by a previous run is not answered again", replies(interruptedChat).length === 1, replies(interruptedChat));

  const queuedChat = "77010000002@s.whatsapp.net";
  commitFailure = "error";
  events.length = 0;
  await deliver(textMessage(queuedChat, "Запись не удалась"));
  check("client still receives a reply when the panel write fails", replies(queuedChat).length === 1, events);
  check("failed panel write is kept in the local queue", pendingQueue().some((item) => item.userText === "Запись не удалась"), pendingQueue());
  commitFailure = "none";
  await deliver(textMessage(queuedChat, "Следующее сообщение"));
  const queuedOrder = panelMessages(queuedChat).filter((item) => item.role === "contact").map((item) => item.text);
  check("queued write of the chat is saved before the next message", queuedOrder.join("|") === "Запись не удалась|Следующее сообщение", queuedOrder);
  check("local queue is cleared after success", pendingQueue().length === 0, pendingQueue());

  const handoffChat = "77010000003@s.whatsapp.net";
  events.length = 0;
  await deliver(textMessage(handoffChat, "Хочу поговорить с менеджером"));
  check("handoff sends one final manager reply", replies(handoffChat).join("|") === HANDOFF_REPLY, replies(handoffChat));
  const handed = leadOf(handoffChat);
  check("handoff moves the lead to follow_up with needsManager", handed?.status === "follow_up" && handed?.needsManager === true, handed);
  check("handoff does not pause the bot", handed?.botPaused === false, handed?.botPaused);
  await deliver(textMessage(handoffChat, "А сколько стоит курс?"));
  check("bot keeps answering after handoff", replies(handoffChat)[1] === "Здравствуйте! Чем могу помочь?", replies(handoffChat));

  const failedChat = "77010000004@s.whatsapp.net";
  geminiFails = true;
  events.length = 0;
  await deliver(textMessage(failedChat, "Модель недоступна"));
  geminiFails = false;
  check("model failure sends the unavailable reply", replies(failedChat)[0] === UNAVAILABLE_MESSAGE, events);
  check("failed turn is stored in the panel", panelMessages(failedChat).some((item) => item.text === "Модель недоступна"), panelMessages(failedChat));
  check("failed turn marks the channel as error", docs.get("organizations/org-test/assistants/whatsapp")?.connectionStatus === "error");

  const orderChat = "77010000005@s.whatsapp.net";
  slowReplies.set("Первое", 400);
  events.length = 0;
  const firstTurn = consultant.handleMessage(textMessage(orderChat, "Первое"), phoneOf(orderChat));
  const secondTurn = consultant.handleMessage(textMessage(orderChat, "Второе"), phoneOf(orderChat));
  await Promise.all([firstTurn, secondTurn]);
  await consultant.idle();
  slowReplies.clear();
  const ordered = panelMessages(orderChat).filter((item) => item.role === "contact").map((item) => item.text);
  check("two messages in one chat are processed in arrival order", ordered.join("|") === "Первое|Второе", ordered);
  check("second message waits for the first reply", replies(orderChat).length === 2, replies(orderChat));

  const restoreChat = "77010000006@s.whatsapp.net";
  const conversationPath = `organizations/org-test/conversations/conv-whatsapp-${safe(restoreChat)}`;
  docs.set(conversationPath, { id: `conv-whatsapp-${safe(restoreChat)}`, channel: "whatsapp", leadId: null });
  docs.set(`${conversationPath}/messages/old-user`, { id: "old-user", role: "contact", text: "Меня интересует IELTS", createdAt: "2026-01-01T00:00:00.000Z" });
  docs.set(`${conversationPath}/messages/old-bot`, { id: "old-bot", role: "assistant", text: "Расскажу про IELTS", createdAt: "2026-01-01T00:00:01.000Z" });
  const queriesBefore = messageQueries;
  await deliver(textMessage(restoreChat, "Продолжим"));
  check("history is restored from Firestore when the local history is empty", messageQueries - queriesBefore === 1, messageQueries - queriesBefore);
  const sessions = JSON.parse(readFileSync(join(workdir, "data", "sessions.json"), "utf8"));
  check("restored history is kept locally", JSON.stringify(sessions[restoreChat]?.history ?? []).includes("Расскажу про IELTS"));
  const queriesAfterRestore = messageQueries;
  await deliver(textMessage(restoreChat, "Ещё вопрос"));
  check("history is not read again when the local history exists", messageQueries === queriesAfterRestore, messageQueries - queriesAfterRestore);

  writeFileSync(join(workdir, "data", "snapshot.json"), JSON.stringify({
    savedAt: Date.now(),
    snapshot: {
      organizationName: "Organization",
      timezone: "Asia/Almaty",
      schedule: {},
      config: { name: "Consultant", role: "Consultant", goal: "Старая цель", tone: "friendly", replyLength: "medium", languages: ["ru"], workMode: "always" },
      desiredEnabled: true,
      knowledge: [{ id: "old", title: "Старая запись", category: "other", content: "Старые данные базы знаний", language: "ru", active: true, validUntil: null }],
      fields: [],
      loadedAt: Date.now(),
    },
  }));
  knowledgeContent = "ГАГС - Это Генерал Азимов Государственной Станции";
  replyPrompts.length = 0;
  const readsBefore = knowledgeReads;
  await deliver(textMessage("77010000007@s.whatsapp.net", "Что такое ГАГС?"));
  const freshPrompt = replyPrompts[replyPrompts.length - 1] ?? "";
  check("knowledge base is read from Firestore despite a fresh local copy", knowledgeReads > readsBefore, knowledgeReads - readsBefore);
  check("model receives the knowledge added in Firestore", freshPrompt.includes(knowledgeContent) && !freshPrompt.includes("Старые данные базы знаний"));
  check("prompt gives current knowledge priority over earlier replies", freshPrompt.includes("take priority over earlier consultant replies"));

  snapshotFails = true;
  replyPrompts.length = 0;
  await deliver(textMessage("77010000008@s.whatsapp.net", "Резервная копия"));
  snapshotFails = false;
  check("Firestore failure uses the saved local copy", (replyPrompts[replyPrompts.length - 1] ?? "").includes(knowledgeContent));

  const mediaChat = "77010000010@s.whatsapp.net";
  await deliver({ key: { remoteJid: mediaChat, id: "img", fromMe: false }, message: { imageMessage: {} } } as WAMessage);
  check("non-text message gets the text-only reply", replies(mediaChat)[0] === TEXT_ONLY_MESSAGE, replies(mediaChat));
  await deliver({
    key: { remoteJid: mediaChat, id: "contact", fromMe: false },
    message: { contactMessage: { displayName: "Друг", vcard: "BEGIN:VCARD\nFN:Друг\nTEL;waid=77019999999:+7 701 999 99 99\nEND:VCARD" } },
  } as WAMessage);
  check("foreign contact asks for the client's own contact", replies(mediaChat)[1] === OWN_CONTACT_MESSAGE, replies(mediaChat));

  const startChat = "77010000011@s.whatsapp.net";
  await deliver(textMessage(startChat, "start"));
  check("start opens the dialogue with a consultant reply", replies(startChat).length === 1 && Boolean(leadOf(startChat)), replies(startChat));

  docs.set("organizations/org-test/assistants/whatsapp", { ...(docs.get("organizations/org-test/assistants/whatsapp") ?? {}), desiredEnabled: false });
  const disabledChat = "77010000012@s.whatsapp.net";
  await deliver(textMessage(disabledChat, "Есть кто?"));
  check("disabled assistant answers that the consultant is unavailable", (replies(disabledChat)[0] ?? "").includes("временно недоступен"), replies(disabledChat));
  check("disabled assistant still stores the turn", panelMessages(disabledChat).length === 2, panelMessages(disabledChat));
  docs.set("organizations/org-test/assistants/whatsapp", { ...(docs.get("organizations/org-test/assistants/whatsapp") ?? {}), desiredEnabled: true });

  const offlineChat = "77010000013@s.whatsapp.net";
  transportDown = true;
  await deliver(textMessage(offlineChat, "Сокет закрыт", "offline"));
  transportDown = false;
  check("turn without a WhatsApp connection is not stored as answered", panelMessages(offlineChat).length === 0, panelMessages(offlineChat));
  await deliver(textMessage(offlineChat, "Сокет закрыт", "offline"));
  check("message that was not answered can be handled after reconnect", replies(offlineChat).length === 1, replies(offlineChat));

  const quotaChat = "77010000014@s.whatsapp.net";
  commitFailure = "quota";
  await deliver(textMessage(quotaChat, "Квота закончилась"));
  const commitsAfterQuota = commitCalls;
  await consultant.retryPendingPersists();
  check("quota error postpones the queued write retry", commitCalls === commitsAfterQuota && pendingQueue().some((item) => item.userText === "Квота закончилась"), { commits: commitCalls - commitsAfterQuota, queue: pendingQueue() });
  commitFailure = "none";

  rmSync(workdir, { recursive: true, force: true });
  if (failures.length) {
    console.error(`${failures.length} checks failed`);
    process.exit(1);
  }
  console.log("all WhatsApp turn checks passed");
}

void main();
