import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  type DocumentData,
  type Timestamp,
} from 'firebase/firestore'
import {DATA_LIMITS, NOTIFICATIONS_ENABLED} from '@/constants'
import {getFirebase} from '@/services/firebase/client'
import {canReadSection, effectiveTabs, normalizeAllowedTabs, PANEL_TABS} from '@/lib/access'
import {createManagerAccount} from '@/services/firebase/createManager'
import type {
  AppNotification,
  Assistant,
  AssistantBehaviorConfig,
  AssistantConfig,
  AssistantPreset,
  Consultation,
  Conversation,
  KnowledgeEntry,
  Lead,
  LeadActivity,
  LeadNote,
  Member,
  Message,
  MessageDeliveryStatus,
  NotificationPrefs,
  Organization,
  PanelTab,
  QualificationField,
  UserProfile,
} from '@/types/models'
import type {CreateManagerInput, LeadPatch, WorkspaceRepository} from './types'
import {fallbackAssistantConfig, weekdaySchedule} from '@/data/demo/schedule'
import {parseBehaviorConfig, pickBehaviorConfig} from '@/lib/assistantPreset'
import {canSendFromPanel, chatIdFromLead} from '@/lib/leadChat'
import {dispatchTelegramOutbound} from '@/services/telegramOutbound'

function asDeliveryStatus(value: unknown): MessageDeliveryStatus | null {
  return value === 'pending' || value === 'sending' || value === 'sent' || value === 'failed' ? value : null
}

function outboundId() {
  return `out-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

function iso(value: unknown): string {
  if (!value) return new Date(0).toISOString()
  if (typeof value === 'string') return value
  if (typeof value === 'object' && value !== null && 'toDate' in value) return (value as Timestamp).toDate().toISOString()
  return new Date(0).toISOString()
}

function mapConsultation(id: string, data: DocumentData): Consultation {
  return {
    id,
    conversationId: data.conversationId,
    contactId: data.contactId,
    channel: data.channel,
    startedAt: iso(data.startedAt),
    endedAt: data.endedAt ? iso(data.endedAt) : null,
    leadId: data.leadId ?? null,
    outsideHours: Boolean(data.outsideHours),
    firstResponseMs: typeof data.firstResponseMs === 'number' ? data.firstResponseMs : null,
    messageCount: Number(data.messageCount ?? 0),
  }
}

function mapAssistant(id: string, data: DocumentData): Assistant {
  return {
    id,
    channel: data.channel ?? id,
    desiredEnabled: data.desiredEnabled !== false,
    connectionStatus: data.connectionStatus ?? 'disconnected',
    lastActivityAt: data.lastActivityAt ? iso(data.lastActivityAt) : null,
    overrides: data.overrides ?? {},
  } as Assistant
}

function mapNote(id: string, leadId: string, data: DocumentData): LeadNote {
  return {...data, id, leadId, createdAt: iso(data.createdAt), updatedAt: iso(data.updatedAt)} as LeadNote
}

function mapActivity(id: string, leadId: string, data: DocumentData): LeadActivity {
  return {...data, id, leadId, createdAt: iso(data.createdAt)} as LeadActivity
}

function mapConversation(id: string, data: DocumentData): Conversation {
  return {
    id,
    contactId: data.contactId,
    channel: data.channel,
    leadId: data.leadId ?? null,
    startedAt: iso(data.startedAt),
    lastMessageAt: iso(data.lastMessageAt),
    outsideHours: Boolean(data.outsideHours),
  }
}

function mapMessage(id: string, conversationId: string, data: DocumentData): Message {
  return {
    id,
    conversationId,
    role: data.role,
    text: data.text,
    createdAt: iso(data.createdAt),
    deliveryStatus: asDeliveryStatus(data.deliveryStatus),
    authorId: data.authorId ?? null,
    authorName: data.authorName ?? null,
  } as Message
}

function mapMember(id: string, data: DocumentData): Member {
  return {
    uid: id,
    email: String(data.email ?? ''),
    displayName: String(data.displayName ?? ''),
    role: data.role === 'owner' ? 'owner' : 'manager',
    status: data.status === 'disabled' ? 'disabled' : 'active',
    allowedTabs: normalizeAllowedTabs(data.allowedTabs),
  }
}

function mapLead(id: string, data: DocumentData): Lead {
  return {
    id,
    name: String(data.name ?? ''),
    phone: data.phone ?? null,
    messengerId: data.messengerId ?? null,
    telegramUsername: data.telegramUsername ?? null,
    channel: data.channel,
    preferredLanguage: data.preferredLanguage ?? null,
    status: data.status,
    assigneeId: data.assigneeId ?? null,
    nextContactAt: data.nextContactAt ? iso(data.nextContactAt) : null,
    conversationId: data.conversationId ?? null,
    consultationId: data.consultationId ?? null,
    qualification: data.qualification ?? {
      course: null, goal: null, situation: null, needs: null, preferences: null, budget: null, timeline: null, objections: null, summary: null, nextAction: null,
    },
    crmExternalId: data.crmExternalId ?? null,
    crmSyncStatus: data.crmSyncStatus ?? 'not_synced',
    createdBy: data.createdBy ?? null,
    createdAt: iso(data.createdAt),
    updatedAt: iso(data.updatedAt),
    needsManager: data.needsManager === true,
    botPaused: data.botPaused === true,
    handoffAt: data.handoffAt ? iso(data.handoffAt) : null,
  }
}

export function createFirestoreRepository(orgId: string, uid: string): WorkspaceRepository {
  const {db} = getFirebase()
  const org = (...parts: string[]) => ['organizations', orgId, ...parts] as const

  return {
    async load() {
      const selfSnap = await getDoc(doc(db, ...org('members', uid)))
      if (!selfSnap.exists()) throw new Error('not-a-member')
      const self = mapMember(selfSnap.id, selfSnap.data())
      const tabs = effectiveTabs(self.role, self.allowedTabs)
      const canLeads = canReadSection(tabs, 'leads')
      const canAssistants = canReadSection(tabs, 'assistants')
      const canKnowledge = canReadSection(tabs, 'knowledge')
      const canQualification = canReadSection(tabs, 'qualification')

      const [orgSnap, membersSnap, leadsSnap, consultSnap, assistantsSnap, defaultsSnap, presetsSnap, knowledgeSnap, fieldsSnap, notesSnap, prefsSnap] =
        await Promise.all([
          getDoc(doc(db, 'organizations', orgId)),
          getDocs(collection(db, ...org('members'))),
          canLeads ? getDocs(query(collection(db, ...org('leads')), orderBy('createdAt', 'desc'), limit(DATA_LIMITS.leads))) : Promise.resolve(null),
          canAssistants ? getDocs(query(collection(db, ...org('consultations')), orderBy('startedAt', 'desc'), limit(DATA_LIMITS.consultations))) : Promise.resolve(null),
          canAssistants ? getDocs(collection(db, ...org('assistants'))) : Promise.resolve(null),
          canAssistants ? getDoc(doc(db, ...org('settings', 'assistantDefaults'))) : Promise.resolve(null),
          canAssistants ? getDocs(collection(db, ...org('assistantPresets'))) : Promise.resolve(null),
          canKnowledge ? getDocs(collection(db, ...org('knowledgeBase'))) : Promise.resolve(null),
          canQualification ? getDocs(collection(db, ...org('qualificationFields'))) : Promise.resolve(null),
          NOTIFICATIONS_ENABLED
            ? getDocs(query(collection(db, ...org('notifications')), orderBy('createdAt', 'desc'), limit(DATA_LIMITS.notifications)))
            : Promise.resolve(null),
          NOTIFICATIONS_ENABLED
            ? getDoc(doc(db, ...org('settings', 'notifications')))
            : Promise.resolve(null),
        ])

      if (!orgSnap.exists()) throw new Error('org-missing')
      const orgData = orgSnap.data()
      const organization: Organization = {
        id: orgId,
        name: String(orgData.name ?? ''),
        description: String(orgData.description ?? ''),
        logoUrl: orgData.logoUrl ?? null,
        email: String(orgData.email ?? ''),
        phone: String(orgData.phone ?? ''),
        timezone: String(orgData.timezone ?? 'Asia/Almaty'),
        schedule: orgData.schedule ?? weekdaySchedule(),
      }

      const members = membersSnap.docs.map((item) => mapMember(item.id, item.data()))
      // #region agent log
      fetch('http://127.0.0.1:7565/ingest/f85241dd-0713-46d4-97ac-34dd64f82fc2',{method:'POST',headers:{'Content-Type':'application/json','X-Debug-Session-Id':'74741f'},body:JSON.stringify({sessionId:'74741f',hypothesisId:'E',location:'firestoreRepository.ts:load',message:'loaded member tabs',data:{members:members.map((item)=>({uid:item.uid,role:item.role,allowedTabs:item.allowedTabs??null,hasDisplayName:Boolean(item.displayName),status:item.status}))},timestamp:Date.now()})}).catch(()=>{});
      // #endregion
      return {
        organization,
        members,
        leads: leadsSnap?.docs.map((item) => mapLead(item.id, item.data())) ?? [],
        consultations: consultSnap?.docs.map((item) => mapConsultation(item.id, item.data())) ?? [],
        assistants: assistantsSnap?.docs.map((item) => mapAssistant(item.id, item.data())) ?? [],
        assistantDefaults: {
          ...fallbackAssistantConfig(),
          ...((defaultsSnap?.data() as Partial<AssistantConfig> | undefined) ?? {}),
        },
        assistantPresets: (presetsSnap?.docs ?? []).map((item) => {
          const data = item.data()
          const config = parseBehaviorConfig(data.config) ?? pickBehaviorConfig(fallbackAssistantConfig())
          return {
            id: item.id,
            name: String(data.name ?? ''),
            config,
            createdBy: String(data.createdBy ?? ''),
            createdByName: String(data.createdByName ?? ''),
            createdAt: iso(data.createdAt),
            updatedAt: iso(data.updatedAt),
          } satisfies AssistantPreset
        }).sort((left, right) => right.updatedAt.localeCompare(left.updatedAt)),
        knowledge: (knowledgeSnap?.docs ?? []).map((item) => {
          const data = item.data()
          return {...data, id: item.id, createdAt: iso(data.createdAt), updatedAt: iso(data.updatedAt), validUntil: data.validUntil ? iso(data.validUntil) : null} as KnowledgeEntry
        }),
        qualificationFields: (fieldsSnap?.docs ?? []).map((item) => {
          const data = item.data()
          return {...data, id: item.id, createdAt: iso(data.createdAt), updatedAt: iso(data.updatedAt)} as QualificationField
        }),
        notifications: notesSnap?.docs.map((item) => {
          const data = item.data()
          return {...data, id: item.id, createdAt: iso(data.createdAt)} as AppNotification
        }) ?? [],
        notificationPrefs: (prefsSnap?.data() as NotificationPrefs | undefined) ?? {newLeads: true, overdueFollowUp: true, assistantState: true, system: true},
      }
    },
    async getLead(id) {
      const [snap, notes, activities] = await Promise.all([
        getDoc(doc(db, ...org('leads', id))),
        getDocs(query(collection(db, ...org('leads', id, 'notes')), orderBy('createdAt', 'desc'), limit(100))),
        getDocs(query(collection(db, ...org('leads', id, 'activities')), orderBy('createdAt', 'desc'), limit(100))),
      ])
      if (!snap.exists()) return null
      return {
        lead: mapLead(snap.id, snap.data()),
        notes: notes.docs.map((item) => mapNote(item.id, id, item.data())),
        activities: activities.docs.map((item) => mapActivity(item.id, id, item.data())),
      }
    },
    async getConversation(id) {
      const [snap, messages] = await Promise.all([
        getDoc(doc(db, ...org('conversations', id))),
        getDocs(query(collection(db, ...org('conversations', id, 'messages')), orderBy('createdAt', 'desc'), limit(DATA_LIMITS.messages))),
      ])
      if (!snap.exists()) return null
      const data = snap.data()
      return {
        conversation: mapConversation(id, data),
        messages: messages.docs.map((item) => mapMessage(item.id, id, item.data())).reverse(),
      }
    },
    async getConversationMessages(id) {
      const messages = await getDocs(query(collection(db, ...org('conversations', id, 'messages')), orderBy('createdAt', 'desc'), limit(DATA_LIMITS.messages)))
      return messages.docs.map((item) => mapMessage(item.id, id, item.data())).reverse()
    },
    watchWorkspace(onChange) {
      let leads: Lead[] | null = null
      let consultations: Consultation[] | null = null
      let assistants: Assistant[] | null = null
      let active = true
      const unsubscribers: Array<() => void> = []
      const emit = () => {
        if (!leads || !consultations || !assistants) return
        onChange({leads, consultations, assistants})
      }
      void getDoc(doc(db, ...org('members', uid))).then((selfSnap) => {
        if (!active) return
        const self = selfSnap.exists() ? mapMember(selfSnap.id, selfSnap.data()) : null
        const tabs = self ? effectiveTabs(self.role, self.allowedTabs) : []
        if (!canReadSection(tabs, 'leads')) leads = []
        if (!canReadSection(tabs, 'assistants')) {
          consultations = []
          assistants = []
        }
        emit()
        if (leads === null) {
          unsubscribers.push(onSnapshot(
            query(collection(db, ...org('leads')), orderBy('createdAt', 'desc'), limit(DATA_LIMITS.leads)),
            (snap) => {
              leads = snap.docs.map((item) => mapLead(item.id, item.data()))
              emit()
            },
            () => {
              leads = []
              emit()
            },
          ))
        }
        if (consultations === null) {
          unsubscribers.push(onSnapshot(
            query(collection(db, ...org('consultations')), orderBy('startedAt', 'desc'), limit(DATA_LIMITS.consultations)),
            (snap) => {
              consultations = snap.docs.map((item) => mapConsultation(item.id, item.data()))
              emit()
            },
            () => {
              consultations = []
              emit()
            },
          ))
        }
        if (assistants === null) {
          unsubscribers.push(onSnapshot(collection(db, ...org('assistants')), (snap) => {
            assistants = snap.docs.map((item) => mapAssistant(item.id, item.data()))
            emit()
          }, () => {
            assistants = []
            emit()
          }))
        }
      }).catch(() => {
        if (!active) return
        leads = []
        consultations = []
        assistants = []
        emit()
      })
      return () => {
        active = false
        unsubscribers.forEach((unsubscribe) => unsubscribe())
      }
    },
    watchLead(id, onChange) {
      let lead: Lead | null | undefined
      let notes: LeadNote[] | null = null
      let activities: LeadActivity[] | null = null
      const emit = () => {
        if (lead === undefined || !notes || !activities) return
        onChange(lead ? {lead, notes, activities} : null)
      }
      const unsubLead = onSnapshot(doc(db, ...org('leads', id)), (snap) => {
        lead = snap.exists() ? mapLead(snap.id, snap.data()) : null
        emit()
      })
      const unsubNotes = onSnapshot(
        query(collection(db, ...org('leads', id, 'notes')), orderBy('createdAt', 'desc'), limit(100)),
        (snap) => {
          notes = snap.docs.map((item) => mapNote(item.id, id, item.data()))
          emit()
        },
      )
      const unsubActivities = onSnapshot(
        query(collection(db, ...org('leads', id, 'activities')), orderBy('createdAt', 'desc'), limit(100)),
        (snap) => {
          activities = snap.docs.map((item) => mapActivity(item.id, id, item.data()))
          emit()
        },
      )
      return () => {
        unsubLead()
        unsubNotes()
        unsubActivities()
      }
    },
    watchConversation(id, onChange) {
      let conversation: Conversation | null | undefined
      let messages: Message[] | null = null
      const emit = () => {
        if (conversation === undefined || !messages) return
        onChange(conversation ? {conversation, messages} : null)
      }
      const unsubConversation = onSnapshot(doc(db, ...org('conversations', id)), (snap) => {
        conversation = snap.exists() ? mapConversation(id, snap.data()) : null
        emit()
      })
      const unsubMessages = onSnapshot(
        query(collection(db, ...org('conversations', id, 'messages')), orderBy('createdAt', 'desc'), limit(DATA_LIMITS.messages)),
        (snap) => {
          messages = snap.docs.map((item) => mapMessage(item.id, id, item.data())).reverse()
          emit()
        },
      )
      return () => {
        unsubConversation()
        unsubMessages()
      }
    },
    async sendLeadMessage(lead, text, actor) {
      const body = text.trim()
      const chatId = chatIdFromLead(lead)
      if (!canSendFromPanel(lead) || !lead.conversationId || !chatId || !body) throw new Error('cannot-send')
      if (lead.channel !== 'telegram' && lead.channel !== 'whatsapp') throw new Error('cannot-send')
      const id = outboundId()
      const batch = writeBatch(db)
      batch.update(doc(db, ...org('leads', lead.id)), lead.channel === 'telegram'
        ? {botPaused: false, updatedAt: serverTimestamp()}
        : {botPaused: true, updatedAt: serverTimestamp()})
      batch.set(doc(db, ...org('conversations', lead.conversationId, 'messages', id)), {
        id,
        conversationId: lead.conversationId,
        role: 'manager',
        text: body,
        createdAt: serverTimestamp(),
        deliveryStatus: 'pending',
        authorId: actor.uid,
        authorName: actor.displayName,
      })
      batch.set(doc(db, ...org('outboundMessages', id)), {
        id,
        leadId: lead.id,
        conversationId: lead.conversationId,
        channel: lead.channel,
        chatId,
        text: body,
        status: 'pending',
        authorId: actor.uid,
        authorName: actor.displayName,
        error: null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
      await batch.commit()
      if (lead.channel === 'telegram') {
        try {
          await dispatchTelegramOutbound()
        } catch (error) {
          console.error('telegram outbound dispatch failed', error)
        }
      }
    },
    async retryLeadMessage(lead, messageId, actor) {
      if (!canSendFromPanel(lead) || !lead.conversationId) throw new Error('cannot-send')
      const outboundRef = doc(db, ...org('outboundMessages', messageId))
      const outbound = await getDoc(outboundRef)
      if (!outbound.exists() || outbound.data().status !== 'failed' || outbound.data().authorId !== actor.uid) {
        throw new Error('cannot-retry')
      }
      const batch = writeBatch(db)
      batch.update(outboundRef, {status: 'pending', error: null, updatedAt: serverTimestamp()})
      batch.update(doc(db, ...org('conversations', lead.conversationId, 'messages', messageId)), {deliveryStatus: 'pending'})
      await batch.commit()
      if (lead.channel === 'telegram') {
        try {
          await dispatchTelegramOutbound()
        } catch (error) {
          console.error('telegram outbound dispatch failed', error)
        }
      }
    },
    async updateLead(id, patch: LeadPatch, actor: UserProfile) {
      const ref = doc(db, ...org('leads', id))
      const current = await getDoc(ref)
      if (!current.exists()) throw new Error('not-found')
      const previous = current.data()
      const batch = writeBatch(db)
      batch.update(ref, {...patch, updatedAt: serverTimestamp()})
      const activities = collection(db, ...org('leads', id, 'activities'))
      const base = {actorId: actor.uid, actorName: actor.displayName, createdAt: serverTimestamp()}
      if (patch.status && patch.status !== previous.status) batch.set(doc(activities), {...base, kind: 'status', from: previous.status, to: patch.status})
      if (patch.assigneeId !== undefined && patch.assigneeId !== previous.assigneeId) batch.set(doc(activities), {...base, kind: 'assignment', from: previous.assigneeId ?? null, to: patch.assigneeId})
      if (patch.nextContactAt !== undefined && patch.nextContactAt !== (previous.nextContactAt ? iso(previous.nextContactAt) : null)) {
        batch.set(doc(activities), {...base, kind: 'follow_up', from: previous.nextContactAt ? iso(previous.nextContactAt) : null, to: patch.nextContactAt})
      }
      await batch.commit()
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
      const [notes, activities] = await Promise.all([
        getDocs(collection(db, ...org('leads', id, 'notes'))),
        getDocs(collection(db, ...org('leads', id, 'activities'))),
      ])
      const refs = [...notes.docs, ...activities.docs].map((item) => item.ref)
      refs.push(doc(db, ...org('leads', id)))
      refs.push(doc(db, ...org('notifications', `n-${id}`)))
      for (let index = 0; index < refs.length; index += 400) {
        const batch = writeBatch(db)
        for (const ref of refs.slice(index, index + 400)) batch.delete(ref)
        await batch.commit()
      }
    },
    async addNote(leadId, body, actor) {
      const batch = writeBatch(db)
      batch.set(doc(collection(db, ...org('leads', leadId, 'notes'))), {
        body,
        authorId: actor.uid,
        authorName: actor.displayName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
      batch.set(doc(collection(db, ...org('leads', leadId, 'activities'))), {
        kind: 'note',
        from: null,
        to: null,
        actorId: actor.uid,
        actorName: actor.displayName,
        createdAt: serverTimestamp(),
      })
      await batch.commit()
    },
    async saveAssistant(channel, patch) {
      const rest = {...patch}
      delete rest.connectionStatus
      await setDoc(doc(db, ...org('assistants', channel)), {...rest, updatedAt: serverTimestamp()}, {merge: true})
    },
    async saveAssistantDefaults(config) {
      const {greeting: _greeting, ...rest} = config
      await setDoc(doc(db, ...org('settings', 'assistantDefaults')), {...rest, updatedAt: serverTimestamp()}, {merge: true})
    },
    async saveAssistantPreset(preset) {
      await setDoc(doc(db, ...org('assistantPresets', preset.id)), {
        id: preset.id,
        name: preset.name,
        config: pickBehaviorConfig(preset.config) as AssistantBehaviorConfig,
        createdBy: preset.createdBy,
        createdByName: preset.createdByName,
        createdAt: preset.createdAt ? new Date(preset.createdAt) : serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    },
    async deleteAssistantPreset(id) {
      await deleteDoc(doc(db, ...org('assistantPresets', id)))
    },
    async saveKnowledge(entry) {
      await setDoc(doc(db, ...org('knowledgeBase', entry.id)), {
        ...entry,
        createdAt: entry.createdAt ? new Date(entry.createdAt) : serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    },
    async deleteKnowledge(id) {
      await deleteDoc(doc(db, ...org('knowledgeBase', id)))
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
    async saveQualificationField(field) {
      await setDoc(doc(db, ...org('qualificationFields', field.id)), {...field, updatedAt: serverTimestamp(), createdAt: field.createdAt ? new Date(field.createdAt) : serverTimestamp()})
    },
    async deleteQualificationField(id) {
      await deleteDoc(doc(db, ...org('qualificationFields', id)))
    },
    async saveOrganization(organization) {
      const rest = {...organization}
      delete (rest as {id?: string}).id
      await setDoc(doc(db, 'organizations', orgId), {...rest, updatedAt: serverTimestamp()}, {merge: true})
    },
    async saveNotificationPrefs(prefs) {
      await setDoc(doc(db, ...org('settings', 'notifications')), {...prefs, updatedAt: serverTimestamp()})
    },
    async markNotificationRead(id) {
      await updateDoc(doc(db, ...org('notifications', id)), {read: true})
    },
    async dismissNotification(id) {
      await deleteDoc(doc(db, ...org('notifications', id)))
    },
    async clearNotifications() {
      for (;;) {
        const snap = await getDocs(query(collection(db, ...org('notifications')), limit(400)))
        if (snap.empty) return
        const batch = writeBatch(db)
        for (const item of snap.docs) batch.delete(item.ref)
        await batch.commit()
      }
    },
    async updateProfile(patch) {
      await updateDoc(doc(db, 'users', uid), patch)
    },
    async createManager(input: CreateManagerInput) {
      await createManagerAccount({...input, organizationId: orgId})
    },
    async saveMemberTabs(memberId: string, allowedTabs: PanelTab[]) {
      const tabs = PANEL_TABS.filter((tab) => allowedTabs.includes(tab))
      // #region agent log
      fetch('http://127.0.0.1:7565/ingest/f85241dd-0713-46d4-97ac-34dd64f82fc2',{method:'POST',headers:{'Content-Type':'application/json','X-Debug-Session-Id':'74741f'},body:JSON.stringify({sessionId:'74741f',hypothesisId:'A',location:'firestoreRepository.ts:saveMemberTabs',message:'saving member tabs',data:{memberId,tabs,actorUid:uid,orgId},timestamp:Date.now()})}).catch(()=>{});
      // #endregion
      if (tabs.length === 0) throw new Error('invalid-argument')
      try {
        await updateDoc(doc(db, ...org('members', memberId)), {allowedTabs: tabs})
        // #region agent log
        fetch('http://127.0.0.1:7565/ingest/f85241dd-0713-46d4-97ac-34dd64f82fc2',{method:'POST',headers:{'Content-Type':'application/json','X-Debug-Session-Id':'74741f'},body:JSON.stringify({sessionId:'74741f',hypothesisId:'A',location:'firestoreRepository.ts:saveMemberTabs',message:'member tabs saved',data:{memberId,tabs},timestamp:Date.now()})}).catch(()=>{});
        // #endregion
      } catch (reason) {
        // #region agent log
        fetch('http://127.0.0.1:7565/ingest/f85241dd-0713-46d4-97ac-34dd64f82fc2',{method:'POST',headers:{'Content-Type':'application/json','X-Debug-Session-Id':'74741f'},body:JSON.stringify({sessionId:'74741f',hypothesisId:'A',location:'firestoreRepository.ts:saveMemberTabs',message:'member tabs save error',data:{memberId,error:reason instanceof Error?reason.message:String(reason),code:typeof reason==='object'&&reason&&'code' in reason?String((reason as {code:unknown}).code):null},timestamp:Date.now()})}).catch(()=>{});
        // #endregion
        throw reason
      }
    },
  }
}
