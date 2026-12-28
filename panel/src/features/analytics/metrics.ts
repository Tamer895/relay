import {CHANNELS} from '@/constants'
import {inPeriod} from '@/lib/period'
import type {Channel, Consultation, Lead, LeadStatus, PeriodFilter} from '@/types/models'

export interface ChannelStats {
  channel: Channel
  interlocutors: number
  consultations: number
  leads: number
  leadConversion: number | null
  converted: number
  saleConversion: number | null
  afterHours: number
}

export interface AnalyticsResult {
  consultations: number
  leads: number
  newLeads: number
  consultToLead: number | null
  converted: number
  followUp: number
  saleConversion: number | null
  afterHours: number
  avgResponseMs: number | null
  interlocutors: number
  byChannel: ChannelStats[]
  byStatus: {status: LeadStatus; count: number}[]
  series: {date: string; consultations: number; leads: number}[]
  heatmap: {day: number; hour: number; count: number}[]
  interests: {name: string; count: number}[]
  funnel: {key: 'consultations' | 'leads' | 'inProgress' | 'converted'; count: number}[]
}

function ratio(part: number, total: number): number | null {
  if (total === 0) return null
  return part / total
}

function dayKey(iso: string) {
  return iso.slice(0, 10)
}

function eachDay(period: PeriodFilter) {
  const days: string[] = []
  const cursor = new Date(period.from)
  cursor.setHours(12, 0, 0, 0)
  const end = new Date(period.to).getTime()
  while (cursor.getTime() <= end) {
    days.push(cursor.toISOString().slice(0, 10))
    cursor.setDate(cursor.getDate() + 1)
  }
  return days
}

export function computeAnalytics(
  consultations: Consultation[],
  leads: Lead[],
  period: PeriodFilter,
  channel: Channel | 'all' = 'all',
  status: LeadStatus | 'all' = 'all',
): AnalyticsResult {
  const scopedConsults = consultations.filter((item) => inPeriod(item.startedAt, period) && (channel === 'all' || item.channel === channel))
  const scopedLeads = leads.filter((item) => inPeriod(item.createdAt, period) && (channel === 'all' || item.channel === channel) && (status === 'all' || item.status === status))

  const responses = scopedConsults.map((item) => item.firstResponseMs).filter((value): value is number => typeof value === 'number')
  const statuses: LeadStatus[] = ['new', 'in_progress', 'follow_up', 'converted', 'rejected', 'unqualified']

  const byChannel = CHANNELS.map((item) => {
    const consults = scopedConsults.filter((row) => row.channel === item)
    const channelLeads = leads.filter((row) => inPeriod(row.createdAt, period) && row.channel === item)
    const converted = channelLeads.filter((row) => row.status === 'converted').length
    return {
      channel: item,
      interlocutors: new Set(consults.map((row) => row.contactId)).size,
      consultations: consults.length,
      leads: channelLeads.length,
      leadConversion: ratio(channelLeads.length, consults.length),
      converted,
      saleConversion: ratio(converted, channelLeads.length),
      afterHours: consults.filter((row) => row.outsideHours).length,
    }
  })

  const interestMap = new Map<string, number>()
  for (const lead of scopedLeads) {
    const name = lead.qualification.course?.trim()
    if (!name) continue
    interestMap.set(name, (interestMap.get(name) ?? 0) + 1)
  }

  const heatmap: {day: number; hour: number; count: number}[] = []
  for (let day = 0; day < 7; day += 1) {
    for (let hour = 0; hour < 24; hour += 1) heatmap.push({day, hour, count: 0})
  }
  for (const consult of scopedConsults) {
    const date = new Date(consult.startedAt)
    const day = (date.getDay() + 6) % 7
    const cell = heatmap.find((item) => item.day === day && item.hour === date.getHours())
    if (cell) cell.count += 1
  }

  const series = eachDay(period).map((date) => ({
    date,
    consultations: scopedConsults.filter((item) => dayKey(item.startedAt) === date).length,
    leads: scopedLeads.filter((item) => dayKey(item.createdAt) === date).length,
  }))

  const inProgress = scopedLeads.filter((item) => item.status === 'in_progress' || item.status === 'follow_up' || item.status === 'converted').length

  return {
    consultations: scopedConsults.length,
    leads: scopedLeads.length,
    newLeads: scopedLeads.filter((item) => item.status === 'new').length,
    consultToLead: ratio(scopedLeads.length, scopedConsults.length),
    converted: scopedLeads.filter((item) => item.status === 'converted').length,
    followUp: scopedLeads.filter((item) => item.status === 'follow_up').length,
    saleConversion: ratio(scopedLeads.filter((item) => item.status === 'converted').length, scopedLeads.length),
    afterHours: scopedConsults.filter((item) => item.outsideHours).length,
    avgResponseMs: responses.length ? responses.reduce((sum, value) => sum + value, 0) / responses.length : null,
    interlocutors: new Set(scopedConsults.map((item) => item.contactId)).size,
    byChannel,
    byStatus: statuses.map((item) => ({status: item, count: scopedLeads.filter((lead) => lead.status === item).length})),
    series,
    heatmap,
    interests: [...interestMap.entries()].map(([name, count]) => ({name, count})).sort((a, b) => b.count - a.count).slice(0, 6),
    funnel: [
      {key: 'consultations', count: scopedConsults.length},
      {key: 'leads', count: scopedLeads.length},
      {key: 'inProgress', count: inProgress},
      {key: 'converted', count: scopedLeads.filter((item) => item.status === 'converted').length},
    ],
  }
}

export function isOverdue(lead: Lead, now = Date.now()) {
  return lead.status === 'follow_up' && !!lead.nextContactAt && new Date(lead.nextContactAt).getTime() < now
}
