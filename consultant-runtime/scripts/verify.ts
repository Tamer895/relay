import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {parseServiceAccount} from '../src/auth.js'
import {getDoc} from '../src/firestore.js'
import {persistConsultationTurn} from '../src/leads.js'
import {buildConsultantPrompt, buildExtractionPrompt} from '../src/prompt.js'
import {loadConsultantSnapshot} from '../src/snapshot.js'

const accountPath = process.env.GOOGLE_APPLICATION_CREDENTIALS || resolve('../panel/service-account.json')
const access = {
  projectId: process.env.FIREBASE_PROJECT_ID || 'panel-6e766',
  orgId: process.env.FIREBASE_ORG_ID || 'org-northline',
  account: parseServiceAccount(readFileSync(accountPath, 'utf8')),
}

const snapshot = await loadConsultantSnapshot(access, 'telegram', true)
const prompt = buildConsultantPrompt(snapshot, 'telegram', {}, 'open', 'text')
const extractPrompt = buildExtractionPrompt(snapshot, {})
console.log('ORG', snapshot.organizationName)
console.log('ASSISTANT', snapshot.config.name, snapshot.config.goal)
console.log('ENABLED', snapshot.desiredEnabled)
console.log('TONE', snapshot.config.tone, snapshot.config.replyLength)
console.log('KNOWLEDGE', snapshot.knowledge.length)
console.log('FIELDS', snapshot.fields.map((field) => field.id).join(','))
console.log('PROMPT_HAS_KNOWLEDGE', snapshot.knowledge.every((entry) => prompt.includes(entry.title)))
console.log('PROMPT_HAS_GOAL', prompt.includes(snapshot.config.goal))
console.log('PROMPT_HAS_GREETING_SETTING', /Greeting to use/i.test(prompt))
console.log('PROMPT_TEXT_ONLY', prompt.includes('client-facing message only'))
console.log('PROMPT_ASKS_NAME', prompt.includes('Ask how to address them first'))
console.log('EXTRACT_HAS_SUMMARY', extractPrompt.includes('summary'))
console.log('EXTRACT_HAS_HANDOFF', extractPrompt.includes('handoffRequested'))

const chatId = `verify-${Date.now()}`
const first = await persistConsultationTurn(access, {
  channel: 'telegram',
  chatId,
  userText: 'Hello',
  replyText: 'Hi, how can I help?',
  profile: {},
  firstResponseMs: 800,
  messageId: '1',
  snapshot,
})
console.log('LEAD_BEFORE_CONTACT', first.leadId)

const named = await persistConsultationTurn(access, {
  channel: 'telegram',
  chatId,
  userText: 'My name is Verify Client',
  replyText: 'Nice to meet you, Verify Client.',
  profile: {name: 'Verify Client'},
  telegramUsername: 'verify_client',
  firstResponseMs: 900,
  messageId: '2',
  snapshot,
})
const namedLead = named.leadId ? await getDoc(access, `organizations/org-northline/leads/${named.leadId}`) : null
console.log('LEAD_AFTER_NAME', named.leadId)
console.log('LEAD_PHONE_BEFORE', namedLead?.phone ?? null)
console.log('LEAD_USERNAME', namedLead?.telegramUsername ?? null)

const second = await persistConsultationTurn(access, {
  channel: 'telegram',
  chatId,
  userText: 'My phone is +77001112233',
  replyText: 'Thanks, I saved your contact.',
  profile: {name: 'Verify Client', phone: '+77001112233'},
  telegramUsername: 'verify_client',
  firstResponseMs: 1200,
  messageId: '3',
  snapshot,
})
const phoneLead = second.leadId ? await getDoc(access, `organizations/org-northline/leads/${second.leadId}`) : null
console.log('LEAD_CREATED', second.leadId)
console.log('LEAD_PHONE_AFTER', phoneLead?.phone ?? null)
console.log('SAME_LEAD_AFTER_PHONE', named.leadId === second.leadId)

const third = await persistConsultationTurn(access, {
  channel: 'telegram',
  chatId,
  userText: 'I want IELTS, my goal is band 7, budget 60000',
  replyText: 'I updated your request.',
  profile: {
    name: 'Verify Client',
    phone: '+77001112233',
    service: 'IELTS',
    goal: 'band 7',
    budget: '60000',
    objections: 'price',
    summary: 'Verify Client wants IELTS band 7.',
    nextAction: 'Offer a trial lesson.',
  },
  messageId: '4',
  snapshot,
})
console.log('LEAD_UPDATED', third.leadId, second.leadId === third.leadId)

const blank = await persistConsultationTurn(access, {
  channel: 'telegram',
  chatId,
  userText: 'ok',
  replyText: 'Noted.',
  profile: {name: 'Verify Client', phone: '+77001112233'},
  messageId: '5',
  snapshot,
})
const stored = blank.leadId ? await getDoc(access, `organizations/org-northline/leads/${blank.leadId}`) : null
const qualification = stored?.qualification as Record<string, unknown> | undefined
console.log('QUAL_COURSE', qualification?.course)
console.log('QUAL_GOAL', qualification?.goal)
console.log('QUAL_BUDGET', qualification?.budget)
console.log('QUAL_OBJECTIONS', qualification?.objections)
console.log('QUAL_SUMMARY', qualification?.summary)
console.log('QUAL_NEXT', qualification?.nextAction)
console.log('QUAL_FIELDS', JSON.stringify(qualification?.fields ?? {}))
console.log('BLANK_KEPT_COURSE', qualification?.course === 'IELTS')
console.log('SAME_LEAD', second.leadId === blank.leadId)

const handoff = await persistConsultationTurn(access, {
  channel: 'telegram',
  chatId,
  userText: 'Позовите менеджера',
  replyText: 'Передаю ваш запрос менеджеру. Он продолжит диалог в этом чате.',
  profile: {name: 'Verify Client', phone: '+77001112233'},
  messageId: '6',
  snapshot,
  handoffRequested: true,
})
const handoffLead = handoff.leadId ? await getDoc(access, `organizations/org-northline/leads/${handoff.leadId}`) : null
console.log('HANDOFF_STATUS', handoffLead?.status ?? null)
console.log('HANDOFF_NEEDS_MANAGER', handoffLead?.needsManager ?? null)
console.log('HANDOFF_BOT_PAUSED', handoffLead?.botPaused ?? null)

const pendingChatId = `verify-pending-${Date.now()}`
const pending = await persistConsultationTurn(access, {
  channel: 'telegram',
  chatId: pendingChatId,
  userText: 'Позовите менеджера',
  replyText: 'Как к вам обращаться?',
  profile: {},
  telegramUsername: 'pending_client',
  messageId: '1',
  snapshot,
  handoffRequested: true,
})
const pendingConversation = await getDoc(access, `organizations/org-northline/conversations/conv-telegram-${pendingChatId}`)
console.log('PENDING_LEAD_BEFORE_NAME', pending.leadId)
console.log('PENDING_HANDOFF_STORED', pendingConversation?.pendingHandoff ?? null)

const pendingNamed = await persistConsultationTurn(access, {
  channel: 'telegram',
  chatId: pendingChatId,
  userText: 'Меня зовут Алина',
  replyText: 'Передаю ваш запрос менеджеру. Он продолжит диалог в этом чате.',
  profile: {name: 'Алина'},
  telegramUsername: 'pending_client',
  messageId: '2',
  snapshot,
})
const pendingLead = pendingNamed.leadId ? await getDoc(access, `organizations/org-northline/leads/${pendingNamed.leadId}`) : null
console.log('PENDING_LEAD_AFTER_NAME', pendingNamed.leadId)
console.log('PENDING_LEAD_PHONE', pendingLead?.phone ?? null)
console.log('PENDING_LEAD_STATUS', pendingLead?.status ?? null)
console.log('PENDING_NEEDS_MANAGER', pendingLead?.needsManager ?? null)
console.log('PENDING_BOT_PAUSED', pendingLead?.botPaused ?? null)
