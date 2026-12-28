import {loadConversationContext, markChannelError, persistConsultationTurn} from './leads.js'
import {buildConsultantPrompt, buildExtractionPrompt, detectHandoffRequest, extractPhone, HANDOFF_REPLY, normalizePhone, sanitizeClientReply, wrapUntrustedClientMessage} from './prompt.js'
import {loadConsultantSnapshot} from './snapshot.js'
import {usesConfirmedNameHandoff, usesTelegramLeadFlow, type Channel, type ClientProfile, type ConsultantSnapshot, type FirebaseAccess} from './types.js'

export interface ChatTurn {
  role: 'user' | 'model'
  text: string
}

export interface GeneratedReply {
  text: string
  profileUpdates?: ClientProfile
  dialoguePhase?: string | null
  model?: string
}

export interface ExtractedFacts {
  profileUpdates: ClientProfile
  dialoguePhase: string | null
  correctedFields?: string[]
  handoffRequested?: boolean
  model?: string
}

export interface ConsultantTurnInput {
  access: FirebaseAccess
  channel: Channel
  chatId: string
  userText: string
  history: ChatTurn[]
  profile: ClientProfile
  dialoguePhase: string
  knownPhone?: string | null
  knownName?: string | null
  telegramUsername?: string | null
  snapshot?: ConsultantSnapshot | null
  messageId?: string | null
  generate: (systemInstruction: string, clientMessage: string) => Promise<GeneratedReply>
  extract?: (systemInstruction: string, payload: string) => Promise<ExtractedFacts>
  onReply?: (reply: string) => Promise<void>
  persistBeforeReply?: boolean
  persistRequired?: boolean
  pendingHandoff?: boolean
  replyBeforePersist?: boolean
  onPersistFailure?: (error: unknown, reply: string, profile: ClientProfile, handoffRequested: boolean) => Promise<void>
}

export interface ConsultantTurnResult {
  reply: string
  profile: ClientProfile
  dialoguePhase: string
  model?: string
  leadId: string | null
  disabled: boolean
  handoffRequested: boolean
  persisted: boolean
}

function mergeProfile(current: ClientProfile, updates: ClientProfile, correctedFields: string[] = []): ClientProfile {
  const corrected = new Set(correctedFields)
  const next = {...current}
  for (const [key, value] of Object.entries(updates)) {
    const incoming = value.trim()
    if (!incoming) continue
    const existing = next[key]?.trim()
    if (!existing || corrected.has(key) || key === 'summary' || key === 'nextAction' || key === 'language') {
      next[key] = incoming
      continue
    }
    const left = existing.toLowerCase()
    const right = incoming.toLowerCase()
    if (left === right || left.includes(right)) continue
    if (right.includes(left)) {
      next[key] = incoming
      continue
    }
    next[key] = `${existing}; ${incoming}`
  }
  if (correctedFields.length) next.correctedFields = correctedFields.join(',')
  return next
}

async function persistTurn(
  input: ConsultantTurnInput,
  snapshot: ConsultantSnapshot,
  reply: string,
  profile: ClientProfile,
  firstResponseMs: number,
  handoffRequested: boolean,
): Promise<{leadId: string | null; persisted: boolean}> {
  const payload = {
    channel: input.channel,
    chatId: input.chatId,
    userText: input.userText,
    replyText: reply,
    profile,
    knownPhone: normalizePhone(input.knownPhone) || extractPhone(input.userText),
    telegramUsername: input.telegramUsername,
    firstResponseMs,
    snapshot,
    messageId: input.messageId,
    handoffRequested,
  }
  const attempts = input.replyBeforePersist && input.onPersistFailure
    ? 1
    : input.persistRequired || input.persistBeforeReply ? 3 : 1
  let lastError: unknown
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const persisted = await persistConsultationTurn(input.access, payload)
      return {leadId: persisted.leadId, persisted: true}
    } catch (error) {
      lastError = error
      console.error('persist consultation turn failed', error)
      if (attempt < attempts - 1) {
        const message = error instanceof Error ? error.message : String(error)
        const delay = message.includes('429') || message.includes('Quota exceeded')
          ? 2_000 * (attempt + 1)
          : 250 * (attempt + 1)
        await new Promise((resolve) => setTimeout(resolve, delay))
      }
    }
  }
  if (input.persistRequired) {
    throw lastError instanceof Error ? lastError : new Error('persist-failed')
  }
  return {leadId: null, persisted: false}
}

export async function persistPausedInbound(input: {
  access: FirebaseAccess
  channel: Channel
  chatId: string
  userText: string
  profile: ClientProfile
  knownPhone?: string | null
  telegramUsername?: string | null
  snapshot?: ConsultantSnapshot | null
  messageId?: string | null
}): Promise<void> {
  const snapshot = input.snapshot ?? await loadConsultantSnapshot(input.access, input.channel)
  let lastError: unknown
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      await persistConsultationTurn(input.access, {
        channel: input.channel,
        chatId: input.chatId,
        userText: input.userText,
        replyText: '',
        profile: input.profile,
        knownPhone: input.knownPhone,
        telegramUsername: input.telegramUsername,
        snapshot,
        messageId: input.messageId,
        inboundOnly: true,
      })
      return
    } catch (error) {
      lastError = error
      if (attempt < 2) {
        const message = error instanceof Error ? error.message : String(error)
        const delay = message.includes('429') || message.includes('Quota exceeded')
          ? 2_000 * (attempt + 1)
          : 250 * (attempt + 1)
        await new Promise((resolve) => setTimeout(resolve, delay))
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error('persist-failed')
}

export async function runConsultantTurn(input: ConsultantTurnInput): Promise<ConsultantTurnResult> {
  const started = Date.now()
  const persistBeforeReply = Boolean(input.persistBeforeReply)
  try {
    const snapshot = input.snapshot ?? await loadConsultantSnapshot(input.access, input.channel)
    const phoneHint = normalizePhone(input.knownPhone) || extractPhone(input.userText)
    const allowKnownName = !usesConfirmedNameHandoff(input.channel) || Boolean(input.knownPhone)
    const promptProfile = {
      ...input.profile,
      ...(allowKnownName && input.knownName?.trim() && !input.profile.name ? {name: input.knownName.trim()} : {}),
      ...(phoneHint && !input.profile.phone ? {phone: phoneHint} : {}),
    }

    if (!snapshot.desiredEnabled) {
      const reply = `${snapshot.config.name} сейчас временно недоступен. Менеджер свяжется с вами.`
      const firstResponseMs = Date.now() - started
      if ((!persistBeforeReply || input.replyBeforePersist) && input.onReply) await input.onReply(reply)
      let persisted: {leadId: string | null; persisted: boolean}
      try {
        persisted = await persistTurn(input, snapshot, reply, promptProfile, firstResponseMs, false)
      } catch (error) {
        if (input.replyBeforePersist && input.onReply && input.onPersistFailure) {
          await input.onPersistFailure(error, reply, promptProfile, false)
          persisted = {leadId: null, persisted: false}
        } else {
          throw error
        }
      }
      if (persistBeforeReply && input.onReply && !input.replyBeforePersist) await input.onReply(reply)
      return {
        reply,
        profile: promptProfile,
        dialoguePhase: input.dialoguePhase,
        leadId: persisted.leadId,
        disabled: true,
        handoffRequested: false,
        persisted: persisted.persisted,
      }
    }

    const replyPrompt = buildConsultantPrompt(
      snapshot,
      input.channel,
      promptProfile,
      input.dialoguePhase,
      input.extract ? 'text' : 'json',
    )
    const generated = await input.generate(replyPrompt, wrapUntrustedClientMessage(input.userText))
    let reply = sanitizeClientReply(generated.text)
    if (!reply) throw new Error('empty consultant reply')
    const firstResponseMs = Date.now() - started
    if (!persistBeforeReply && input.onReply && !input.replyBeforePersist) await input.onReply(reply)

    let profile = mergeProfile(promptProfile, generated.profileUpdates ?? {})
    let dialoguePhase = generated.dialoguePhase || input.dialoguePhase
    let model = generated.model
    let handoffRequested = detectHandoffRequest(input.userText)

    if (input.extract) {
      try {
        const extractionPrompt = buildExtractionPrompt(snapshot, profile)
        const extracted = await input.extract(extractionPrompt, [
          'Conversation history:',
          ...input.history.map((turn) => `${turn.role}: ${turn.text}`),
          `client: ${input.userText}`,
          `consultant: ${reply}`,
        ].join('\n'))
        profile = mergeProfile(profile, extracted.profileUpdates, extracted.correctedFields ?? [])
        dialoguePhase = extracted.dialoguePhase || dialoguePhase
        model = extracted.model || model
        handoffRequested = handoffRequested || extracted.handoffRequested === true
      } catch (error) {
        console.error('fact extraction failed', error)
      }
    }

    if (phoneHint && !profile.phone) profile.phone = phoneHint
    if (profile.phone) profile.phone = normalizePhone(profile.phone) ?? profile.phone
    const pendingHandoff = usesConfirmedNameHandoff(input.channel)
      ? Boolean(
        input.pendingHandoff ??
        (await loadConversationContext(input.access, input.channel, input.chatId).catch(() => null))?.pendingHandoff,
      )
      : false
    const handoff = usesConfirmedNameHandoff(input.channel) && (handoffRequested || pendingHandoff)
    if (handoff && (profile.name?.trim() || usesTelegramLeadFlow(input.channel))) reply = HANDOFF_REPLY
    let repliedEarly = false
    if (input.replyBeforePersist && input.onReply) {
      await input.onReply(reply)
      repliedEarly = true
    }
    let persisted: {leadId: string | null; persisted: boolean}
    try {
      persisted = await persistTurn(input, snapshot, reply, profile, firstResponseMs, handoff)
    } catch (error) {
      if (repliedEarly && input.onPersistFailure) {
        await input.onPersistFailure(error, reply, profile, handoff)
        persisted = {leadId: null, persisted: false}
      } else {
        throw error
      }
    }
    if (persistBeforeReply && input.onReply && !repliedEarly) await input.onReply(reply)
    return {
      reply,
      profile,
      dialoguePhase,
      model,
      leadId: persisted.leadId,
      disabled: false,
      handoffRequested,
      persisted: persisted.persisted,
    }
  } catch (error) {
    await markChannelError(input.access, input.channel).catch(() => undefined)
    throw error
  }
}
