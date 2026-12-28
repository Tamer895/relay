export type Channel = 'instagram' | 'whatsapp' | 'telegram'
export type LocaleCode = 'ru' | 'kk' | 'en'

export function usesConfirmedNameHandoff(channel: Channel): boolean {
  return channel === 'telegram' || channel === 'whatsapp'
}

export function usesTelegramLeadFlow(channel: string): boolean {
  return channel === 'telegram' || channel === 'whatsapp'
}
export type ClientProfile = Record<string, string>

export interface ServiceAccount {
  client_email: string
  private_key: string
  project_id: string
}

export interface FirebaseAccess {
  projectId: string
  orgId: string
  account: ServiceAccount
}

export interface DayHours {
  closed: boolean
  from: string
  to: string
}

export type WeeklySchedule = Record<'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun', DayHours>

export interface AssistantConfig {
  name: string
  role: string
  goal: string
  tone: string
  replyLength: string
  languages: string[]
  greeting?: string
  extraInstructions: string
  forbiddenTopics: string
  behaviorLimits: string
  handoffRules: string
  missingInfoAction: string
  workMode: string
  schedule: WeeklySchedule
}

export interface KnowledgeEntry {
  id: string
  title: string
  category: string
  content: string
  language: string
  active: boolean
  validUntil: string | null
}

export interface QualificationField {
  id: string
  name: string
  description: string
  type: string
  required: boolean
  active: boolean
  options: string[]
}

export interface Qualification {
  course: string | null
  goal: string | null
  situation: string | null
  needs: string | null
  preferences: string | null
  budget: string | null
  timeline: string | null
  objections: string | null
  summary: string | null
  nextAction: string | null
  fields?: Record<string, string | null>
}

export interface LeadRecord {
  id: string
  name: string
  phone: string | null
  messengerId: string | null
  channel: Channel
  preferredLanguage: LocaleCode | null
  status: string
  assigneeId: string | null
  nextContactAt: string | null
  conversationId: string | null
  consultationId: string | null
  qualification: Qualification
  crmExternalId: string | null
  crmSyncStatus: string
  createdBy: string | null
  createdAt: string
  updatedAt: string
}

export interface ConsultantSnapshot {
  organizationName: string
  timezone: string
  schedule: WeeklySchedule
  config: AssistantConfig
  desiredEnabled: boolean
  knowledge: KnowledgeEntry[]
  fields: QualificationField[]
  loadedAt: number
}

export interface PersistTurnInput {
  channel: Channel
  chatId: string
  userText: string
  replyText: string
  profile: ClientProfile
  knownPhone?: string | null
  telegramUsername?: string | null
  firstResponseMs?: number | null
  snapshot?: ConsultantSnapshot
  messageId?: string | null
  connectionStatus?: 'connected' | 'error'
  handoffRequested?: boolean
  inboundOnly?: boolean
  deferredPersist?: boolean
}
