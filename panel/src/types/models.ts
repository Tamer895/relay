export type Role = 'owner' | 'manager'
export type Channel = 'instagram' | 'whatsapp' | 'telegram'
export type LeadStatus = 'new' | 'in_progress' | 'follow_up' | 'converted' | 'rejected' | 'unqualified'
export type LocaleCode = 'ru' | 'kk' | 'en'
export type ThemePreference = 'light' | 'dark' | 'system'
export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'error'
export type SyncStatus = 'not_synced' | 'pending' | 'synced' | 'error'
export type KnowledgeCategory =
  | 'company'
  | 'courses'
  | 'pricing'
  | 'promotions'
  | 'schedule'
  | 'faq'
  | 'contacts'
  | 'rules'
  | 'other'
export type FieldType = 'text' | 'textarea' | 'number' | 'select' | 'boolean'
export type MemberStatus = 'active' | 'disabled'
export type PanelTab = 'leads' | 'assistants' | 'knowledge' | 'settings'
export type NotificationKind = 'new_lead' | 'overdue_follow_up' | 'assistant_state' | 'system'
export type ActivityKind = 'status' | 'assignment' | 'note' | 'follow_up' | 'crm' | 'handoff'
export interface Timestamps {
  createdAt: string
  updatedAt: string
}

export interface UserProfile {
  uid: string
  email: string
  displayName: string
  photoUrl: string | null
  organizationId: string
  role: Role
  locale: LocaleCode
  theme: ThemePreference
  allowedTabs?: PanelTab[]
}

export interface Member {
  uid: string
  email: string
  displayName: string
  role: Role
  status: MemberStatus
  allowedTabs?: PanelTab[]
}

export interface Organization {
  id: string
  name: string
  description: string
  logoUrl: string | null
  email: string
  phone: string
  timezone: string
  schedule: WeeklySchedule
}

export interface DayHours {
  closed: boolean
  from: string
  to: string
}

export type WeeklySchedule = Record<'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun', DayHours>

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

export interface Lead extends Timestamps {
  id: string
  name: string
  phone: string | null
  messengerId: string | null
  telegramUsername?: string | null
  channel: Channel
  preferredLanguage: LocaleCode | null
  status: LeadStatus
  assigneeId: string | null
  nextContactAt: string | null
  conversationId: string | null
  consultationId: string | null
  qualification: Qualification
  crmExternalId: string | null
  crmSyncStatus: SyncStatus
  createdBy: string | null
  needsManager?: boolean
  botPaused?: boolean
  handoffAt?: string | null
}

export interface LeadNote extends Timestamps {
  id: string
  leadId: string
  body: string
  authorId: string
  authorName: string
}

export interface LeadActivity {
  id: string
  leadId: string
  kind: ActivityKind
  from: string | null
  to: string | null
  actorId: string
  actorName: string
  createdAt: string
}

export interface Conversation {
  id: string
  contactId: string
  channel: Channel
  leadId: string | null
  startedAt: string
  lastMessageAt: string
  outsideHours: boolean
}

export type MessageDeliveryStatus = 'pending' | 'sending' | 'sent' | 'failed'

export interface Message {
  id: string
  conversationId: string
  role: 'contact' | 'assistant' | 'system' | 'manager'
  text: string
  createdAt: string
  deliveryStatus?: MessageDeliveryStatus | null
  authorId?: string | null
  authorName?: string | null
}

export interface OutboundMessage {
  id: string
  leadId: string
  conversationId: string
  channel: Extract<Channel, 'telegram' | 'whatsapp'>
  chatId: string
  text: string
  status: MessageDeliveryStatus
  authorId: string
  authorName: string
  error: string | null
  createdAt: string
  updatedAt: string
}

export interface Consultation {
  id: string
  conversationId: string
  contactId: string
  channel: Channel
  startedAt: string
  endedAt: string | null
  leadId: string | null
  outsideHours: boolean
  firstResponseMs: number | null
  messageCount: number
}

export interface AssistantConfig {
  name: string
  role: string
  goal: string
  tone: 'formal' | 'friendly' | 'neutral'
  replyLength: 'short' | 'medium' | 'long'
  languages: LocaleCode[]
  greeting?: string
  extraInstructions: string
  forbiddenTopics: string
  behaviorLimits: string
  handoffRules: string
  missingInfoAction: 'ask' | 'handoff' | 'say_unknown'
  workMode: 'always' | 'schedule'
  schedule: WeeklySchedule
}

export interface Assistant {
  id: Channel
  channel: Channel
  desiredEnabled: boolean
  connectionStatus: ConnectionStatus
  lastActivityAt: string | null
  overrides: Partial<AssistantConfig>
}

export interface AssistantBehaviorConfig {
  name: string
  role: string
  goal: string
  tone: AssistantConfig['tone']
  replyLength: AssistantConfig['replyLength']
  languages: LocaleCode[]
  extraInstructions: string
  forbiddenTopics: string
  behaviorLimits: string
  handoffRules: string
  missingInfoAction: AssistantConfig['missingInfoAction']
  workMode: AssistantConfig['workMode']
}

export interface AssistantPreset extends Timestamps {
  id: string
  name: string
  config: AssistantBehaviorConfig
  createdBy: string
  createdByName: string
}

export interface KnowledgeEntry extends Timestamps {
  id: string
  title: string
  category: KnowledgeCategory
  content: string
  language: LocaleCode
  active: boolean
  validUntil: string | null
  updatedBy: string
  updatedByName: string
}

export interface QualificationField extends Timestamps {
  id: string
  name: string
  description: string
  type: FieldType
  required: boolean
  active: boolean
  builtin: boolean
  options: string[]
}

export interface AppNotification {
  id: string
  kind: NotificationKind
  titleKey: string
  bodyKey: string
  read: boolean
  createdAt: string
  leadId: string | null
}

export interface NotificationPrefs {
  newLeads: boolean
  overdueFollowUp: boolean
  assistantState: boolean
  system: boolean
}

export interface PeriodFilter {
  preset: 'today' | '7d' | '30d' | 'custom'
  from: string
  to: string
}

export interface WorkspaceSnapshot {
  organization: Organization
  members: Member[]
  leads: Lead[]
  consultations: Consultation[]
  assistants: Assistant[]
  assistantDefaults: AssistantConfig
  assistantPresets: AssistantPreset[]
  knowledge: KnowledgeEntry[]
  qualificationFields: QualificationField[]
  notifications: AppNotification[]
  notificationPrefs: NotificationPrefs
}
