import { extractMessageContent, type WAMessage, type WAMessageContent } from "@whiskeysockets/baileys";
import { normalizePhone } from "../../consultant-runtime/src/index.js";

export interface SharedContact {
  name: string;
  phone: string | null;
}

function unwrapContent(message: WAMessage): WAMessageContent | undefined {
  return extractMessageContent(message.message);
}

function captionOf(content: WAMessageContent | null | undefined): string | undefined {
  const caption =
    content?.imageMessage?.caption ||
    content?.videoMessage?.caption ||
    content?.documentMessage?.caption;
  const trimmed = caption?.trim();
  return trimmed || undefined;
}

export function extractText(message: WAMessage): string | undefined {
  const content = unwrapContent(message);
  if (!content) {
    return undefined;
  }

  if (content.conversation?.trim()) {
    return content.conversation.trim();
  }

  if (content.extendedTextMessage?.text?.trim()) {
    return content.extendedTextMessage.text.trim();
  }

  return captionOf(content);
}

function digits(value: string): string {
  return value.replace(/\D/g, "");
}

function phoneFromVcard(vcard: string): string | null {
  const waid = vcard.match(/waid=(\d+)/i)?.[1];
  if (waid && waid.length >= 10) {
    return `+${waid}`;
  }
  const tel = vcard.match(/TEL[^:]*:([^\n\r]+)/i)?.[1];
  const phoneDigits = tel ? digits(tel) : "";
  return phoneDigits.length >= 10 ? `+${phoneDigits}` : null;
}

function nameFromVcard(vcard: string, fallback: string): string {
  const fn = vcard.match(/(?:^|\n)FN(?:;[^:\n]*)?:([^\n\r]+)/i)?.[1];
  return (fn || fallback).trim();
}

export function contactsFromMessage(message: WAMessage): SharedContact[] | null {
  const content = unwrapContent(message);
  if (!content) {
    return null;
  }

  if (content.contactMessage) {
    const vcard = content.contactMessage.vcard ?? "";
    return [{
      name: nameFromVcard(vcard, content.contactMessage.displayName ?? ""),
      phone: vcard ? phoneFromVcard(vcard) : null,
    }];
  }

  if (content.contactsArrayMessage?.contacts?.length) {
    return content.contactsArrayMessage.contacts.map((contact) => {
      const vcard = contact.vcard ?? "";
      return {
        name: nameFromVcard(vcard, contact.displayName ?? ""),
        phone: vcard ? phoneFromVcard(vcard) : null,
      };
    });
  }

  return null;
}

export function hasUserFacingContent(message: WAMessage): boolean {
  const content = unwrapContent(message);
  if (!content) {
    return false;
  }
  return Boolean(
    content.conversation ||
      content.extendedTextMessage ||
      content.imageMessage ||
      content.videoMessage ||
      content.audioMessage ||
      content.documentMessage ||
      content.stickerMessage ||
      content.contactMessage ||
      content.contactsArrayMessage ||
      content.locationMessage ||
      content.liveLocationMessage,
  );
}

export function phonesMatch(left: string, right: string): boolean {
  const normalizedLeft = normalizePhone(left);
  const normalizedRight = normalizePhone(right);
  if (normalizedLeft && normalizedRight) {
    return normalizedLeft === normalizedRight;
  }
  return digits(left) === digits(right);
}

export function parseStartCommand(text: string): { start: boolean; extra?: string } {
  const match = text.trim().match(/^\/?start(?:\s+([\s\S]+))?$/i);
  if (!match) {
    return { start: false };
  }
  const extra = match[1]?.trim();
  return extra ? { start: true, extra } : { start: true };
}

export function startUserText(extra?: string): string {
  if (extra) return extra;
  return "The client opened the chat with /start. Write a natural first message. Do not use a canned greeting.";
}

export function messageTimestampMs(message: WAMessage): number {
  const raw = message.messageTimestamp;
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return raw > 1e12 ? raw : raw * 1000;
  }
  if (typeof raw === "string") {
    const parsed = Number(raw);
    if (Number.isFinite(parsed)) {
      return parsed > 1e12 ? parsed : parsed * 1000;
    }
  }
  if (raw && typeof raw === "object" && "toNumber" in raw && typeof raw.toNumber === "function") {
    const parsed = raw.toNumber();
    if (Number.isFinite(parsed)) {
      return parsed > 1e12 ? parsed : parsed * 1000;
    }
  }
  return 0;
}

export function isPrivateChat(remoteJid: string): boolean {
  return !(
    remoteJid.endsWith("@g.us") ||
    remoteJid.endsWith("@broadcast") ||
    remoteJid === "status@broadcast" ||
    remoteJid.endsWith("@newsletter")
  );
}
