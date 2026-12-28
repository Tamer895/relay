import {getDoc, listCollection} from './firestore.js'
import type {AssistantConfig, ConsultantSnapshot, FirebaseAccess, KnowledgeEntry, QualificationField, WeeklySchedule} from './types.js'

const cache = new Map<string, ConsultantSnapshot>()
const CACHE_MS = 5_000

const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const

function asSchedule(value: unknown, fallback: WeeklySchedule): WeeklySchedule {
  if (!value || typeof value !== 'object') return fallback
  return value as WeeklySchedule
}

function defaultSchedule(): WeeklySchedule {
  return {
    mon: {closed: false, from: '09:00', to: '20:00'},
    tue: {closed: false, from: '09:00', to: '20:00'},
    wed: {closed: false, from: '09:00', to: '20:00'},
    thu: {closed: false, from: '09:00', to: '20:00'},
    fri: {closed: false, from: '09:00', to: '20:00'},
    sat: {closed: false, from: '10:00', to: '16:00'},
    sun: {closed: true, from: '10:00', to: '16:00'},
  }
}

function defaultConfig(): AssistantConfig {
  return {
    name: 'Consultant',
    role: 'Consultant',
    goal: 'Answer questions and collect a qualified lead.',
    tone: 'friendly',
    replyLength: 'medium',
    languages: ['ru', 'kk', 'en'],
    extraInstructions: '',
    forbiddenTopics: '',
    behaviorLimits: '',
    handoffRules: '',
    missingInfoAction: 'ask',
    workMode: 'always',
    schedule: defaultSchedule(),
  }
}

function filled(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.trim() ? value.trim() : fallback
}

function applyOverrides(base: AssistantConfig, raw: unknown): AssistantConfig {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base
  const overrides = raw as Partial<AssistantConfig>
  const next: AssistantConfig = {...base}
  if (typeof overrides.name === 'string' && overrides.name.trim()) next.name = overrides.name.trim()
  if (typeof overrides.role === 'string' && overrides.role.trim()) next.role = overrides.role.trim()
  if (typeof overrides.goal === 'string' && overrides.goal.trim()) next.goal = overrides.goal.trim()
  if (typeof overrides.tone === 'string' && overrides.tone.trim()) next.tone = overrides.tone.trim()
  if (typeof overrides.replyLength === 'string' && overrides.replyLength.trim()) next.replyLength = overrides.replyLength.trim()
  if (Array.isArray(overrides.languages) && overrides.languages.length) next.languages = overrides.languages
  if (typeof overrides.extraInstructions === 'string' && overrides.extraInstructions.trim()) next.extraInstructions = overrides.extraInstructions.trim()
  if (typeof overrides.forbiddenTopics === 'string' && overrides.forbiddenTopics.trim()) next.forbiddenTopics = overrides.forbiddenTopics.trim()
  if (typeof overrides.behaviorLimits === 'string' && overrides.behaviorLimits.trim()) next.behaviorLimits = overrides.behaviorLimits.trim()
  if (typeof overrides.handoffRules === 'string' && overrides.handoffRules.trim()) next.handoffRules = overrides.handoffRules.trim()
  if (typeof overrides.missingInfoAction === 'string' && overrides.missingInfoAction.trim()) next.missingInfoAction = overrides.missingInfoAction.trim()
  if (typeof overrides.workMode === 'string' && overrides.workMode.trim()) next.workMode = overrides.workMode.trim()
  if (overrides.schedule && typeof overrides.schedule === 'object') next.schedule = overrides.schedule
  return next
}

function localClock(now: Date, timeZone: string): {weekday: typeof WEEKDAYS[number]; current: string} {
  try {
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat('en-US', {
        timeZone,
        weekday: 'short',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      }).formatToParts(now).map((part) => [part.type, part.value]),
    )
    const weekday = ({Sun: 'sun', Mon: 'mon', Tue: 'tue', Wed: 'wed', Thu: 'thu', Fri: 'fri', Sat: 'sat'} as const)[parts.weekday as 'Sun']
    const hour = String(parts.hour ?? '00').padStart(2, '0')
    const minute = String(parts.minute ?? '00').padStart(2, '0')
    if (weekday) return {weekday, current: `${hour}:${minute}`}
  } catch {
    // Fall back to UTC when the organization timezone is invalid.
  }
  return {
    weekday: WEEKDAYS[now.getUTCDay()],
    current: `${String(now.getUTCHours()).padStart(2, '0')}:${String(now.getUTCMinutes()).padStart(2, '0')}`,
  }
}

function calendarDate(value: string): string | null {
  const dateOnly = value.match(/^(\d{4}-\d{2}-\d{2})$/)
  if (dateOnly) return dateOnly[1]
  const utcMidnight = value.match(/^(\d{4}-\d{2}-\d{2})T00:00:00(?:\.0+)?Z$/)
  return utcMidnight?.[1] ?? null
}

function localDate(now: Date, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now)
  } catch {
    return now.toISOString().slice(0, 10)
  }
}

function isKnowledgeFresh(entry: KnowledgeEntry, now: Date, timeZone: string): boolean {
  if (!entry.active) return false
  if (!entry.validUntil) return true
  const day = calendarDate(entry.validUntil)
  if (day) return day >= localDate(now, timeZone)
  const expiry = Date.parse(entry.validUntil)
  return Number.isFinite(expiry) && expiry >= now.getTime()
}

export function isOutsideHours(snapshot: ConsultantSnapshot, now = new Date()): boolean {
  if (snapshot.config.workMode !== 'schedule') return false
  const clock = localClock(now, snapshot.timezone || 'Asia/Almaty')
  const hours = snapshot.schedule[clock.weekday] ?? snapshot.config.schedule[clock.weekday]
  if (!hours || hours.closed) return true
  return clock.current < hours.from || clock.current >= hours.to
}

export async function loadConsultantSnapshot(
  access: FirebaseAccess,
  channel: string,
  force = false,
  options: {includeKnowledge?: boolean} = {},
): Promise<ConsultantSnapshot> {
  const includeKnowledge = options.includeKnowledge !== false
  const key = `${access.orgId}:${channel}`
  const cached = cache.get(key)
  if (!force && cached && Date.now() - cached.loadedAt < CACHE_MS) return cached

  const orgPath = `organizations/${access.orgId}`
  const [org, defaults, assistant, knowledge, fields] = await Promise.all([
    getDoc(access, orgPath),
    getDoc(access, `${orgPath}/settings/assistantDefaults`),
    getDoc(access, `${orgPath}/assistants/${channel}`),
    includeKnowledge ? listCollection(access, `${orgPath}/knowledgeBase`) : Promise.resolve([]),
    includeKnowledge ? listCollection(access, `${orgPath}/qualificationFields`) : Promise.resolve([]),
  ])

  const fallback = defaultConfig()
  const stored = (defaults ?? {}) as Partial<AssistantConfig>
  const shared: AssistantConfig = {
    ...fallback,
    ...stored,
    name: filled(stored.name, fallback.name),
    role: filled(stored.role, fallback.role),
    goal: filled(stored.goal, fallback.goal),
    tone: filled(stored.tone, fallback.tone),
    replyLength: filled(stored.replyLength, fallback.replyLength),
    languages: Array.isArray(stored.languages) && stored.languages.length ? stored.languages : fallback.languages,
    extraInstructions: typeof stored.extraInstructions === 'string' ? stored.extraInstructions : fallback.extraInstructions,
    forbiddenTopics: typeof stored.forbiddenTopics === 'string' ? stored.forbiddenTopics : fallback.forbiddenTopics,
    behaviorLimits: typeof stored.behaviorLimits === 'string' ? stored.behaviorLimits : fallback.behaviorLimits,
    handoffRules: typeof stored.handoffRules === 'string' ? stored.handoffRules : fallback.handoffRules,
    missingInfoAction: filled(stored.missingInfoAction, fallback.missingInfoAction),
    workMode: filled(stored.workMode, fallback.workMode),
    schedule: asSchedule(org?.schedule, asSchedule(stored.schedule, fallback.schedule)),
  }
  const config = applyOverrides(shared, assistant?.overrides)

  const timezone = filled(org?.timezone, 'Asia/Almaty')
  const snapshot: ConsultantSnapshot = {
    organizationName: filled(org?.name, 'Organization'),
    timezone,
    schedule: asSchedule(org?.schedule, config.schedule),
    config,
    desiredEnabled: assistant?.desiredEnabled !== false,
    knowledge: knowledge
      .map((item) => ({
        id: String(item.id),
        title: String(item.title ?? ''),
        category: String(item.category ?? 'other'),
        content: String(item.content ?? ''),
        language: String(item.language ?? 'ru'),
        active: item.active !== false,
        validUntil: item.validUntil ? String(item.validUntil) : null,
      }))
      .filter((item) => isKnowledgeFresh(item, new Date(), timezone)),
    fields: fields
      .map((item) => ({
        id: String(item.id),
        name: String(item.name ?? item.id),
        description: String(item.description ?? ''),
        type: String(item.type ?? 'text'),
        required: Boolean(item.required),
        active: item.active !== false,
        options: Array.isArray(item.options) ? item.options.map(String) : [],
      }))
      .filter((item) => item.active),
    loadedAt: Date.now(),
  }
  if (includeKnowledge) cache.set(key, snapshot)
  return snapshot
}
