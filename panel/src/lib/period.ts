import type {PeriodFilter} from '@/types/models'

function startOfDay(date: Date) {
  const next = new Date(date)
  next.setHours(0, 0, 0, 0)
  return next
}

function endOfDay(date: Date) {
  const next = new Date(date)
  next.setHours(23, 59, 59, 999)
  return next
}

export function periodFromPreset(preset: PeriodFilter['preset'], custom?: {from: string; to: string}): PeriodFilter {
  const now = new Date()
  if (preset === 'custom' && custom?.from && custom?.to) {
    return {preset, from: startOfDay(new Date(custom.from)).toISOString(), to: endOfDay(new Date(custom.to)).toISOString()}
  }
  const to = endOfDay(now)
  const from = startOfDay(now)
  if (preset === '7d') from.setDate(from.getDate() - 6)
  if (preset === '30d' || preset === 'custom') from.setDate(from.getDate() - 29)
  return {preset: preset === 'custom' ? '30d' : preset, from: from.toISOString(), to: to.toISOString()}
}

export function inPeriod(iso: string, period: PeriodFilter) {
  const time = new Date(iso).getTime()
  return time >= new Date(period.from).getTime() && time <= new Date(period.to).getTime()
}
