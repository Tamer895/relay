import type {Channel, LeadStatus, LocaleCode} from '@/types/models'

export const LOCALE_KEY = 'relay-locale'
export const THEME_KEY = 'relay-theme'
export const DEMO_STORE_KEY = 'relay-demo-v1'
export const DEMO_SESSION_KEY = 'relay-demo-session'

export const LOCALES: {code: LocaleCode; label: string}[] = [
  {code: 'ru', label: 'RU'},
  {code: 'kk', label: 'KZ'},
  {code: 'en', label: 'EN'},
]

export const CHANNELS: Channel[] = ['instagram', 'whatsapp', 'telegram']
export const LEAD_STATUSES: LeadStatus[] = ['new', 'in_progress', 'follow_up', 'converted', 'rejected', 'unqualified']

export const INTL_LOCALE: Record<LocaleCode, string> = {
  ru: 'ru-RU',
  kk: 'kk-KZ',
  en: 'en-US',
}

export const NOTIFICATIONS_ENABLED = false

export const DATA_LIMITS = {
  leads: 400,
  consultations: 800,
  notifications: 40,
  messages: 200,
} as const
