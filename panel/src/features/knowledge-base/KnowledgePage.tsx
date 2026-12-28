import {useEffect, useMemo, useState} from 'react'
import {useForm} from 'react-hook-form'
import {useTranslation} from 'react-i18next'
import {toast} from 'sonner'
import {useAuth} from '@/hooks/useAuth'
import {EmptyState, PageError} from '@/components/shared/PageState'
import {AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogTitle} from '@/components/ui/alert-dialog'
import {Badge} from '@/components/ui/badge'
import {Button} from '@/components/ui/button'
import {Checkbox} from '@/components/ui/checkbox'
import {Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle} from '@/components/ui/dialog'
import {Input} from '@/components/ui/input'
import {Label} from '@/components/ui/label'
import {Select, SelectContent, SelectItem, SelectTrigger, SelectValue} from '@/components/ui/select'
import {Textarea} from '@/components/ui/textarea'
import {useLocale} from '@/hooks/useLocale'
import {useWorkspace} from '@/hooks/useWorkspace'
import {endOfLocalDay, formatDate, isKnowledgeExpired} from '@/lib/format'
import type {KnowledgeCategory, KnowledgeEntry, LocaleCode} from '@/types/models'

const CATEGORIES: KnowledgeCategory[] = ['company', 'courses', 'pricing', 'promotions', 'schedule', 'faq', 'contacts', 'rules', 'other']

function plainPreview(text: string) {
  return text
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .replace(/(^|[\s(])[*_]([^*_\n]+)[*_](?=$|[\s).,;:!?])/gm, '$1$2')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^>\s?/gm, '')
    .replace(/`([^`]+)`/g, '$1')
}

function previewWords(text: string, limit: number) {
  const words = plainPreview(text).trim().split(/\s+/).filter(Boolean)
  if (words.length <= limit) return plainPreview(text).trim()
  return `${words.slice(0, limit).join(' ')}...`
}

function countForm(count: number, locale: LocaleCode): 'One' | 'Few' | 'Many' {
  if (locale !== 'ru') return count === 1 ? 'One' : 'Many'
  const mod100 = count % 100
  const mod10 = mod100 % 10
  if (mod100 > 10 && mod100 < 20) return 'Many'
  if (mod10 === 1) return 'One'
  if (mod10 >= 2 && mod10 <= 4) return 'Few'
  return 'Many'
}

export function KnowledgePage() {
  const {t} = useTranslation()
  const locale = useLocale()
  const {user, repository} = useAuth()
  const {data, loading, error, reload, refresh} = useWorkspace()
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<KnowledgeCategory | 'all'>('all')
  const [editing, setEditing] = useState<KnowledgeEntry | null>(null)
  const [open, setOpen] = useState(false)
  const [pendingDelete, setPendingDelete] = useState<string | null>(null)
  const [selected, setSelected] = useState<string[]>([])
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const owner = user?.role === 'owner'
  const form = useForm({defaultValues: {title: '', content: '', category: 'company' as KnowledgeCategory, language: 'ru' as LocaleCode, validUntil: ''}})

  const rows = useMemo(() => {
    if (!data) return []
    const needle = query.trim().toLowerCase()
    return data.knowledge.filter((entry) => (category === 'all' || entry.category === category) && (!needle || `${entry.title} ${entry.content}`.toLowerCase().includes(needle)))
  }, [data, query, category])

  const selectedSet = useMemo(() => new Set(selected), [selected])
  const selectedEntries = useMemo(() => rows.filter((entry) => selectedSet.has(entry.id)), [rows, selectedSet])
  const selectedCount = selectedEntries.length
  const allVisibleSelected = rows.length > 0 && selectedCount === rows.length
  const someVisibleSelected = selectedCount > 0 && selectedCount < rows.length

  const changeFilter = <T,>(setter: (value: T) => void, value: T) => {
    setter(value)
    setSelected([])
  }

  const toggleEntry = (id: string, checked: boolean) => {
    setSelected((current) => (checked ? [...new Set([...current, id])] : current.filter((item) => item !== id)))
  }

  useEffect(() => {
    const live = new Set((data?.knowledge ?? []).map((entry) => entry.id))
    setSelected((current) => {
      const next = current.filter((id) => live.has(id))
      return next.length === current.length ? current : next
    })
  }, [data?.knowledge])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !confirmOpen && !pendingDelete) setSelected([])
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [confirmOpen, pendingDelete])

  if (loading) return null
  if (error || !data || !user) return <PageError onRetry={() => void reload()} />

  const startCreate = () => {
    form.reset({title: '', content: '', category: 'company', language: 'ru', validUntil: ''})
    setEditing(null)
    setOpen(true)
  }
  const startEdit = (entry: KnowledgeEntry) => {
    form.reset({title: entry.title, content: entry.content, category: entry.category, language: entry.language, validUntil: entry.validUntil?.slice(0, 10) ?? ''})
    setEditing(entry)
    setOpen(true)
  }

  const selectedLabel = t(`knowledge.selected${countForm(selectedCount, locale)}`, {count: selectedCount})
  const confirmTitle = t(`knowledge.confirmDelete${countForm(selectedCount, locale)}`, {count: selectedCount})
  const deletedLabel = (count: number) => t(`knowledge.deleted${countForm(count, locale)}`, {count})

  const deleteSelected = async () => {
    if (!repository || selectedCount === 0) return
    setDeleting(true)
    try {
      const result = await repository.deleteKnowledgeMany(selectedEntries.map((entry) => entry.id))
      await refresh()
      if (result.failed.length === 0) {
        setSelected([])
        setConfirmOpen(false)
        toast.success(deletedLabel(result.deleted.length))
        return
      }
      setSelected(result.failed)
      setConfirmOpen(false)
      toast.error(t('knowledge.deletePartial', {deleted: result.deleted.length, total: result.deleted.length + result.failed.length}))
    } catch {
      toast.error(t('common.forbidden'))
    } finally {
      setDeleting(false)
    }
  }

  const actionBar = owner && selectedCount > 0 ? (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-accent px-3 py-2">
      <p className="text-sm font-medium text-accent-foreground">{selectedLabel}</p>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" onClick={() => setSelected([])}>{t('knowledge.clearSelection')}</Button>
        <Button variant="destructive" size="sm" onClick={() => setConfirmOpen(true)}>{t('knowledge.deleteSelected')}</Button>
      </div>
    </div>
  ) : null

  return (
    <div className={`space-y-4 ${selectedCount > 0 ? 'pb-24 md:pb-0' : ''}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-lg font-semibold">{t('knowledge.title')}</h1>
        {owner ? <Button onClick={startCreate}>{t('knowledge.create')}</Button> : <p className="text-sm text-muted-foreground">{t('common.ownerOnly')}</p>}
      </div>
      <div className="grid gap-2 md:grid-cols-[1fr_220px]">
        <Input value={query} onChange={(event) => changeFilter(setQuery, event.target.value)} placeholder={t('knowledge.search')} aria-label={t('knowledge.search')} />
        <Select value={category} onValueChange={(value) => changeFilter(setCategory, value as KnowledgeCategory | 'all')}>
          <SelectTrigger aria-label={t('knowledge.category')}><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t('common.all')}</SelectItem>
            {CATEGORIES.map((item) => <SelectItem key={item} value={item}>{t(`knowledge.categories.${item}`)}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      {rows.length === 0 ? <EmptyState text={t('knowledge.empty')} /> : (
        <div className="space-y-2">
          <div className="hidden md:block">{actionBar}</div>
          {owner ? (
            <label className="flex items-center gap-2 px-1 text-sm text-muted-foreground">
              <Checkbox
                checked={someVisibleSelected ? 'indeterminate' : allVisibleSelected}
                onCheckedChange={(value) => setSelected(value === true ? rows.map((entry) => entry.id) : [])}
                aria-label={t('knowledge.selectAll')}
              />
              {t('knowledge.selectAll')}
            </label>
          ) : null}
          {rows.map((entry) => (
            <article key={entry.id} className={`rounded-lg border px-4 py-3 ${selectedSet.has(entry.id) ? 'border-primary/40 bg-accent/70' : ''}`}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  {owner ? (
                    <Checkbox
                      className="mt-1"
                      checked={selectedSet.has(entry.id)}
                      onCheckedChange={(value) => toggleEntry(entry.id, value === true)}
                      aria-label={t('knowledge.select')}
                    />
                  ) : null}
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate font-medium" title={plainPreview(entry.title)}>{previewWords(entry.title, 6)}</h2>
                    <p className="text-xs text-muted-foreground">{t(`knowledge.categories.${entry.category}`)} · {entry.language.toUpperCase()} · {formatDate(entry.updatedAt, locale)}</p>
                  </div>
                </div>
                <Badge variant={entry.active && !isKnowledgeExpired(entry.validUntil, data.organization.timezone) ? 'success' : 'outline'}>
                  {entry.active && !isKnowledgeExpired(entry.validUntil, data.organization.timezone) ? t('common.active') : t('common.inactive')}
                </Badge>
              </div>
              <p className={`mt-1 line-clamp-1 break-words text-sm text-muted-foreground ${owner ? 'pl-7' : ''}`} title={plainPreview(entry.content)}>{previewWords(entry.content, 10)}</p>
              <p className={`mt-1 text-xs text-muted-foreground ${owner ? 'pl-7' : ''}`}>{t('knowledge.author')}: {entry.updatedByName}</p>
              {owner ? (
                <div className="mt-2 flex flex-wrap gap-2 pl-7">
                  <Button size="sm" variant="outline" onClick={() => startEdit(entry)}>{t('common.edit')}</Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={async () => {
                      try {
                        await repository?.saveKnowledge({...entry, active: !entry.active, updatedAt: new Date().toISOString(), updatedBy: user.uid, updatedByName: user.displayName})
                        await refresh()
                      } catch {
                        toast.error(t('common.saveFailed'))
                      }
                    }}
                  >
                    {entry.active ? t('knowledge.deactivate') : t('knowledge.activate')}
                  </Button>
                  <Button size="sm" variant="destructive" onClick={() => setPendingDelete(entry.id)}>{t('common.delete')}</Button>
                </div>
              ) : null}
            </article>
          ))}
        </div>
      )}
      {owner && selectedCount > 0 ? (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 p-3 backdrop-blur md:hidden">
          {actionBar}
        </div>
      ) : null}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? t('knowledge.edit') : t('knowledge.create')}</DialogTitle>
            <DialogDescription className="sr-only">{t('knowledge.dialogDescription')}</DialogDescription>
          </DialogHeader>
          <form
            className="space-y-3"
            onSubmit={form.handleSubmit(async (values) => {
              const title = values.title.trim()
              const content = values.content.trim()
              if (!title || !content) {
                toast.error(t('knowledge.requiredFields'))
                return
              }
              const now = new Date().toISOString()
              try {
                await repository?.saveKnowledge({
                  id: editing?.id ?? `kb-${Date.now()}`,
                  title,
                  content,
                  category: values.category,
                  language: values.language,
                  active: editing?.active ?? true,
                  validUntil: values.validUntil ? endOfLocalDay(values.validUntil) : null,
                  createdAt: editing?.createdAt ?? now,
                  updatedAt: now,
                  updatedBy: user.uid,
                  updatedByName: user.displayName,
                })
                setOpen(false)
                await refresh()
                toast.success(t('common.saved'))
              } catch {
                toast.error(t('common.saveFailed'))
              }
            })}
          >
            <div className="space-y-1"><Label htmlFor="knowledge-title">{t('knowledge.heading')}</Label><Input id="knowledge-title" required {...form.register('title')} /></div>
            <div className="space-y-1"><Label htmlFor="knowledge-content">{t('knowledge.content')}</Label><Textarea id="knowledge-content" required {...form.register('content')} /></div>
            <div className="space-y-1">
              <Label htmlFor="knowledge-category">{t('knowledge.category')}</Label>
              <Select value={form.watch('category')} onValueChange={(value) => form.setValue('category', value as KnowledgeCategory)}>
                <SelectTrigger id="knowledge-category"><SelectValue /></SelectTrigger>
                <SelectContent>{CATEGORIES.map((item) => <SelectItem key={item} value={item}>{t(`knowledge.categories.${item}`)}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="knowledge-language">{t('knowledge.entryLanguage')}</Label>
              <Select value={form.watch('language')} onValueChange={(value) => form.setValue('language', value as LocaleCode)}>
                <SelectTrigger id="knowledge-language"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="ru">RU</SelectItem>
                  <SelectItem value="kk">KZ</SelectItem>
                  <SelectItem value="en">EN</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1"><Label htmlFor="knowledge-valid-until">{t('knowledge.validUntil')}</Label><Input id="knowledge-valid-until" type="date" {...form.register('validUntil')} /></div>
            <Button type="submit">{t('common.save')}</Button>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!pendingDelete} onOpenChange={(next) => !next && setPendingDelete(null)}>
        <AlertDialogContent>
          <AlertDialogTitle>{t('common.confirmDeleteTitle')}</AlertDialogTitle>
          <AlertDialogDescription>{t('common.confirmDeleteBody')}</AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                try {
                  if (pendingDelete) {
                    await repository?.deleteKnowledge(pendingDelete)
                    setSelected((current) => current.filter((id) => id !== pendingDelete))
                  }
                  setPendingDelete(null)
                  await refresh()
                  toast.success(t('common.deleted'))
                } catch {
                  toast.error(t('common.saveFailed'))
                }
              }}
            >
              {t('common.delete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmOpen} onOpenChange={(next) => { if (!deleting) setConfirmOpen(next) }}>
        <AlertDialogContent>
          <AlertDialogTitle>{confirmTitle}</AlertDialogTitle>
          <AlertDialogDescription>
            {selectedCount <= 5 ? selectedEntries.map((entry) => entry.title).join(', ') : t('common.confirmDeleteBody')}
          </AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
            <Button variant="destructive" disabled={deleting} onClick={() => void deleteSelected()}>
              {t('knowledge.deleteSelected')}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
