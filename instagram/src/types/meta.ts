export interface InstagramMessagingAttachment {
  type?: string;
  payload?: {
    url?: string;
  };
}

export interface InstagramMessagingMessage {
  mid?: string;
  text?: string;
  is_echo?: boolean;
  attachments?: InstagramMessagingAttachment[];
}

export interface InstagramMessagingEvent {
  sender?: { id?: string };
  recipient?: { id?: string };
  timestamp?: number;
  message?: InstagramMessagingMessage;
  reaction?: unknown;
  read?: unknown;
  delivery?: unknown;
}

export interface InstagramWebhookEntry {
  id?: string;
  time?: number;
  messaging?: InstagramMessagingEvent[];
}

export interface InstagramWebhookPayload {
  object?: string;
  entry?: InstagramWebhookEntry[];
}

export interface IncomingInstagramMessage {
  messageId: string;
  senderId: string;
  accountId: string;
  text?: string;
  hasMedia: boolean;
}
