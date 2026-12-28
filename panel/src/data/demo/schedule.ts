import type {AssistantConfig, WeeklySchedule} from '@/types/models'

export const weekdaySchedule = (): WeeklySchedule => ({
  mon: {closed: false, from: '09:00', to: '20:00'},
  tue: {closed: false, from: '09:00', to: '20:00'},
  wed: {closed: false, from: '09:00', to: '20:00'},
  thu: {closed: false, from: '09:00', to: '20:00'},
  fri: {closed: false, from: '09:00', to: '20:00'},
  sat: {closed: false, from: '10:00', to: '16:00'},
  sun: {closed: true, from: '10:00', to: '16:00'},
})

export const fallbackAssistantConfig = (): AssistantConfig => ({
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
  schedule: weekdaySchedule(),
})

export const defaultAssistantConfig = (): AssistantConfig => ({
  name: 'Aigerim',
  role: 'Consultant of the education center',
  goal: 'Answer questions about courses and collect a qualified lead.',
  tone: 'friendly',
  replyLength: 'medium',
  languages: ['ru', 'kk', 'en'],
  extraInstructions: 'Offer a trial lesson when the person is ready to talk to a manager.',
  forbiddenTopics: 'Do not discuss other students or unpublished prices.',
  behaviorLimits: 'Do not promise discounts that are not in the knowledge base.',
  handoffRules: 'Hand the dialog to a manager when the person asks for a call or is ready to pay.',
  missingInfoAction: 'ask',
  workMode: 'schedule',
  schedule: weekdaySchedule(),
})
