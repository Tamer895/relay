import {getDoc, listCollection, queryCollection, setDoc} from './firestore.js'
import type {Channel, FirebaseAccess} from './types.js'

export type OutboundChannel = Extract<Channel, 'telegram' | 'whatsapp'>
export type OutboundStatus = 'pending' | 'sending' | 'sent' | 'failed'

export interface OutboundRecord {
  id: string
  leadId: string
  conversationId: string
  channel: OutboundChannel
  chatId: string
  text: string
  status: OutboundStatus
  authorId: string
  authorName: string
  error: string | null
}

function orgPath(access: FirebaseAccess, ...parts: string[]): string {
  return ['organizations', access.orgId, ...parts].join('/')
}

function asOutbound(doc: Record<string, unknown> | null): OutboundRecord | null {
  if (!doc?.id) return null
  const channel = doc.channel === 'telegram' || doc.channel === 'whatsapp' ? doc.channel : null
  const status = doc.status === 'pending' || doc.status === 'sending' || doc.status === 'sent' || doc.status === 'failed'
    ? doc.status
    : null
  const text = typeof doc.text === 'string' ? doc.text.trim() : ''
  const chatId = typeof doc.chatId === 'string' ? doc.chatId.trim() : ''
  const conversationId = typeof doc.conversationId === 'string' ? doc.conversationId : ''
  const leadId = typeof doc.leadId === 'string' ? doc.leadId : ''
  if (!channel || !status || !text || !chatId || !conversationId || !leadId) return null
  return {
    id: String(doc.id),
    leadId,
    conversationId,
    channel,
    chatId,
    text,
    status,
    authorId: typeof doc.authorId === 'string' ? doc.authorId : '',
    authorName: typeof doc.authorName === 'string' ? doc.authorName : '',
    error: typeof doc.error === 'string' ? doc.error : null,
  }
}

export async function listPendingOutbound(
  access: FirebaseAccess,
  channel: OutboundChannel,
  limit = 10,
): Promise<OutboundRecord[]> {
  const createdAtMs = (row: Record<string, unknown>) => {
    const value = row.createdAt
    if (typeof value === 'string') {
      const parsed = Date.parse(value)
      return Number.isNaN(parsed) ? 0 : parsed
    }
    return 0
  }

  const pendingForChannel = (rows: Record<string, unknown>[]) => rows
    .slice()
    .sort((left, right) => createdAtMs(left) - createdAtMs(right))
    .map((row) => asOutbound(row))
    .filter((row): row is OutboundRecord => row !== null && row.channel === channel && row.status === 'pending')
    .slice(0, limit)

  try {
    const rows = await queryCollection(access, orgPath(access), 'outboundMessages', {
      where: [
        {field: 'status', value: 'pending'},
        {field: 'channel', value: channel},
      ],
      limit: Math.max(limit * 5, 20),
    })
    return pendingForChannel(rows)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (!message.includes('firestore 400')) {
      throw error
    }
    console.error('outbound channel query failed, falling back to collection list', error)
    const rows = await listCollection(access, orgPath(access, 'outboundMessages'))
    return pendingForChannel(rows)
  }
}

const STALE_SENDING_MS = 3 * 60 * 1000

function timestampMs(value: unknown): number {
  if (typeof value === 'string') {
    const parsed = Date.parse(value)
    return Number.isNaN(parsed) ? 0 : parsed
  }
  if (typeof value === 'number') return value
  return 0
}

async function listWhatsAppOutbound(access: FirebaseAccess): Promise<Record<string, unknown>[]> {
  try {
    return await queryCollection(access, orgPath(access), 'outboundMessages', {
      where: [
        {field: 'channel', value: 'whatsapp'},
        {field: 'status', op: 'IN', value: ['pending', 'sending']},
      ],
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (!message.includes('firestore 400')) throw error
    console.error('whatsapp outbound status query failed, falling back to channel list', error)
    try {
      return await queryCollection(access, orgPath(access), 'outboundMessages', {
        where: [{field: 'channel', value: 'whatsapp'}],
      })
    } catch (fallbackError) {
      const fallbackMessage = fallbackError instanceof Error ? fallbackError.message : String(fallbackError)
      if (!fallbackMessage.includes('firestore 400')) throw fallbackError
      return listCollection(access, orgPath(access, 'outboundMessages'))
    }
  }
}

async function recoverStaleSending(
  access: FirebaseAccess,
  rows: Record<string, unknown>[],
  wasDelivered?: (id: string) => boolean,
): Promise<void> {
  const now = Date.now()
  for (const row of rows) {
    const item = asOutbound(row)
    if (!item || item.channel !== 'whatsapp') continue
    if (wasDelivered?.(item.id) && (item.status === 'sending' || item.status === 'pending' || item.status === 'failed')) {
      await markOutboundSent(access, item)
      row.status = 'sent'
      console.log('outbound already delivered, marked sent', item.id)
      continue
    }
    if (item.status !== 'sending') continue
    const changedAt = timestampMs(row.updatedAt) || timestampMs(row.createdAt)
    if (!changedAt || now - changedAt < STALE_SENDING_MS) continue
    await setDoc(access, orgPath(access, 'outboundMessages', item.id), {
      status: 'pending',
      error: null,
      updatedAt: new Date(),
    }, true)
    await setMessageDelivery(access, item.conversationId, item.id, 'pending')
    row.status = 'pending'
    console.log('outbound returned to pending', 'whatsapp', item.id)
  }
}

async function setMessageDelivery(
  access: FirebaseAccess,
  conversationId: string,
  messageId: string,
  deliveryStatus: OutboundStatus,
): Promise<void> {
  await setDoc(access, orgPath(access, 'conversations', conversationId, 'messages', messageId), {
    deliveryStatus,
  }, true)
}

export async function claimOutbound(access: FirebaseAccess, id: string): Promise<OutboundRecord | null> {
  const current = asOutbound(await getDoc(access, orgPath(access, 'outboundMessages', id)))
  if (!current || current.status !== 'pending') return null
  await setDoc(access, orgPath(access, 'outboundMessages', id), {
    status: 'sending',
    error: null,
    updatedAt: new Date(),
  }, true)
  await setMessageDelivery(access, current.conversationId, current.id, 'sending')
  return {...current, status: 'sending', error: null}
}

export async function markOutboundSent(access: FirebaseAccess, item: OutboundRecord): Promise<void> {
  const now = new Date()
  await setDoc(access, orgPath(access, 'outboundMessages', item.id), {
    status: 'sent',
    error: null,
    updatedAt: now,
  }, true)
  await setMessageDelivery(access, item.conversationId, item.id, 'sent')
  await setDoc(access, orgPath(access, 'conversations', item.conversationId), {
    lastMessageAt: now,
  }, true)
}

export async function markOutboundFailed(access: FirebaseAccess, item: OutboundRecord, error: string): Promise<void> {
  await setDoc(access, orgPath(access, 'outboundMessages', item.id), {
    status: 'failed',
    error: error.slice(0, 300),
    updatedAt: new Date(),
  }, true)
  await setMessageDelivery(access, item.conversationId, item.id, 'failed')
}

export async function dispatchPendingOutbound(
  access: FirebaseAccess,
  channel: OutboundChannel,
  send: (chatId: string, text: string, item: OutboundRecord) => Promise<void>,
  limit = 10,
  delivery?: {
    wasDelivered: (id: string) => boolean
    rememberDelivered: (id: string) => void
  },
): Promise<number> {
  let pending: OutboundRecord[]
  if (channel === 'whatsapp') {
    const rows = await listWhatsAppOutbound(access)
    await recoverStaleSending(access, rows, delivery?.wasDelivered)
    pending = rows
      .slice()
      .sort((left, right) => timestampMs(left.createdAt) - timestampMs(right.createdAt))
      .map((row) => asOutbound(row))
      .filter((row): row is OutboundRecord => row !== null && row.channel === channel && row.status === 'pending')
      .slice(0, limit)
  } else {
    pending = await listPendingOutbound(access, channel, limit)
  }
  let sent = 0
  for (const item of pending) {
    if (delivery?.wasDelivered(item.id)) {
      await markOutboundSent(access, item)
      continue
    }
    const claimed = await claimOutbound(access, item.id)
    if (!claimed) continue
    let delivered = false
    try {
      await send(claimed.chatId, claimed.text, claimed)
      delivered = true
      delivery?.rememberDelivered(claimed.id)
      await markOutboundSent(access, claimed)
      sent += 1
    } catch (error) {
      if (delivered) {
        console.error('outbound delivered, status update failed', claimed.id)
        continue
      }
      const message = error instanceof Error && error.message ? error.message : String(error)
      await markOutboundFailed(access, claimed, message)
    }
  }
  return sent
}
