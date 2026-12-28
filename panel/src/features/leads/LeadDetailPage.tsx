import {Copy, MoreHorizontal, Phone} from 'lucide-react'
import {useEffect, useLayoutEffect, useRef, useState} from 'react'
import {useTranslation} from 'react-i18next'
import {useNavigate, useParams} from 'react-router-dom'
import {toast} from 'sonner'
import {useAuth} from '@/hooks/useAuth'
import {useBusy} from '@/hooks/useBusy'
import {PageError} from '@/components/shared/PageState'
import {StatusBadge} from '@/components/shared/StatusBadge'
import {AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogTitle} from '@/components/ui/alert-dialog'
import {Button} from '@/components/ui/button'
import {DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger} from '@/components/ui/dropdown-menu'
import {Input} from '@/components/ui/input'
import {Select, SelectContent, SelectItem, SelectTrigger, SelectValue} from '@/components/ui/select'
import {Textarea} from '@/components/ui/textarea'
import {LEAD_STATUSES} from '@/constants'
import {isOverdue} from '@/features/analytics/metrics'
import {isManagerFollowUp} from '@/lib/leadAttention'
import {useLocale} from '@/hooks/useLocale'
import {useWorkspace} from '@/hooks/useWorkspace'
import {formatDateTime, toDatetimeLocal} from '@/lib/format'
import {PANEL_REPLIES_ENABLED, canSendFromPanel} from '@/lib/leadChat'
import {loadLeadDetail, readLeadCache, removeLeadCache, writeLeadCache} from './leadDetailCache'
import {cn} from '@/lib/utils'
import type {Lead, LeadActivity, LeadNote, LeadStatus, Member, Message, QualificationField} from '@/types/models'

function messengerHref(lead: Lead) {
  if (lead.channel === 'telegram') {
    const username = lead.telegramUsername?.replace(/^@/, '').trim() || (lead.messengerId?.startsWith('@') ? lead.messengerId.slice(1) : '')
    if (/^[A-Za-z0-9_]{5,}$/.test(username)) return `https://t.me/${username}`
    const chatId = lead.messengerId?.startsWith('telegram:') ? lead.messengerId.slice('telegram:'.length) : lead.messengerId
    return chatId && /^-?\d+$/.test(chatId) ? `tg://user?id=${chatId}` : null
  }
  if (lead.channel === 'whatsapp' && lead.phone) return `https://wa.me/${lead.phone.replace(/\D/g, '')}`
  if (lead.channel === 'instagram' && lead.messengerId && !lead.messengerId.includes(':')) {
    return `https://instagram.com/${lead.messengerId.replace('@', '')}`
  }
  return null
}

function messengerLabel(lead: Lead) {
  if (lead.telegramUsername) return lead.telegramUsername.startsWith('@') ? lead.telegramUsername : `@${lead.telegramUsername}`
  return lead.messengerId
}

function qualificationValue(lead: Lead, fieldId: string) {
  const saved = lead.qualification.fields?.[fieldId]
  if (saved) return saved
  const q = lead.qualification
  if (fieldId === 'name') {
    if (lead.channel === 'telegram' && (lead.name === 'Клиент Telegram' || (lead.telegramUsername && (lead.name === `@${lead.telegramUsername}` || lead.name === lead.telegramUsername)))) return null
    if (lead.channel === 'whatsapp' && (lead.name === 'Клиент WhatsApp' || (/^[\d\s()+-]+$/.test(lead.name.trim()) && lead.name.replace(/\D/g, '').length >= 7))) return null
    return lead.name
  }
  if (fieldId === 'phone') return lead.phone
  if (fieldId === 'service') return q.course
  if (fieldId === 'goal') return q.goal
  if (fieldId === 'level') return q.situation
  if (fieldId === 'format' || fieldId === 'schedule') return q.preferences
  if (fieldId === 'budget') return q.budget
  if (fieldId === 'timeline') return q.timeline
  if (fieldId === 'extra') return q.needs
  if (fieldId === 'objections') return q.objections
  return q.fields?.[fieldId] ?? null
}

const BUILTIN_QUALIFICATION_NAMES: Record<string, string> = {
  name: 'Name',
  phone: 'Phone',
  service: 'Interested service',
  goal: 'Goal',
  level: 'Current level',
  format: 'Preferred format',
  schedule: 'Schedule',
  budget: 'Budget',
  timeline: 'Timeline',
  extra: 'Additional information',
  objections: 'Objections',
}

function qualificationLabel(id: string, name: string, translate: (key: string) => string, builtin = true) {
  const original = BUILTIN_QUALIFICATION_NAMES[id]
  if (!builtin || !original) return name
  if (name !== original && name !== id) return name
  return translate(`lead.qualificationFields.${id}`)
}

function qualificationRows(lead: Lead, fields: QualificationField[], translate: (key: string) => string) {
  const savedIds = Object.keys(lead.qualification.fields ?? {}).filter((id) => lead.qualification.fields?.[id])
  const known = new Set(fields.map((field) => field.id))
  const rows = fields
    .filter((field) => field.active || Boolean(qualificationValue(lead, field.id)))
    .map((field) => ({id: field.id, label: qualificationLabel(field.id, field.name, translate, field.builtin || field.id in BUILTIN_QUALIFICATION_NAMES), value: qualificationValue(lead, field.id)}))
  for (const id of savedIds) {
    if (!known.has(id)) rows.push({id, label: qualificationLabel(id, id, translate), value: lead.qualification.fields?.[id] ?? null})
  }
  return rows.filter((row) => {
    if (!row.value) return false
    if (row.id === 'name' && row.value === lead.name) return false
    if (row.id === 'phone' && row.value === lead.phone) return false
    return true
  })
}

function fallbackRows(lead: Lead, labels: Record<string, string>) {
  const q = lead.qualification
  return [
    {id: 'course', label: labels.course, value: q.course},
    {id: 'goal', label: labels.goal, value: q.goal},
    {id: 'situation', label: labels.situation, value: q.situation},
    {id: 'needs', label: labels.needs, value: q.needs},
    {id: 'preferences', label: labels.preferences, value: q.preferences},
    {id: 'budget', label: labels.budget, value: q.budget},
    {id: 'timeline', label: labels.timeline, value: q.timeline},
    {id: 'objections', label: labels.objections, value: q.objections},
  ].filter((row) => Boolean(row.value))
}

function isLongValue(value: string) {
  return value.length > 72 || value.includes('\n')
}

function memberName(members: Member[], uid: string | null) {
  if (!uid) return null
  return members.find((member) => member.uid === uid)?.displayName ?? uid
}

export function LeadDetailPage() {
  const {leadId} = useParams()
  const {t} = useTranslation()
  const locale = useLocale()
  const navigate = useNavigate()
  const {user, repository} = useAuth()
  const {track} = useBusy()
  const {data} = useWorkspace()
  const listed = leadId ? data?.leads.find((item) => item.id === leadId) : undefined
  const cached = repository && leadId ? readLeadCache(repository, leadId) : undefined
  const initialLead = cached?.lead ?? listed ?? null
  const [pendingDelete, setPendingDelete] = useState(false)
  const [lead, setLead] = useState<Lead | null>(initialLead)
  const [notes, setNotes] = useState<LeadNote[]>(cached?.notes ?? [])
  const [activities, setActivities] = useState<LeadActivity[]>(cached?.activities ?? [])
  const [messages, setMessages] = useState<Message[]>(cached?.messages ?? [])
  const [detailsLoaded, setDetailsLoaded] = useState(cached?.detailsLoaded ?? false)
  const [messagesLoaded, setMessagesLoaded] = useState(cached?.messagesLoaded ?? false)
  const [loading, setLoading] = useState(!initialLead)
  const [error, setError] = useState(false)
  const [missing, setMissing] = useState(false)
  const [note, setNote] = useState('')
  const [reply, setReply] = useState('')
  const [sending, setSending] = useState(false)
  const dialogRef = useRef<HTMLDivElement>(null)
  const stickToBottom = useRef(true)

  const load = async (silent = false) => {
    if (!repository || !leadId) return
    const available = readLeadCache(repository, leadId)?.lead ?? listed
    if (!silent && !available) {
      setLoading(true)
      setError(false)
    }
    try {
      const result = await track(loadLeadDetail(repository, leadId, listed))
      if (!result) {
        setLead(null)
        setMissing(true)
        return
      }
      setMissing(false)
      setLead(result.lead)
      setNotes(result.notes)
      setActivities(result.activities)
      setMessages(result.messages)
      setDetailsLoaded(result.detailsLoaded)
      setMessagesLoaded(result.messagesLoaded)
      setError(false)
    } catch {
      if (!silent && !available) setError(true)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leadId, repository])

  useEffect(() => {
    if (!listed || !repository) return
    setLead((current) => (current && current.id === listed.id ? listed : current))
    writeLeadCache(repository, listed.id, {lead: listed})
  }, [listed, repository])

  useEffect(() => {
    if (!leadId || !repository) return
    return repository.watchLead(leadId, (update) => {
      if (!update) {
        setLead(null)
        setMissing(true)
        removeLeadCache(repository, leadId)
        return
      }
      setMissing(false)
      setLead(update.lead)
      setNotes(update.notes)
      setActivities(update.activities)
      setDetailsLoaded(true)
      writeLeadCache(repository, leadId, {
        lead: update.lead,
        notes: update.notes,
        activities: update.activities,
        detailsLoaded: true,
      }, true)
    })
  }, [leadId, repository])

  const conversationId = lead?.conversationId ?? null
  const hasLead = Boolean(lead)

  useEffect(() => {
    if (!repository || !leadId || !conversationId) {
      if (repository && leadId && hasLead && !conversationId) {
        setMessages([])
        setMessagesLoaded(true)
        writeLeadCache(repository, leadId, {messages: [], messagesLoaded: true}, true)
      }
      return
    }
    return repository.watchConversation(conversationId, (update) => {
      const next = update?.messages ?? []
      setMessages(next)
      setMessagesLoaded(true)
      writeLeadCache(repository, leadId, {messages: next, messagesLoaded: true}, true)
    })
  }, [conversationId, hasLead, leadId, repository])

  useEffect(() => {
    stickToBottom.current = true
  }, [leadId])

  useLayoutEffect(() => {
    const node = dialogRef.current
    if (loading || !node || !stickToBottom.current) return
    node.scrollTop = node.scrollHeight
  }, [messages, loading, leadId])

  if (loading) return null
  if (error) return <PageError onRetry={() => void load()} />
  if (missing || !lead || !data || !user || !repository) {
    return (
      <div>
        <p>{t('common.notFound')}</p>
      </div>
    )
  }

  const save = async (patch: {status?: LeadStatus; assigneeId?: string | null; nextContactAt?: string | null; needsManager?: boolean}) => {
    try {
      await repository.updateLead(lead.id, patch, user)
      await load(true)
      toast.success(t('lead.updated'))
    } catch {
      toast.error(t('common.forbidden'))
    }
  }

  const copyValue = async (value: string) => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('clipboard')
      await navigator.clipboard.writeText(value)
      toast.success(t('lead.copied'))
      return
    } catch {
      const field = document.createElement('textarea')
      field.value = value
      field.setAttribute('readonly', '')
      field.style.position = 'fixed'
      field.style.left = '-9999px'
      document.body.appendChild(field)
      field.select()
      const copied = document.execCommand('copy')
      field.remove()
      if (copied) toast.success(t('lead.copied'))
      else toast.error(t('lead.copyFailed'))
    }
  }

  const contactHref = messengerHref(lead)
  const contactLabel = messengerLabel(lead)
  const fieldRows = qualificationRows(lead, data.qualificationFields, t)
  const facts = fieldRows.length ? fieldRows : fallbackRows(lead, {
    course: t('lead.course'),
    goal: t('lead.goal'),
    situation: t('lead.situation'),
    needs: t('lead.needs'),
    preferences: t('lead.preferences'),
    budget: t('lead.budget'),
    timeline: t('lead.timeline'),
    objections: t('lead.objections'),
  })
  const overdue = isOverdue(lead)
  const q = lead.qualification

  const activityText = (item: LeadActivity) => {
    if (item.kind === 'status') {
      const from = item.from ? t(`status.${item.from}`) : '—'
      const to = item.to ? t(`status.${item.to}`) : '—'
      return `${from} → ${to}`
    }
    if (item.kind === 'assignment') {
      return `${memberName(data.members, item.from) ?? t('leads.unassigned')} → ${memberName(data.members, item.to) ?? t('leads.unassigned')}`
    }
    if (item.kind === 'follow_up') {
      return `${formatDateTime(item.from, locale) ?? '—'} → ${formatDateTime(item.to, locale) ?? '—'}`
    }
    if (item.kind === 'handoff') {
      const to = item.to ? t(`status.${item.to}`) : null
      return to ? `${t('lead.activity.handoff')} · ${to}` : t('lead.activity.handoff')
    }
    return item.to ?? t(`lead.activity.${item.kind}`)
  }

  const notesPanel = (
    <section className="rounded-lg border bg-card p-4">
      <h2 className="text-sm font-medium">{t('lead.notes')}</h2>
      <div className="mt-3 space-y-3">
        <Textarea value={note} onChange={(event) => setNote(event.target.value)} placeholder={t('lead.notePlaceholder')} aria-label={t('lead.notePlaceholder')} className="break-words" />
        <Button
          disabled={!note.trim()}
          onClick={async () => {
            try {
              await repository.addNote(lead.id, note.trim(), user)
              setNote('')
              await load(true)
              toast.success(t('lead.noteAdded'))
            } catch {
              toast.error(t('common.saveFailed'))
            }
          }}
        >
          {t('lead.addNote')}
        </Button>
        {detailsLoaded && notes.length === 0 ? <p className="text-sm text-muted-foreground">{t('lead.noNotes')}</p> : null}
        {notes.map((item) => (
          <div key={item.id} className="border-t pt-3 text-sm">
            <p className="whitespace-pre-wrap break-words">{item.body}</p>
            <p className="mt-1 text-xs text-muted-foreground">{item.authorName} · {formatDateTime(item.createdAt, locale)}</p>
          </div>
        ))}
      </div>
    </section>
  )

  const historyPanel = (
    <section className="rounded-lg border bg-card p-4">
      <h2 className="text-sm font-medium">{t('lead.history')}</h2>
      <div className="mt-3 space-y-3">
        {detailsLoaded && activities.length === 0 ? <p className="text-sm text-muted-foreground">{t('lead.noHistory')}</p> : null}
        {activities.map((item) => (
          <div key={item.id} className="text-sm">
            <p className="text-xs text-muted-foreground">{t(`lead.activity.${item.kind}`)}</p>
            <p>{activityText(item)}</p>
            <p className="text-xs text-muted-foreground">{item.actorName} · {formatDateTime(item.createdAt, locale)}</p>
          </div>
        ))}
      </div>
      <p className="mt-4 text-xs text-muted-foreground">
        {t('lead.crm')}: {lead.crmExternalId ?? t('lead.crmState')}
      </p>
    </section>
  )

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="break-words text-xl font-semibold">{lead.name}</h1>
            <StatusBadge status={lead.status} needsManager={lead.needsManager} />
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {[t(`channel.${lead.channel}`), formatDateTime(lead.createdAt, locale), lead.preferredLanguage?.toUpperCase()].filter(Boolean).join(' · ')}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {lead.phone ? (
              <button type="button" className="inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-sm hover:bg-muted" onClick={() => void copyValue(lead.phone!)}>
                <Phone className="size-3.5" />
                {lead.phone}
                <Copy className="size-3.5 text-muted-foreground" />
              </button>
            ) : null}
            {contactLabel ? (
              <button type="button" className="inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-sm hover:bg-muted" onClick={() => void copyValue(contactLabel)}>
                {contactLabel}
                <Copy className="size-3.5 text-muted-foreground" />
              </button>
            ) : null}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {lead.phone ? <Button asChild><a href={`tel:${lead.phone}`}>{t('lead.call')}</a></Button> : null}
          {contactHref ? <Button asChild variant="outline"><a href={contactHref} target="_blank" rel="noreferrer">{t('lead.message')}</a></Button> : null}
          {!lead.phone && !contactHref ? <p className="text-sm text-muted-foreground">{t('lead.contactMissing')}</p> : null}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" aria-label={t('lead.more')}>
                <MoreHorizontal className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem className="text-destructive" onSelect={() => setPendingDelete(true)}>{t('common.delete')}</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {lead.needsManager ? (
        <section className={`rounded-lg border p-4 ${isManagerFollowUp(lead.status, lead.needsManager) ? 'border-primary/40 bg-primary/10' : 'border-warning/50 bg-warning/10'}`}>
          <p className="text-sm font-semibold">{t('lead.handoffTitle')}</p>
          <p className="mt-1 text-sm text-muted-foreground">{t('lead.handoffBody')}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {contactHref ? <Button asChild><a href={contactHref} target="_blank" rel="noreferrer">{t('lead.message')}</a></Button> : null}
            <Button variant="outline" onClick={() => void save({needsManager: false, status: 'in_progress'})}>{t('lead.takeOver')}</Button>
          </div>
        </section>
      ) : null}

      <AlertDialog open={pendingDelete} onOpenChange={setPendingDelete}>
        <AlertDialogContent>
          <AlertDialogTitle>{t('common.confirmDeleteTitle')}</AlertDialogTitle>
          <AlertDialogDescription>{t('common.confirmDeleteBody')}</AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                try {
                  await repository.deleteLead(lead.id)
                  removeLeadCache(repository, lead.id)
                  toast.success(t('common.deleted'))
                  navigate('/leads')
                } catch {
                  toast.error(t('common.forbidden'))
                }
              }}
            >
              {t('common.delete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <section className="grid gap-3 rounded-lg border bg-card p-4 md:grid-cols-3">
        <div className="space-y-1">
          <p className="text-xs text-muted-foreground">{t('lead.status')}</p>
          <Select value={lead.status} onValueChange={(value) => void save({status: value as LeadStatus})}>
            <SelectTrigger aria-label={t('lead.status')}><SelectValue /></SelectTrigger>
            <SelectContent>{LEAD_STATUSES.map((item) => <SelectItem key={item} value={item}>{t(`status.${item}`)}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <p className="text-xs text-muted-foreground">{t('lead.assignee')}</p>
          <Select value={lead.assigneeId ?? 'none'} onValueChange={(value) => void save({assigneeId: value === 'none' ? null : value})}>
            <SelectTrigger aria-label={t('lead.assignee')}><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="none">{t('leads.unassigned')}</SelectItem>
              {data.members.filter((member) => member.status !== 'disabled' || member.uid === lead.assigneeId).map((member) => <SelectItem key={member.uid} value={member.uid}>{member.displayName}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <p className={cn('text-xs', overdue ? 'text-warning' : 'text-muted-foreground')}>
            {t('lead.nextContact')}{overdue ? ` · ${t('lead.overdue')}` : ''}
          </p>
          <Input
            type="datetime-local"
            aria-label={t('lead.nextContact')}
            className={cn(overdue && 'border-warning')}
            value={toDatetimeLocal(lead.nextContactAt)}
            onChange={(event) => void save({nextContactAt: event.target.value ? new Date(event.target.value).toISOString() : null})}
          />
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.45fr)_minmax(280px,0.85fr)]">
        <div className="space-y-4 lg:col-start-1 lg:row-start-1">
          {q.nextAction || q.summary ? (
            <section className="rounded-lg border bg-card p-4">
              {q.nextAction ? (
                <div>
                  <p className="text-xs text-muted-foreground">{t('lead.nextAction')}</p>
                  <p className="mt-1 break-words text-base font-medium leading-6">{q.nextAction}</p>
                </div>
              ) : null}
              {q.summary ? (
                <div className={q.nextAction ? 'mt-4' : ''}>
                  <p className="text-xs text-muted-foreground">{t('lead.summary')}</p>
                  <p className="mt-1 break-words text-sm leading-6 text-muted-foreground">{q.summary}</p>
                </div>
              ) : null}
            </section>
          ) : null}

          <section className="rounded-lg border bg-card p-4">
            <h2 className="text-sm font-medium">{t('lead.qualification')}</h2>
            {facts.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">{t('lead.noQualification')}</p> : (
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {facts.map((row) => (
                  <div key={row.id} className={isLongValue(row.value ?? '') ? 'sm:col-span-2' : ''}>
                    <p className="text-xs text-muted-foreground">{row.label}</p>
                    <p className="mt-0.5 whitespace-pre-wrap break-words text-sm leading-6">{row.value}</p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        <aside className="hidden space-y-4 lg:sticky lg:top-20 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:block lg:self-start">
          {notesPanel}
          {historyPanel}
        </aside>

        <section className="min-w-0 rounded-lg border bg-card lg:col-start-1 lg:row-start-2">
          <div className="border-b px-4 py-3">
            <h2 className="text-sm font-medium">{t('lead.dialog')}</h2>
          </div>
          <div
            ref={dialogRef}
            className="max-h-[min(32rem,70vh)] space-y-3 overflow-y-auto p-4"
            onScroll={(event) => {
              const node = event.currentTarget
              stickToBottom.current = node.scrollHeight - node.scrollTop - node.clientHeight < 48
            }}
          >
            {messagesLoaded && messages.length === 0 ? <p className="text-sm text-muted-foreground">{t('lead.noDialog')}</p> : null}
            {messages.map((message) => {
              const manager = message.role === 'manager'
              const mine = message.role === 'assistant' || manager
              const system = message.role === 'system'
              return (
                <div key={message.id} className={cn('flex', system ? 'justify-center' : mine ? 'justify-end' : 'justify-start')}>
                  <div className={cn(
                    'min-w-0 max-w-[85%] rounded-2xl px-3 py-2 text-sm',
                    system ? 'bg-muted text-muted-foreground' : manager ? 'border border-primary/30 bg-accent text-accent-foreground' : mine ? 'bg-primary text-primary-foreground' : 'bg-muted',
                  )}>
                    <p className={cn('text-[11px]', mine && !manager && !system ? 'text-primary-foreground/70' : 'text-muted-foreground')}>
                      {t(`lead.roles.${message.role}`)} · {formatDateTime(message.createdAt, locale)}
                      {manager && (message.deliveryStatus === 'pending' || message.deliveryStatus === 'sending') ? ` · ${t('lead.replySending')}` : null}
                      {manager && message.deliveryStatus === 'failed' ? ` · ${t('lead.replyFailed')}` : null}
                    </p>
                    <p className="mt-1 whitespace-pre-wrap break-words leading-6">{message.text}</p>
                    {PANEL_REPLIES_ENABLED && manager && message.deliveryStatus === 'failed' ? (
                      <Button
                        variant="outline"
                        size="sm"
                        className="mt-2"
                        onClick={async () => {
                          try {
                            await repository.retryLeadMessage(lead, message.id, user)
                            await load(true)
                          } catch {
                            toast.error(t('lead.replySendFailed'))
                          }
                        }}
                      >
                        {t('lead.retryReply')}
                      </Button>
                    ) : null}
                  </div>
                </div>
              )
            })}
          </div>
          {PANEL_REPLIES_ENABLED && (lead.channel === 'telegram' || lead.channel === 'whatsapp') ? (
            <div className="border-t p-4">
              {canSendFromPanel(lead) ? (
                <div className="space-y-3">
                  <Textarea
                    value={reply}
                    onChange={(event) => setReply(event.target.value)}
                    placeholder={t('lead.replyPlaceholder')}
                    maxLength={4000}
                  />
                  <Button
                    disabled={!reply.trim() || sending}
                    onClick={async () => {
                      const text = reply.trim()
                      if (!text) return
                      setSending(true)
                      try {
                        await repository.sendLeadMessage(lead, text, user)
                        setReply('')
                        await load(true)
                        toast.success(t('lead.replySent'))
                      } catch {
                        toast.error(t('lead.replySendFailed'))
                      } finally {
                        setSending(false)
                      }
                    }}
                  >
                    {t('lead.sendReply')}
                  </Button>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">{t('lead.replyUnavailable')}</p>
              )}
            </div>
          ) : null}
        </section>

        <div className="min-w-0 lg:hidden">{notesPanel}</div>
        <div className="min-w-0 lg:hidden">{historyPanel}</div>
      </div>
    </div>
  )
}
