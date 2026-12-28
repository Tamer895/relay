import {INTL_LOCALE} from '@/constants'
import type {LocaleCode} from '@/types/models'

export function formatDate(value: string | null | undefined, locale: LocaleCode, options?: Intl.DateTimeFormatOptions) {
  if (!value) return null
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  return new Intl.DateTimeFormat(INTL_LOCALE[locale], options ?? {day: 'numeric', month: 'short', year: 'numeric'}).format(date)
}

export function formatDateTime(value: string | null | undefined, locale: LocaleCode) {
  return formatDate(value, locale, {day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'})
}

export function formatNumber(value: number, locale: LocaleCode) {
  return new Intl.NumberFormat(INTL_LOCALE[locale]).format(value)
}

export function formatPercent(value: number | null, locale: LocaleCode) {
  if (value === null) return null
  return new Intl.NumberFormat(INTL_LOCALE[locale], {style: 'percent', maximumFractionDigits: 1}).format(value)
}

export function toDatetimeLocal(value: string | null | undefined) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const pad = (part: number) => String(part).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

export function isKnowledgeExpired(validUntil: string | null | undefined, timeZone: string) {
  if (!validUntil) return false
  const day = validUntil.slice(0, 10)
  if (/^\d{4}-\d{2}-\d{2}$/.test(day) && (validUntil.length <= 10 || /T00:00:00(?:\.0+)?Z$/.test(validUntil))) {
    try {
      const today = new Intl.DateTimeFormat('en-CA', {timeZone, year: 'numeric', month: '2-digit', day: '2-digit'}).format(new Date())
      return day < today
    } catch {
      return day < new Date().toISOString().slice(0, 10)
    }
  }
  const expiry = Date.parse(validUntil)
  return Number.isFinite(expiry) && expiry < Date.now()
}

export function endOfLocalDay(date: string) {
  return new Date(`${date}T23:59:59`).toISOString()
}

export function formatDuration(ms: number | null, locale: LocaleCode) {
  if (ms === null) return null
  const seconds = Math.round(ms / 1000)
  if (seconds < 60) return new Intl.NumberFormat(INTL_LOCALE[locale], {style: 'unit', unit: 'second', unitDisplay: 'short'}).format(seconds)
  return new Intl.NumberFormat(INTL_LOCALE[locale], {style: 'unit', unit: 'minute', unitDisplay: 'short', maximumFractionDigits: 1}).format(seconds / 60)
}
