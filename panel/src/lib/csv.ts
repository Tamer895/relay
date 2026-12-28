import type {Lead, Member} from '@/types/models'

function cell(value: string) {
  return `"${value.replaceAll('"', '""')}"`
}

export function leadsToCsv(leads: Lead[], members: Member[]) {
  const header = ['id', 'name', 'phone', 'messenger', 'channel', 'status', 'manager', 'createdAt', 'nextContactAt', 'course']
  const rows = leads.map((lead) => [
    lead.id,
    lead.name,
    lead.phone ?? '',
    lead.messengerId ?? '',
    lead.channel,
    lead.status,
    members.find((member) => member.uid === lead.assigneeId)?.displayName ?? '',
    lead.createdAt,
    lead.nextContactAt ?? '',
    lead.qualification.course ?? '',
  ])
  return [header, ...rows].map((row) => row.map(cell).join(',')).join('\n')
}

export function downloadCsv(filename: string, csv: string) {
  const blob = new Blob([csv], {type: 'text/csv;charset=utf-8'})
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}
