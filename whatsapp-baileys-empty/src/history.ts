import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export interface StoredChatMessage {
  id: string;
  fromMe: boolean;
  text: string;
  timestamp: number;
}

interface StoredChat {
  messages: StoredChatMessage[];
  stickyModel?: string;
}

interface ChatStore {
  chats: Record<string, StoredChat>;
}

const STORE_PATH = join(process.cwd(), "data", "chats.json");

let store: ChatStore = { chats: {} };
let loaded = false;

function emptyChat(): StoredChat {
  return { messages: [] };
}

function loadStore(): void {
  if (loaded) {
    return;
  }
  loaded = true;
  mkdirSync(join(process.cwd(), "data"), { recursive: true });
  if (!existsSync(STORE_PATH)) {
    store = { chats: {} };
    return;
  }

  try {
    const parsed = JSON.parse(readFileSync(STORE_PATH, "utf8")) as ChatStore;
    store = parsed?.chats && typeof parsed.chats === "object" ? parsed : { chats: {} };
  } catch {
    store = { chats: {} };
  }
}

function persist(): void {
  mkdirSync(join(process.cwd(), "data"), { recursive: true });
  writeFileSync(STORE_PATH, JSON.stringify(store, null, 2), "utf8");
}

function getChat(chatId: string): StoredChat {
  loadStore();
  const current = store.chats[chatId];
  if (!current) {
    const created = emptyChat();
    store.chats[chatId] = created;
    return created;
  }
  if (!Array.isArray(current.messages)) {
    current.messages = [];
  }
  return current;
}

function sortMessages(messages: StoredChatMessage[]): StoredChatMessage[] {
  return [...messages].sort((left, right) => {
    if (left.timestamp !== right.timestamp) {
      return left.timestamp - right.timestamp;
    }
    return left.id.localeCompare(right.id);
  });
}

export function saveChatMessage(chatId: string, message: StoredChatMessage): boolean {
  const chat = getChat(chatId);
  if (chat.messages.some((item) => item.id === message.id)) {
    return false;
  }
  chat.messages.push(message);
  chat.messages = sortMessages(chat.messages);
  persist();
  return true;
}

export function getChatTranscript(chatId: string, excludeId?: string): string {
  const chat = getChat(chatId);
  return sortMessages(chat.messages)
    .filter((message) => message.id !== excludeId)
    .map((message) => {
      const speaker = message.fromMe ? "С нашей стороны" : "Собеседник";
      return `${speaker}: ${message.text}`;
    })
    .join("\n");
}

export function getStickyModel(chatId: string): string | undefined {
  return getChat(chatId).stickyModel;
}

export function setStickyModel(chatId: string, model: string): void {
  const chat = getChat(chatId);
  chat.stickyModel = model;
  persist();
}

export function getOldestMessage(chatId: string): StoredChatMessage | undefined {
  const messages = sortMessages(getChat(chatId).messages);
  return messages[0];
}

export function chatMessageCount(chatId: string): number {
  return getChat(chatId).messages.length;
}
