import {commitWrites, findLeadByMessenger, getDoc, queryCollection, setDoc, type FirestoreWrite} from './firestore.js'
import {normalizePhone, replyAnnouncesHandoff} from './prompt.js'
import {isOutsideHours, loadConsultantSnapshot} from './snapshot.js'
import {usesConfirmedNameHandoff, usesTelegramLeadFlow, type Channel, type ClientProfile, type FirebaseAccess, type LeadRecord, type PersistTurnInput, type Qualification} from './types.js'

export interface RestoredConversation {
  history: Array<{role: 'user' | 'model'; text: string}>
  profile: ClientProfile
  leadId: string | null
  botPaused: boolean
  pendingHandoff: boolean
}

function safeId(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80)
}

export function conversationIds(channel: Channel, chatId: string) {
  const contactId = `${channel}:${chatId}`
  return {
    contactId,
    conversationId: `conv-${channel}-${safeId(chatId)}`,
    consultationId: `consult-${channel}-${safeId(chatId)}`,
    leadId: `lead-${channel}-${safeId(chatId)}`,
  }
}

function emptyQualification(): Qualification {
  return {
    course: null, goal: null, situation: null, needs: null, preferences: null,
    budget: null, timeline: null, objections: null, summary: null, nextAction: null,
  }
}

function normalizeFact(value: string): string {
  return value.trim().replace(/\s+/g, ' ')
}

function mergeFact(current: string | null | undefined, next: string | undefined, corrected: boolean): string | null {
  const incoming = next?.trim()
  if (!incoming) return current ?? null
  if (!current) return incoming
  if (corrected) return incoming
  const left = normalizeFact(current).toLowerCase()
  const right = normalizeFact(incoming).toLowerCase()
  if (left === right) return current
  if (right.includes(left)) return incoming
  if (left.includes(right)) return current
  return `${current}; ${incoming}`
}

function refreshFact(current: string | null | undefined, next: string | undefined): string | null {
  const incoming = next?.trim()
  return incoming || current || null
}

function languageOf(value: string | undefined): LeadRecord['preferredLanguage'] {
  const normalized = value?.trim().toLowerCase()
  if (!normalized) return null
  if (normalized === 'kk' || normalized === 'kz' || normalized.includes('kazakh') || normalized.includes('казах') || normalized.includes('қазақ')) return 'kk'
  if (normalized === 'en' || normalized.includes('english') || normalized.includes('англий')) return 'en'
  if (normalized === 'ru' || normalized.includes('russian') || normalized.includes('русск')) return 'ru'
  return null
}

export function phoneFromWhatsAppJid(jid: string): string | null {
  const digits = jid.split('@')[0]?.replace(/\D/g, '') ?? ''
  return digits.length >= 10 ? `+${digits}` : null
}

function correctedSet(profile: ClientProfile): Set<string> {
  return new Set((profile.correctedFields ?? '').split(',').map((item) => item.trim()).filter(Boolean))
}

const FIELD_ALIASES: Record<string, string[]> = {
  name: ['name'],
  phone: ['phone'],
  service: ['service', 'courseInterest', 'course'],
  goal: ['goal'],
  level: ['level', 'situation', 'city'],
  format: ['format', 'preferences'],
  schedule: ['schedule'],
  budget: ['budget'],
  timeline: ['timeline'],
  extra: ['extra', 'needs', 'notes'],
  objections: ['objections'],
}

function collectedFieldValue(profile: ClientProfile, fieldId: string): string | undefined {
  const keys = [fieldId, ...(FIELD_ALIASES[fieldId] ?? [])]
  for (const key of keys) {
    const value = profile[key]?.trim()
    if (value) return value
  }
  return undefined
}

function mapCollectedFields(
  current: Qualification,
  profile: ClientProfile,
  fieldIds: string[],
): Record<string, string | null> {
  const corrected = correctedSet(profile)
  const next: Record<string, string | null> = {...(current.fields ?? {})}
  const ids = new Set([...fieldIds, ...Object.keys(next)])
  for (const key of Object.keys(profile)) {
    if (['language', 'correctedFields', 'summary', 'nextAction'].includes(key)) continue
    if (fieldIds.includes(key)) ids.add(key)
  }
  for (const id of ids) {
    next[id] = mergeFact(next[id], collectedFieldValue(profile, id), corrected.has(id) || (FIELD_ALIASES[id] ?? []).some((key) => corrected.has(key)))
  }
  return next
}

function mapQualification(current: Qualification, profile: ClientProfile, fieldIds: string[] = []): Qualification {
  const corrected = correctedSet(profile)
  const extra = Object.entries(profile)
    .filter(([key]) => !['name', 'phone', 'language', 'courseInterest', 'course', 'service', 'goal', 'level', 'city', 'budget', 'timeline', 'preferences', 'format', 'schedule', 'objections', 'notes', 'summary', 'nextAction', 'needs', 'extra', 'situation', 'correctedFields'].includes(key))
    .map(([key, value]) => `${key}: ${value}`)
    .join('; ')
  return {
    course: mergeFact(current.course, profile.courseInterest || profile.course || profile.service, corrected.has('course') || corrected.has('service') || corrected.has('courseInterest')),
    goal: mergeFact(current.goal, profile.goal, corrected.has('goal')),
    situation: mergeFact(current.situation, profile.situation || profile.level || profile.city, corrected.has('situation') || corrected.has('level') || corrected.has('city')),
    needs: mergeFact(current.needs, profile.needs || profile.extra || extra || profile.notes, corrected.has('needs') || corrected.has('extra')),
    preferences: mergeFact(current.preferences, [profile.preferences, profile.format, profile.schedule].filter(Boolean).join('; ') || undefined, corrected.has('preferences') || corrected.has('format') || corrected.has('schedule')),
    budget: mergeFact(current.budget, profile.budget, corrected.has('budget')),
    timeline: mergeFact(current.timeline, profile.timeline, corrected.has('timeline')),
    objections: mergeFact(current.objections, profile.objections, corrected.has('objections')),
    summary: refreshFact(current.summary, profile.summary || profile.notes),
    nextAction: refreshFact(current.nextAction, profile.nextAction),
    fields: mapCollectedFields(current, profile, fieldIds),
  }
}

export const TELEGRAM_PLACEHOLDER_NAME = 'Клиент Telegram'

export function isTelegramPlaceholderName(name: unknown, username?: unknown): boolean {
  if (typeof name !== 'string') return false
  const value = name.trim()
  if (!value || value === TELEGRAM_PLACEHOLDER_NAME) return true
  const handle = typeof username === 'string' ? username.trim().replace(/^@/, '') : ''
  return Boolean(handle) && (value === `@${handle}` || value === handle)
}

export const WHATSAPP_PLACEHOLDER_NAME = 'Клиент WhatsApp'

export function isWhatsAppPlaceholderName(name: unknown): boolean {
  if (typeof name !== 'string') return false
  const value = name.trim()
  if (!value || value === WHATSAPP_PLACEHOLDER_NAME) return true
  return value.replace(/\D/g, '').length >= 7 && !/[^\d\s()+-]/.test(value)
}

function isPlaceholderLeadName(channel: unknown, name: unknown, username?: unknown): boolean {
  if (channel === 'telegram') return isTelegramPlaceholderName(name, username)
  if (channel === 'whatsapp') return isWhatsAppPlaceholderName(name)
  return false
}

function profileFromLead(lead: Record<string, unknown> | null): ClientProfile {
  if (!lead) return {}
  const qualification = (lead.qualification ?? {}) as Partial<Qualification>
  const profile: ClientProfile = {}
  const placeholder = isPlaceholderLeadName(lead.channel, lead.name, lead.telegramUsername)
  if (typeof lead.name === 'string' && lead.name.trim() && !placeholder) profile.name = lead.name.trim()
  if (typeof lead.phone === 'string' && lead.phone.trim()) profile.phone = lead.phone.trim()
  if (typeof lead.preferredLanguage === 'string' && lead.preferredLanguage.trim()) profile.language = lead.preferredLanguage.trim()
  if (qualification.fields && typeof qualification.fields === 'object') {
    for (const [key, value] of Object.entries(qualification.fields)) {
      if (typeof value === 'string' && value.trim()) profile[key] = value.trim()
    }
  }
  if (!profile.course && qualification.course) profile.course = qualification.course
  if (!profile.service && qualification.course) profile.service = qualification.course
  if (!profile.goal && qualification.goal) profile.goal = qualification.goal
  if (!profile.situation && qualification.situation) profile.situation = qualification.situation
  if (!profile.level && qualification.situation) profile.level = qualification.situation
  if (!profile.needs && qualification.needs) profile.needs = qualification.needs
  if (!profile.extra && qualification.needs) profile.extra = qualification.needs
  if (!profile.preferences && qualification.preferences) profile.preferences = qualification.preferences
  if (!profile.format && qualification.preferences) profile.format = qualification.preferences
  if (!profile.budget && qualification.budget) profile.budget = qualification.budget
  if (!profile.timeline && qualification.timeline) profile.timeline = qualification.timeline
  if (!profile.objections && qualification.objections) profile.objections = qualification.objections
  if (qualification.summary) profile.summary = qualification.summary
  if (qualification.nextAction) profile.nextAction = qualification.nextAction
  return profile
}

export type ChannelConnectionStatus = 'connected' | 'disconnected' | 'error'

async function markChannel(access: FirebaseAccess, channel: Channel, status: ChannelConnectionStatus) {
  await setDoc(access, `organizations/${access.orgId}/assistants/${channel}`, {
    id: channel,
    channel,
    connectionStatus: status,
    lastActivityAt: new Date(),
  }, true)
}

export async function markChannelStatus(
  access: FirebaseAccess,
  channel: Channel,
  status: ChannelConnectionStatus,
): Promise<void> {
  await markChannel(access, channel, status)
}

export async function loadLeadPause(
  access: FirebaseAccess,
  channel: Channel,
  chatId: string,
): Promise<boolean> {
  const ids = conversationIds(channel, chatId)
  const org = `organizations/${access.orgId}`
  const byId = await getDoc(access, `${org}/leads/${ids.leadId}`)
  const lead = byId ?? await findLeadByMessenger(access, ids.contactId)
  return lead?.botPaused === true
}

export async function loadConversationContext(
  access: FirebaseAccess,
  channel: Channel,
  chatId: string,
): Promise<RestoredConversation> {
  const ids = conversationIds(channel, chatId)
  const org = `organizations/${access.orgId}`
  const conversation = await getDoc(access, `${org}/conversations/${ids.conversationId}`)
  const messages = conversation
    ? await queryCollection(access, `${org}/conversations/${ids.conversationId}`, 'messages', {
      orderBy: 'createdAt',
      direction: 'DESCENDING',
      limit: 20,
    })
    : []
  const history: RestoredConversation['history'] = []
  for (const message of messages.slice().reverse()) {
    const text = typeof message.text === 'string' ? message.text.trim() : ''
    if (!text) continue
    if (message.role === 'contact') history.push({role: 'user', text})
    if (message.role === 'assistant' || message.role === 'manager') history.push({role: 'model', text})
  }

  const leadId = typeof conversation?.leadId === 'string' ? conversation.leadId : null
  const lead = leadId
    ? await getDoc(access, `${org}/leads/${leadId}`)
    : await findLeadByMessenger(access, ids.contactId)
  return {
    history,
    profile: profileFromLead(lead),
    leadId: lead?.id ? String(lead.id) : leadId,
    botPaused: lead?.botPaused === true,
    pendingHandoff: conversation?.pendingHandoff === true,
  }
}

export async function persistConsultationTurn(access: FirebaseAccess, input: PersistTurnInput): Promise<{leadId: string | null}> {
  const snapshot = input.snapshot ?? await loadConsultantSnapshot(access, input.channel)
  const now = new Date()
  const ids = conversationIds(input.channel, input.chatId)
  const org = `organizations/${access.orgId}`
  const outsideHours = isOutsideHours(snapshot, now)
  const messageKey = input.messageId ? safeId(input.messageId) : String(now.getTime())
  const batch = usesTelegramLeadFlow(input.channel)
  const writes: FirestoreWrite[] = []
  const writeDoc = async (path: string, data: Record<string, unknown>, merge = false) => {
    if (batch) writes.push({path, data, merge})
    else await setDoc(access, path, data, merge)
  }

  const userMessageId = `msg-${messageKey}-user`
  const assistantMessageId = `msg-${messageKey}-assistant`
  const [conversation, consultation, existingUserMessage] = await Promise.all([
    getDoc(access, `${org}/conversations/${ids.conversationId}`),
    getDoc(access, `${org}/consultations/${ids.consultationId}`),
    getDoc(access, `${org}/conversations/${ids.conversationId}/messages/${userMessageId}`),
  ])
  await writeDoc(`${org}/conversations/${ids.conversationId}`, {
    id: ids.conversationId,
    contactId: ids.contactId,
    channel: input.channel,
    leadId: conversation?.leadId ?? null,
    startedAt: conversation?.startedAt ? new Date(String(conversation.startedAt)) : now,
    lastMessageAt: now,
    outsideHours: Boolean(conversation?.outsideHours) || outsideHours,
  }, true)

  const alreadyStored = Boolean(existingUserMessage)

  await writeDoc(`${org}/consultations/${ids.consultationId}`, {
    id: ids.consultationId,
    conversationId: ids.conversationId,
    contactId: ids.contactId,
    channel: input.channel,
    startedAt: consultation?.startedAt ? new Date(String(consultation.startedAt)) : now,
    endedAt: now,
    leadId: consultation?.leadId ?? null,
    outsideHours: Boolean(consultation?.outsideHours) || outsideHours,
    firstResponseMs: consultation?.firstResponseMs ?? input.firstResponseMs ?? null,
    messageCount: Number(consultation?.messageCount ?? 0) + (alreadyStored ? 0 : (input.inboundOnly ? 1 : 2)),
  }, true)

  if (!alreadyStored) {
    await writeDoc(`${org}/conversations/${ids.conversationId}/messages/${userMessageId}`, {
      id: userMessageId,
      conversationId: ids.conversationId,
      role: 'contact',
      text: input.userText,
      createdAt: now,
    })
    if (!input.inboundOnly && input.replyText.trim()) {
      await writeDoc(`${org}/conversations/${ids.conversationId}/messages/${assistantMessageId}`, {
        id: assistantMessageId,
        conversationId: ids.conversationId,
        role: 'assistant',
        text: input.replyText,
        createdAt: new Date(now.getTime() + 1),
      })
    }
  }

  const leadFlow = usesTelegramLeadFlow(input.channel)
  const rawName = input.profile.name?.trim()
  const phone = normalizePhone(input.profile.phone) || normalizePhone(input.knownPhone)
  const name = leadFlow && isPlaceholderLeadName(input.channel, rawName, input.telegramUsername) ? undefined : rawName
  let leadId: string | null = typeof conversation?.leadId === 'string' ? conversation.leadId : null
  const replyHandoff = leadFlow && replyAnnouncesHandoff(input.replyText)
  const handoff = usesConfirmedNameHandoff(input.channel) && (Boolean(input.handoffRequested) || conversation?.pendingHandoff === true || replyHandoff)
  const canCreateLead = leadFlow || (Boolean(name) && (usesConfirmedNameHandoff(input.channel) || Boolean(phone)))

  if (!canCreateLead && handoff) {
    await writeDoc(`${org}/conversations/${ids.conversationId}`, {pendingHandoff: true}, true)
  }

  if (canCreateLead) {
    const byId = leadId ? await getDoc(access, `${org}/leads/${leadId}`) : null
    const existing = byId ?? await findLeadByMessenger(access, ids.contactId) ?? await getDoc(access, `${org}/leads/${ids.leadId}`)
    const id = existing?.id ? String(existing.id) : ids.leadId
    const latest = await getDoc(access, `${org}/leads/${id}`)
    const currentQualification = (existing?.qualification as Qualification | undefined) ?? emptyQualification()
    const created = !existing
    const applyHandoff = handoff && existing?.needsManager !== true
    const currentPause = latest ? latest.botPaused === true : existing?.botPaused === true
    const pausedNow = input.deferredPersist && existing
      ? currentPause
      : latest?.botPaused === true || existing?.botPaused === true
    const reapplyHandoff = applyHandoff && !(input.deferredPersist && existing)
    const username = input.telegramUsername?.replace(/^@/, '') || (typeof existing?.telegramUsername === 'string' ? existing.telegramUsername.replace(/^@/, '') : '')
    const existingName = existing?.name ? String(existing.name).trim() : ''
    const leadPhone = phone || (existing?.phone ? String(existing.phone) : '')
    const existingPlaceholder = leadFlow && isPlaceholderLeadName(input.channel, existingName, username || existing?.telegramUsername)
    const placeholderName = input.channel === 'whatsapp'
      ? (leadPhone || WHATSAPP_PLACEHOLDER_NAME)
      : (username ? `@${username}` : TELEGRAM_PLACEHOLDER_NAME)
    const leadName = leadFlow
      ? (name || (existingName && !existingPlaceholder ? existingName : placeholderName))
      : ((correctedSet(input.profile).has('name') ? name : (existingName || name)) || name || '')
    const lead: Record<string, unknown> = {
      id,
      name: leadName,
      phone: phone || (existing?.phone ? String(existing.phone) : null),
      messengerId: ids.contactId,
      telegramUsername: input.telegramUsername?.replace(/^@/, '') || (typeof existing?.telegramUsername === 'string' ? existing.telegramUsername : null),
      channel: input.channel,
      preferredLanguage: languageOf(input.profile.language) ?? existing?.preferredLanguage ?? null,
      status: applyHandoff ? 'follow_up' : (existing?.status ? String(existing.status) : 'new'),
      assigneeId: existing?.assigneeId ?? null,
      nextContactAt: existing?.nextContactAt ?? null,
      conversationId: ids.conversationId,
      consultationId: ids.consultationId,
      qualification: mapQualification(currentQualification, input.profile, snapshot.fields.map((field) => field.id)),
      crmExternalId: existing?.crmExternalId ?? null,
      crmSyncStatus: existing?.crmSyncStatus ?? 'not_synced',
      createdBy: existing?.createdBy ?? 'consultant',
      createdAt: existing?.createdAt ? new Date(String(existing.createdAt)) : now,
      updatedAt: now,
      needsManager: applyHandoff || existing?.needsManager === true || latest?.needsManager === true,
      botPaused: leadFlow ? false : reapplyHandoff || pausedNow,
      handoffAt: applyHandoff ? now : (existing?.handoffAt ? new Date(String(existing.handoffAt)) : latest?.handoffAt ? new Date(String(latest.handoffAt)) : null),
    }
    await writeDoc(`${org}/leads/${id}`, lead, true)
    await writeDoc(`${org}/conversations/${ids.conversationId}`, {leadId: id, pendingHandoff: false}, true)
    await writeDoc(`${org}/consultations/${ids.consultationId}`, {leadId: id}, true)
    leadId = id
    if (created) {
      await writeDoc(`${org}/leads/${id}/activities/act-${id}-created`, {
        id: `act-${id}-created`,
        leadId: id,
        kind: 'status',
        from: null,
        to: applyHandoff ? 'follow_up' : 'new',
        actorId: 'consultant',
        actorName: snapshot.config.name,
        createdAt: now,
      })
    }
    if (applyHandoff) {
      await writeDoc(`${org}/leads/${id}/activities/act-${id}-handoff`, {
        id: `act-${id}-handoff`,
        leadId: id,
        kind: 'handoff',
        from: existing?.status ? String(existing.status) : null,
        to: 'follow_up',
        actorId: 'consultant',
        actorName: snapshot.config.name,
        createdAt: now,
      })
    }
  }

  const connectionStatus = input.connectionStatus === 'error' ? 'error' : 'connected'
  if (batch) {
    writes.push({
      path: `${org}/assistants/${input.channel}`,
      data: {id: input.channel, channel: input.channel, connectionStatus, lastActivityAt: new Date()},
      merge: true,
    })
    await commitWrites(access, writes)
  } else {
    await markChannel(access, input.channel, connectionStatus)
  }
  return {leadId}
}

export async function markChannelError(access: FirebaseAccess, channel: Channel): Promise<void> {
  await markChannel(access, channel, 'error')
}
