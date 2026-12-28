import type {Lead} from '@/types/models'

/** Temporarily disabled: the lead card only shows the dialog for reading. */
export const PANEL_REPLIES_ENABLED = false

export function canSendFromPanel(lead: Lead): boolean {
  return PANEL_REPLIES_ENABLED
    && (lead.channel === 'telegram' || lead.channel === 'whatsapp')
    && Boolean(lead.conversationId)
    && Boolean(chatIdFromLead(lead))
}

export function chatIdFromLead(lead: Lead): string | null {
  const raw = lead.messengerId?.trim()
  if (!raw) return null
  const prefix = `${lead.channel}:`
  const chatId = raw.startsWith(prefix) ? raw.slice(prefix.length).trim() : raw
  return chatId || null
}
