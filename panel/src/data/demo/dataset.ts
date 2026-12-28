import type {
  AppNotification,
  Assistant,
  AssistantPreset,
  Consultation,
  Conversation,
  KnowledgeEntry,
  Lead,
  LeadActivity,
  LeadNote,
  LeadStatus,
  Member,
  Message,
  NotificationPrefs,
  Organization,
  QualificationField,
  Channel,
} from '@/types/models'
import {defaultAssistantConfig, weekdaySchedule} from './schedule'

export interface DemoDataset {
  organization: Organization
  members: Member[]
  leads: Lead[]
  notes: LeadNote[]
  activities: LeadActivity[]
  conversations: Conversation[]
  messages: Message[]
  consultations: Consultation[]
  assistants: Assistant[]
  assistantDefaults: ReturnType<typeof defaultAssistantConfig>
  assistantPresets: AssistantPreset[]
  knowledge: KnowledgeEntry[]
  qualificationFields: QualificationField[]
  notifications: AppNotification[]
  notificationPrefs: NotificationPrefs
  accounts?: {email: string; password: string; uid: string}[]
}

const ORG_ID = 'org-northline'
const OWNER = 'demo-owner'
const MANAGER = 'demo-manager'
const NAMES = [
  'Amina Serik', 'Daniyar Omar', 'Aruzhan Kim', 'Timur Bek', 'Sofia Nurlan', 'Alikhan Sadyk',
  'Madina Zhunus', 'Nurlan Aben', 'Kamila Oral', 'Yerlan Tuleu', 'Aigerim Sapar', 'Dias Mukhtar',
  'Aliya Bekova', 'Sanzhar Iman', 'Dana Kairat', 'Askar Nur', 'Zhanna Omar', 'Marat Yesen',
  'Aizhan Bek', 'Ruslan Kim', 'Saltanat Nur', 'Bekzat Ali', 'Inzhu Serik', 'Olzhas Tuleu',
  'Amina Kairat', 'Dias Omar', 'Madina Bek', 'Timur Nur', 'Aruzhan Ali', 'Nurlan Kim',
  'Sofia Bek', 'Alikhan Oral', 'Kamila Sadyk', 'Yerlan Mukhtar', 'Dana Iman', 'Askar Bekova',
  'Zhanna Tuleu', 'Marat Kairat', 'Aizhan Omar', 'Ruslan Nur',
]
const COURSES = ['IELTS', 'General English', 'Speaking Club', 'Kids English', 'Business English']
const STATUSES: LeadStatus[] = [
  'new', 'new', 'new', 'in_progress', 'in_progress', 'follow_up', 'converted', 'rejected', 'unqualified', 'new',
]
const CHANNELS: Channel[] = ['instagram', 'whatsapp', 'telegram']

function iso(daysAgo: number, hour: number, minute = 10) {
  const date = new Date()
  date.setDate(date.getDate() - daysAgo)
  date.setHours(hour, minute, 0, 0)
  return date.toISOString()
}

function outside(isoValue: string) {
  const date = new Date(isoValue)
  const day = date.getDay()
  const hour = date.getHours()
  if (day === 0) return true
  if (day === 6) return hour < 10 || hour >= 16
  return hour < 9 || hour >= 20
}

export function createDemoDataset(): DemoDataset {
  const members: Member[] = [
    {uid: OWNER, email: 'owner@relay.demo', displayName: 'Aigerim Owner', role: 'owner', status: 'active'},
    {uid: MANAGER, email: 'manager@relay.demo', displayName: 'Daniyar Manager', role: 'manager', status: 'active'},
  ]

  const leads: Lead[] = NAMES.map((name, index) => {
    const channel = CHANNELS[index % 3]
    const status = STATUSES[index % STATUSES.length]
    const createdAt = iso(index % 28, index % 5 === 0 ? 22 : 11 + (index % 6))
    const id = `lead-${String(index + 1).padStart(2, '0')}`
    const followUp = status === 'follow_up'
    return {
      id,
      name,
      phone: `+7 700 ${String(1000000 + index).slice(0, 3)} ${String(10 + index).padStart(2, '0')} ${String(20 + index).padStart(2, '0')}`,
      messengerId: channel === 'instagram' ? `@${name.split(' ')[0].toLowerCase()}` : `user_${index + 1}`,
      channel,
      preferredLanguage: index % 3 === 0 ? 'kk' : index % 3 === 1 ? 'ru' : 'en',
      status,
      assigneeId: status === 'new' && index % 2 === 0 ? null : index % 2 === 0 ? OWNER : MANAGER,
      nextContactAt: followUp ? iso(index % 2 === 0 ? -1 : 2, 12) : null,
      conversationId: `conv-${id}`,
      consultationId: `consult-${id}`,
      qualification: {
        course: COURSES[index % COURSES.length],
        goal: index % 2 === 0 ? 'Prepare for IELTS' : 'Speak more confidently',
        situation: index % 4 === 0 ? 'Studies at university' : 'Works full time',
        needs: 'Evening classes',
        preferences: index % 2 === 0 ? 'Offline' : 'Online',
        budget: index % 5 === 0 ? null : '40000-60000 KZT',
        timeline: index % 3 === 0 ? 'This month' : 'In 2-3 months',
        objections: index % 4 === 0 ? 'Price' : null,
        summary: `${name} asked about ${COURSES[index % COURSES.length]} and left contact details after the consultation.`,
        nextAction: status === 'new' ? 'Call within one business day' : 'Continue the conversation',
      },
      crmExternalId: null,
      crmSyncStatus: 'not_synced',
      createdBy: null,
      createdAt,
      updatedAt: createdAt,
    }
  })

  const notes: LeadNote[] = leads
    .filter((lead) => lead.status !== 'new')
    .slice(0, 12)
    .map((lead, index) => ({
      id: `note-${lead.id}`,
      leadId: lead.id,
      body: index % 2 === 0 ? 'Called, asked to write again tomorrow.' : 'Interested in the evening group.',
      authorId: MANAGER,
      authorName: 'Daniyar Manager',
      createdAt: lead.updatedAt,
      updatedAt: lead.updatedAt,
    }))

  const activities: LeadActivity[] = leads.flatMap((lead) => {
    const created: LeadActivity = {
      id: `act-${lead.id}-created`,
      leadId: lead.id,
      kind: 'status',
      from: null,
      to: 'new',
      actorId: 'system',
      actorName: 'System',
      createdAt: lead.createdAt,
    }
    if (lead.status === 'new') return [created]
    return [
      created,
      {
        id: `act-${lead.id}-status`,
        leadId: lead.id,
        kind: 'status',
        from: 'new',
        to: lead.status,
        actorId: MANAGER,
        actorName: 'Daniyar Manager',
        createdAt: lead.updatedAt,
      },
    ]
  })

  const consultations: Consultation[] = []
  const conversations: Conversation[] = []
  const messages: Message[] = []

  // Extra consultations without a lead keep conversion below 100%.
  for (let index = 0; index < 24; index += 1) {
    const channel = CHANNELS[index % 3]
    const startedAt = iso(index % 20, index % 4 === 0 ? 21 : 10 + (index % 8))
    const id = `consult-open-${index + 1}`
    consultations.push({
      id,
      conversationId: `conv-open-${index + 1}`,
      contactId: `contact-open-${index + 1}`,
      channel,
      startedAt,
      endedAt: startedAt,
      leadId: null,
      outsideHours: outside(startedAt),
      firstResponseMs: 4000 + index * 200,
      messageCount: 4,
    })
    conversations.push({
      id: `conv-open-${index + 1}`,
      contactId: `contact-open-${index + 1}`,
      channel,
      leadId: null,
      startedAt,
      lastMessageAt: startedAt,
      outsideHours: outside(startedAt),
    })
  }

  for (const [index, lead] of leads.entries()) {
    const startedAt = lead.createdAt
    consultations.push({
      id: lead.consultationId ?? lead.id,
      conversationId: lead.conversationId ?? lead.id,
      contactId: `contact-${lead.id}`,
      channel: lead.channel,
      startedAt,
      endedAt: startedAt,
      leadId: lead.id,
      outsideHours: outside(startedAt),
      firstResponseMs: index % 7 === 0 ? null : 3500 + index * 80,
      messageCount: 6,
    })
    conversations.push({
      id: lead.conversationId ?? lead.id,
      contactId: `contact-${lead.id}`,
      channel: lead.channel,
      leadId: lead.id,
      startedAt,
      lastMessageAt: startedAt,
      outsideHours: outside(startedAt),
    })
    const lines: {role: Message['role']; text: string}[] = [
      {role: 'contact', text: `Hello, I am interested in ${lead.qualification.course}.`},
      {role: 'assistant', text: 'I can help. What is your goal and preferred format?'},
      {role: 'contact', text: `${lead.qualification.goal}. ${lead.qualification.preferences}.`},
      {role: 'assistant', text: 'Thank you. May I have your name and phone so a manager can contact you?'},
      {role: 'contact', text: `${lead.name}, ${lead.phone}`},
      {role: 'assistant', text: 'Thank you. A manager will contact you. I saved this as a request.'},
    ]
    lines.forEach((line, lineIndex) => {
      messages.push({
        id: `msg-${lead.id}-${lineIndex}`,
        conversationId: lead.conversationId ?? lead.id,
        role: line.role,
        text: line.text,
        createdAt: new Date(new Date(startedAt).getTime() + lineIndex * 60_000).toISOString(),
      })
    })
  }

  const knowledge: KnowledgeEntry[] = [
    ['kb-1', 'About Northline Academy', 'company', 'Northline Academy is a fictional language school in Astana. Classes run in Russian, Kazakh and English.'],
    ['kb-2', 'IELTS preparation', 'courses', 'IELTS groups study for 3 months, three times a week. Entry test is free.'],
    ['kb-3', 'Course prices', 'pricing', 'General English is 39900 KZT per month. IELTS is 59900 KZT per month. Individual lessons start from 89900 KZT.'],
    ['kb-4', 'Trial lesson', 'promotions', 'The first trial lesson is free. Discounts are not combined.'],
    ['kb-5', 'Evening groups', 'schedule', 'Weekday groups start at 18:30 and 20:00. Saturday groups start at 11:00.'],
    ['kb-6', 'How to join', 'faq', 'A manager calls after the request. Payment is possible online or at the school.'],
    ['kb-7', 'Contacts', 'contacts', 'Email demo@northline.example. Address is a demo placeholder in Astana.'],
    ['kb-8', 'Refund rules', 'rules', 'A refund for unused months is available within 14 days after payment.'],
  ].map(([id, title, category, content], index) => ({
    id,
    title,
    category: category as KnowledgeEntry['category'],
    content,
    language: index % 2 === 0 ? 'en' : 'ru',
    active: index !== 7,
    validUntil: id === 'kb-4' ? iso(-40, 12) : null,
    createdAt: iso(40, 10),
    updatedAt: iso(5, 10),
    updatedBy: OWNER,
    updatedByName: 'Aigerim Owner',
  }))

  const qualificationFields: QualificationField[] = [
    ['name', 'Name', 'text', true],
    ['phone', 'Phone', 'text', true],
    ['service', 'Interested service', 'text', true],
    ['goal', 'Goal', 'textarea', false],
    ['level', 'Current level', 'text', false],
    ['format', 'Preferred format', 'select', false],
    ['schedule', 'Schedule', 'text', false],
    ['budget', 'Budget', 'text', false],
    ['timeline', 'Timeline', 'text', false],
    ['extra', 'Additional information', 'textarea', false],
  ].map(([id, name, type, required], index) => ({
    id: String(id),
    name: String(name),
    description: '',
    type: type as QualificationField['type'],
    required: Boolean(required),
    active: true,
    builtin: true,
    options: id === 'format' ? ['Online', 'Offline'] : [],
    createdAt: iso(40, 9),
    updatedAt: iso(40, 9),
    ...(index === 9 ? {} : {}),
  }))

  return {
    organization: {
      id: ORG_ID,
      name: 'Northline Academy',
      description: 'Fictional language school used for the Relay demo workspace.',
      logoUrl: null,
      email: 'demo@northline.example',
      phone: '+7 700 000 00 00',
      timezone: 'Asia/Almaty',
      schedule: weekdaySchedule(),
    },
    members,
    leads,
    notes,
    activities,
    conversations,
    messages,
    consultations,
    assistants: CHANNELS.map((channel) => ({
      id: channel,
      channel,
      desiredEnabled: channel !== 'telegram',
      connectionStatus: 'disconnected',
      lastActivityAt: leads.find((lead) => lead.channel === channel)?.createdAt ?? null,
      overrides: channel === 'whatsapp' ? {replyLength: 'short'} : {},
    })),
    assistantDefaults: defaultAssistantConfig(),
    assistantPresets: [],
    knowledge,
    qualificationFields,
    notifications: [
      {id: 'n1', kind: 'new_lead', titleKey: 'notifications.newLead', bodyKey: 'notifications.newLeadBody', read: false, createdAt: iso(0, 11), leadId: 'lead-01'},
      {id: 'n2', kind: 'overdue_follow_up', titleKey: 'notifications.overdue', bodyKey: 'notifications.overdueBody', read: false, createdAt: iso(1, 9), leadId: 'lead-06'},
      {id: 'n3', kind: 'assistant_state', titleKey: 'notifications.assistant', bodyKey: 'notifications.assistantBody', read: true, createdAt: iso(2, 15), leadId: null},
    ],
    notificationPrefs: {newLeads: true, overdueFollowUp: true, assistantState: true, system: true},
  }
}

export const DEMO_ACCOUNTS = [
  {email: 'owner@relay.demo', password: 'DemoOwner123!', uid: OWNER},
  {email: 'manager@relay.demo', password: 'DemoManager123!', uid: MANAGER},
]
