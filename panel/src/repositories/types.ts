import type {
  Assistant,
  AssistantConfig,
  AssistantPreset,
  Conversation,
  KnowledgeEntry,
  Lead,
  LeadActivity,
  LeadNote,
  LeadStatus,
  Message,
  NotificationPrefs,
  Organization,
  QualificationField,
  PanelTab,
  UserProfile,
  WorkspaceSnapshot,
} from '@/types/models'

export interface LeadPatch {
  status?: LeadStatus
  assigneeId?: string | null
  nextContactAt?: string | null
  needsManager?: boolean
  botPaused?: boolean
}

export interface CreateManagerInput {
  displayName: string
  email: string
  password: string
  allowedTabs: PanelTab[]
}

export interface LeadDeleteResult {
  deleted: string[]
  failed: string[]
}

export interface KnowledgeDeleteResult {
  deleted: string[]
  failed: string[]
}

export type Unsubscribe = () => void

export interface WorkspaceLiveUpdate {
  leads: Lead[]
  consultations: WorkspaceSnapshot['consultations']
  assistants: Assistant[]
}

export interface LeadLiveUpdate {
  lead: Lead
  notes: LeadNote[]
  activities: LeadActivity[]
}

export interface ConversationLiveUpdate {
  conversation: Conversation
  messages: Message[]
}

export interface WorkspaceRepository {
  load(): Promise<WorkspaceSnapshot>
  getLead(id: string): Promise<{lead: Lead; notes: LeadNote[]; activities: LeadActivity[]} | null>
  getConversation(id: string): Promise<{conversation: Conversation; messages: Message[]} | null>
  getConversationMessages(id: string): Promise<Message[]>
  watchWorkspace(onChange: (update: WorkspaceLiveUpdate) => void): Unsubscribe
  watchLead(id: string, onChange: (update: LeadLiveUpdate | null) => void): Unsubscribe
  watchConversation(id: string, onChange: (update: ConversationLiveUpdate | null) => void): Unsubscribe
  sendLeadMessage(lead: Lead, text: string, actor: UserProfile): Promise<void>
  retryLeadMessage(lead: Lead, messageId: string, actor: UserProfile): Promise<void>
  updateLead(id: string, patch: LeadPatch, actor: UserProfile): Promise<void>
  deleteLead(id: string): Promise<void>
  deleteLeads(ids: string[]): Promise<LeadDeleteResult>
  addNote(leadId: string, body: string, actor: UserProfile): Promise<void>
  saveAssistant(channel: Assistant['channel'], patch: Partial<Assistant>): Promise<void>
  saveAssistantDefaults(config: AssistantConfig): Promise<void>
  saveAssistantPreset(preset: AssistantPreset): Promise<void>
  deleteAssistantPreset(id: string): Promise<void>
  saveKnowledge(entry: KnowledgeEntry): Promise<void>
  deleteKnowledge(id: string): Promise<void>
  deleteKnowledgeMany(ids: string[]): Promise<KnowledgeDeleteResult>
  saveQualificationField(field: QualificationField): Promise<void>
  deleteQualificationField(id: string): Promise<void>
  saveOrganization(organization: Organization): Promise<void>
  saveNotificationPrefs(prefs: NotificationPrefs): Promise<void>
  markNotificationRead(id: string): Promise<void>
  dismissNotification(id: string): Promise<void>
  clearNotifications(): Promise<void>
  updateProfile(patch: Partial<Pick<UserProfile, 'displayName' | 'photoUrl' | 'locale' | 'theme'>>): Promise<void>
  createManager(input: CreateManagerInput): Promise<void>
  saveMemberTabs(memberId: string, allowedTabs: PanelTab[]): Promise<void>
}
