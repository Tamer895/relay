import {DEMO_STORE_KEY} from '@/constants'
import {createDemoDataset, DEMO_ACCOUNTS, type DemoDataset} from '@/data/demo/dataset'
import type {Assistant, AssistantConfig, AssistantPreset, KnowledgeEntry, NotificationPrefs, Organization, PanelTab, QualificationField} from '@/types/models'
import {canSendFromPanel, chatIdFromLead} from '@/lib/leadChat'
import {canReadSection, effectiveTabs, PANEL_TABS} from '@/lib/access'
import type {CreateManagerInput, LeadPatch, WorkspaceRepository} from './types'

function readStore(): DemoDataset {
  const raw = localStorage.getItem(DEMO_STORE_KEY)
  if (!raw) {
    const fresh = createDemoDataset()
    localStorage.setItem(DEMO_STORE_KEY, JSON.stringify(fresh))
    return fresh
  }
  try {
    const parsed = JSON.parse(raw) as DemoDataset
    if (!Array.isArray(parsed.assistantPresets)) parsed.assistantPresets = []
    if (!Array.isArray(parsed.accounts)) parsed.accounts = []
    return parsed
  } catch {
    const fresh = createDemoDataset()
    localStorage.setItem(DEMO_STORE_KEY, JSON.stringify(fresh))
    return fresh
  }
}

const DEMO_CHANGE_EVENT = 'relay-demo-change'

function writeStore(data: DemoDataset) {
  localStorage.setItem(DEMO_STORE_KEY, JSON.stringify(data))
  window.dispatchEvent(new Event(DEMO_CHANGE_EVENT))
}

function subscribeDemo(emit: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === DEMO_STORE_KEY) emit()
  }
  window.addEventListener('storage', onStorage)
  window.addEventListener(DEMO_CHANGE_EVENT, emit)
  return () => {
    window.removeEventListener('storage', onStorage)
    window.removeEventListener(DEMO_CHANGE_EVENT, emit)
  }
}

export function createDemoRepository(uid: string): WorkspaceRepository {
  const mutate = (fn: (data: DemoDataset) => void) => {
    const data = readStore()
    fn(data)
    writeStore(data)
  }

  return {
    async load() {
      const data = readStore()
      const member = data.members.find((item) => item.uid === uid)
      if (!member) throw new Error('not-a-member')
      const tabs = effectiveTabs(member.role, member.allowedTabs)
      // #region agent log
      fetch('http://127.0.0.1:7565/ingest/f85241dd-0713-46d4-97ac-34dd64f82fc2',{method:'POST',headers:{'Content-Type':'application/json','X-Debug-Session-Id':'74741f'},body:JSON.stringify({sessionId:'74741f',hypothesisId:'E',location:'demoRepository.ts:load',message:'demo member tabs',data:{actor:uid,members:data.members.map((item)=>({uid:item.uid,role:item.role,allowedTabs:item.allowedTabs??null}))},timestamp:Date.now()})}).catch(()=>{});
      // #endregion
      const leads = canReadSection(tabs, 'leads')
      const assistants = canReadSection(tabs, 'assistants')
      return {
        organization: data.organization,
        members: data.members,
        leads: leads ? data.leads : [],
        consultations: assistants ? data.consultations : [],
        assistants: assistants ? data.assistants : [],
        assistantDefaults: data.assistantDefaults,
        assistantPresets: assistants ? (data.assistantPresets ?? []) : [],
        knowledge: canReadSection(tabs, 'knowledge') ? data.knowledge : [],
        qualificationFields: canReadSection(tabs, 'qualification') ? data.qualificationFields : [],
        notifications: data.notifications,
        notificationPrefs: data.notificationPrefs,
      }
    },
    async getLead(id) {
      const data = readStore()
      const lead = data.leads.find((item) => item.id === id)
      if (!lead) return null
      return {
        lead,
        notes: data.notes.filter((note) => note.leadId === id),
        activities: data.activities.filter((item) => item.leadId === id),
      }
    },
    async getConversation(id) {
      const data = readStore()
      const conversation = data.conversations.find((item) => item.id === id)
      if (!conversation) return null
      return {conversation, messages: data.messages.filter((item) => item.conversationId === id)}
    },
    async getConversationMessages(id) {
      const data = readStore()
      return data.messages.filter((item) => item.conversationId === id)
    },
    watchWorkspace(onChange) {
      const emit = () => {
        const data = readStore()
        const member = data.members.find((item) => item.uid === uid)
        const tabs = member ? effectiveTabs(member.role, member.allowedTabs) : []
        onChange({
          leads: canReadSection(tabs, 'leads') ? data.leads : [],
          consultations: canReadSection(tabs, 'assistants') ? data.consultations : [],
          assistants: canReadSection(tabs, 'assistants') ? data.assistants : [],
        })
      }
      return subscribeDemo(emit)
    },
    watchLead(id, onChange) {
      const emit = () => {
        const data = readStore()
        const lead = data.leads.find((item) => item.id === id)
        onChange(lead ? {
          lead,
          notes: data.notes.filter((note) => note.leadId === id),
          activities: data.activities.filter((item) => item.leadId === id),
        } : null)
      }
      return subscribeDemo(emit)
    },
    watchConversation(id, onChange) {
      const emit = () => {
        const data = readStore()
        const conversation = data.conversations.find((item) => item.id === id)
        onChange(conversation ? {
          conversation,
          messages: data.messages.filter((item) => item.conversationId === id),
        } : null)
      }
      return subscribeDemo(emit)
    },
    async sendLeadMessage(lead, text, actor) {
      const body = text.trim()
      if (!canSendFromPanel(lead) || !lead.conversationId || !chatIdFromLead(lead) || !body) throw new Error('cannot-send')
      mutate((data) => {
        const current = data.leads.find((item) => item.id === lead.id)
        if (!current) throw new Error('not-found')
        const now = new Date().toISOString()
        current.botPaused = lead.channel === 'telegram' ? false : true
        current.updatedAt = now
        data.messages.push({
          id: `out-${Date.now()}`,
          conversationId: lead.conversationId!,
          role: 'manager',
          text: body,
          createdAt: now,
          deliveryStatus: 'sent',
          authorId: actor.uid,
          authorName: actor.displayName,
        })
      })
    },
    async retryLeadMessage(lead, messageId) {
      if (!canSendFromPanel(lead)) throw new Error('cannot-send')
      mutate((data) => {
        const message = data.messages.find((item) => item.id === messageId && item.conversationId === lead.conversationId)
        if (!message || message.role !== 'manager') throw new Error('cannot-retry')
        message.deliveryStatus = 'sent'
      })
    },
    async updateLead(id, patch: LeadPatch, actor) {
      mutate((data) => {
        const lead = data.leads.find((item) => item.id === id)
        if (!lead) throw new Error('not-found')
        const now = new Date().toISOString()
        const push = (kind: 'status' | 'assignment' | 'follow_up', from: string | null, to: string | null) => {
          data.activities.unshift({
            id: `act-${Date.now()}-${kind}`,
            leadId: id,
            kind,
            from,
            to,
            actorId: actor.uid,
            actorName: actor.displayName,
            createdAt: now,
          })
        }
        if (patch.status && patch.status !== lead.status) push('status', lead.status, patch.status)
        if (patch.assigneeId !== undefined && patch.assigneeId !== lead.assigneeId) push('assignment', lead.assigneeId, patch.assigneeId)
        if (patch.nextContactAt !== undefined && patch.nextContactAt !== lead.nextContactAt) push('follow_up', lead.nextContactAt, patch.nextContactAt)
        Object.assign(lead, patch, {updatedAt: now})
      })
    },
    async deleteLeads(ids) {
      const deleted: string[] = []
      const failed: string[] = []
      for (const id of ids) {
        try {
          await this.deleteLead(id)
          deleted.push(id)
        } catch {
          failed.push(id)
        }
      }
      return {deleted, failed}
    },
    async deleteLead(id) {
      mutate((data) => {
        data.leads = data.leads.filter((lead) => lead.id !== id)
        data.notes = data.notes.filter((note) => note.leadId !== id)
        data.activities = data.activities.filter((item) => item.leadId !== id)
        data.notifications = data.notifications.filter((item) => item.id !== `n-${id}` && item.leadId !== id)
      })
    },
    async addNote(leadId, body, actor) {
      mutate((data) => {
        const now = new Date().toISOString()
        data.notes.unshift({
          id: `note-${Date.now()}`,
          leadId,
          body,
          authorId: actor.uid,
          authorName: actor.displayName,
          createdAt: now,
          updatedAt: now,
        })
        data.activities.unshift({
          id: `act-${Date.now()}-note`,
          leadId,
          kind: 'note',
          from: null,
          to: null,
          actorId: actor.uid,
          actorName: actor.displayName,
          createdAt: now,
        })
      })
    },
    async saveAssistant(channel, patch: Partial<Assistant>) {
      mutate((data) => {
        const assistant = data.assistants.find((item) => item.channel === channel)
        if (!assistant) throw new Error('not-found')
        Object.assign(assistant, patch, {connectionStatus: assistant.connectionStatus})
      })
    },
    async saveAssistantDefaults(config: AssistantConfig) {
      mutate((data) => {
        data.assistantDefaults = config
      })
    },
    async saveAssistantPreset(preset: AssistantPreset) {
      mutate((data) => {
        const index = data.assistantPresets.findIndex((item) => item.id === preset.id)
        if (index >= 0) data.assistantPresets[index] = preset
        else data.assistantPresets.unshift(preset)
      })
    },
    async deleteAssistantPreset(id) {
      mutate((data) => {
        data.assistantPresets = data.assistantPresets.filter((item) => item.id !== id)
      })
    },
    async saveKnowledge(entry: KnowledgeEntry) {
      mutate((data) => {
        const index = data.knowledge.findIndex((item) => item.id === entry.id)
        if (index >= 0) data.knowledge[index] = entry
        else data.knowledge.unshift(entry)
      })
    },
    async deleteKnowledge(id) {
      mutate((data) => {
        data.knowledge = data.knowledge.filter((item) => item.id !== id)
      })
    },
    async deleteKnowledgeMany(ids) {
      const deleted: string[] = []
      const failed: string[] = []
      for (const id of ids) {
        try {
          await this.deleteKnowledge(id)
          deleted.push(id)
        } catch {
          failed.push(id)
        }
      }
      return {deleted, failed}
    },
    async saveQualificationField(field: QualificationField) {
      mutate((data) => {
        const index = data.qualificationFields.findIndex((item) => item.id === field.id)
        if (index >= 0) data.qualificationFields[index] = field
        else data.qualificationFields.push(field)
      })
    },
    async deleteQualificationField(id) {
      mutate((data) => {
        data.qualificationFields = data.qualificationFields.filter((item) => item.id !== id)
      })
    },
    async saveOrganization(organization: Organization) {
      mutate((data) => {
        data.organization = organization
      })
    },
    async saveNotificationPrefs(prefs: NotificationPrefs) {
      mutate((data) => {
        data.notificationPrefs = prefs
      })
    },
    async markNotificationRead(id) {
      mutate((data) => {
        const item = data.notifications.find((row) => row.id === id)
        if (item) item.read = true
      })
    },
    async dismissNotification(id) {
      mutate((data) => {
        data.notifications = data.notifications.filter((item) => item.id !== id)
      })
    },
    async clearNotifications() {
      mutate((data) => {
        data.notifications = []
      })
    },
    async updateProfile(patch) {
      const key = `relay-demo-profile-${uid}`
      let current: Record<string, unknown>
      try {
        current = JSON.parse(localStorage.getItem(key) ?? '{}') as Record<string, unknown>
      } catch {
        current = {}
      }
      localStorage.setItem(key, JSON.stringify({...current, ...patch}))
      mutate((data) => {
        const member = data.members.find((item) => item.uid === uid)
        if (member && typeof patch.displayName === 'string') member.displayName = patch.displayName
      })
    },
    async createManager(input: CreateManagerInput) {
      const data = readStore()
      const actor = data.members.find((item) => item.uid === uid)
      if (!actor || actor.role !== 'owner' || actor.status !== 'active') throw new Error('permission-denied')
      const email = input.email.trim().toLowerCase()
      const displayName = input.displayName.trim()
      const tabs = PANEL_TABS.filter((tab) => input.allowedTabs.includes(tab))
      if (!displayName || !email || input.password.length < 6 || tabs.length === 0) throw new Error('invalid-argument')
      if (demoAccounts().some((item) => item.email === email) || data.members.some((item) => item.email.toLowerCase() === email)) {
        throw new Error('email-taken')
      }
      const managerId = `demo-manager-${Date.now()}`
      mutate((store) => {
        store.members.push({uid: managerId, email, displayName, role: 'manager', status: 'active', allowedTabs: tabs})
        store.accounts = [...(store.accounts ?? []), {email, password: input.password, uid: managerId}]
      })
    },
    async saveMemberTabs(memberId: string, allowedTabs: PanelTab[]) {
      const tabs = PANEL_TABS.filter((tab) => allowedTabs.includes(tab))
      // #region agent log
      fetch('http://127.0.0.1:7565/ingest/f85241dd-0713-46d4-97ac-34dd64f82fc2',{method:'POST',headers:{'Content-Type':'application/json','X-Debug-Session-Id':'74741f'},body:JSON.stringify({sessionId:'74741f',hypothesisId:'D',location:'demoRepository.ts:saveMemberTabs',message:'demo saving member tabs',data:{actor:uid,memberId,tabs},timestamp:Date.now()})}).catch(()=>{});
      // #endregion
      if (tabs.length === 0) throw new Error('invalid-argument')
      mutate((store) => {
        const actor = store.members.find((item) => item.uid === uid)
        const target = store.members.find((item) => item.uid === memberId)
        if (!actor || actor.role !== 'owner' || actor.status !== 'active') throw new Error('permission-denied')
        if (!target || target.role !== 'manager') throw new Error('invalid-argument')
        target.allowedTabs = tabs
      })
    },
  }
}

export function demoAccounts() {
  const stored = readStore().accounts ?? []
  return [...DEMO_ACCOUNTS, ...stored]
}

export function demoMember(uid: string) {
  const member = readStore().members.find((item) => item.uid === uid)
  if (!member) return null
  try {
    const saved = JSON.parse(localStorage.getItem(`relay-demo-profile-${uid}`) ?? '{}') as {displayName?: unknown}
    if (typeof saved.displayName === 'string' && saved.displayName.trim()) return {...member, displayName: saved.displayName}
  } catch {
    return member
  }
  return member
}
