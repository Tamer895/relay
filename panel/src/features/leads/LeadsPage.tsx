import {flexRender, getCoreRowModel, getPaginationRowModel, getSortedRowModel, useReactTable, type ColumnDef, type SortingState} from '@tanstack/react-table'
import {useCallback, useEffect, useMemo, useState} from 'react'
import {useTranslation} from 'react-i18next'
import {Link} from 'react-router-dom'
import {toast} from 'sonner'
import {useAuth} from '@/hooks/useAuth'
import {useBusy} from '@/hooks/useBusy'
import {EmptyState, PageError} from '@/components/shared/PageState'
import {StatusBadge} from '@/components/shared/StatusBadge'
import {AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogTitle} from '@/components/ui/alert-dialog'
import {Button} from '@/components/ui/button'
import {Checkbox} from '@/components/ui/checkbox'
import {Input} from '@/components/ui/input'
import {Select, SelectContent, SelectItem, SelectTrigger, SelectValue} from '@/components/ui/select'
import {Table, TableBody, TableCell, TableHead, TableHeader, TableRow} from '@/components/ui/table'
import {Tabs, TabsList, TabsTrigger} from '@/components/ui/tabs'
import {CHANNELS, LEAD_STATUSES} from '@/constants'
import {isOverdue} from '@/features/analytics/metrics'
import {isManagerFollowUp} from '@/lib/leadAttention'
import {useLocale} from '@/hooks/useLocale'
import {useWorkspace} from '@/hooks/useWorkspace'
import {downloadCsv, leadsToCsv} from '@/lib/csv'
import {formatDate} from '@/lib/format'
import type {Channel, Lead, LeadStatus, LocaleCode} from '@/types/models'
import type {PaginationState} from '@tanstack/react-table'
import {prefetchLeadDetail, removeLeadCache} from './leadDetailCache'
import {readLeadsListState, writeLeadsListState} from './leadsListState'

function countForm(count: number, locale: LocaleCode): 'One' | 'Few' | 'Many' {
  if (locale !== 'ru') return count === 1 ? 'One' : 'Many'
  const mod100 = count % 100
  const mod10 = mod100 % 10
  if (mod100 > 10 && mod100 < 20) return 'Many'
  if (mod10 === 1) return 'One'
  if (mod10 >= 2 && mod10 <= 4) return 'Few'
  return 'Many'
}

export function LeadsPage() {
  const {t} = useTranslation()
  const locale = useLocale()
  const {repository} = useAuth()
  const {data, loading, error, reload} = useWorkspace()
  const [saved] = useState(() => readLeadsListState(repository))
  const [selected, setSelected] = useState<string[]>([])
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [status, setStatus] = useState<LeadStatus | 'all'>(saved.status)
  const [channel, setChannel] = useState<Channel | 'all'>(saved.channel)
  const [assignee, setAssignee] = useState(saved.assignee)
  const [from, setFrom] = useState(saved.from)
  const [query, setQuery] = useState(saved.query)
  const [sorting, setSorting] = useState<SortingState>(saved.sorting)
  const [pagination, setPagination] = useState<PaginationState>(saved.pagination)

  useEffect(() => {
    writeLeadsListState(repository, {status, channel, assignee, from, query, sorting, pagination})
  }, [repository, status, channel, assignee, from, query, sorting, pagination])

  const {withoutBusy} = useBusy()
  const prefetch = useCallback((lead: Lead) => {
    if (repository) prefetchLeadDetail(repository, lead, withoutBusy)
  }, [repository, withoutBusy])

  const rows = useMemo(() => {
    if (!data) return []
    const needle = query.trim().toLowerCase()
    return data.leads.filter((lead) => {
      if (status !== 'all' && lead.status !== status) return false
      if (channel !== 'all' && lead.channel !== channel) return false
      if (assignee === 'none' && lead.assigneeId) return false
      if (assignee !== 'all' && assignee !== 'none' && lead.assigneeId !== assignee) return false
      if (from && lead.createdAt.slice(0, 10) < from) return false
      if (!needle) return true
      return [lead.name, lead.phone, lead.messengerId, lead.telegramUsername].some((value) => value?.toLowerCase().includes(needle))
    }).sort((left, right) => Number(Boolean(right.needsManager)) - Number(Boolean(left.needsManager)) || right.createdAt.localeCompare(left.createdAt))
  }, [data, status, channel, assignee, from, query])

  const selectedSet = useMemo(() => new Set(selected), [selected])
  const selectedLeads = useMemo(() => rows.filter((lead) => selectedSet.has(lead.id)), [rows, selectedSet])
  const selectedCount = selectedLeads.length

  const changeFilter = <T,>(setter: (value: T) => void, value: T) => {
    setter(value)
    setSelected([])
  }

  const toggleLead = (id: string, checked: boolean) => {
    setSelected((current) => (checked ? [...new Set([...current, id])] : current.filter((item) => item !== id)))
  }

  useEffect(() => {
    const live = new Set((data?.leads ?? []).map((lead) => lead.id))
    setSelected((current) => {
      const next = current.filter((id) => live.has(id))
      return next.length === current.length ? current : next
    })
  }, [data?.leads])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !confirmOpen) setSelected([])
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [confirmOpen])

  const columns = useMemo<ColumnDef<Lead>[]>(
    () => [
      {
        id: 'select',
        enableSorting: false,
        header: () => null,
        cell: ({row}) => (
          <Checkbox
            checked={selectedSet.has(row.original.id)}
            onCheckedChange={(value) => toggleLead(row.original.id, value === true)}
            aria-label={t('leads.select')}
            onClick={(event) => event.stopPropagation()}
          />
        ),
      },
      {accessorKey: 'name', header: t('leads.name'), cell: ({row}) => (
        <span className="inline-flex flex-wrap items-center gap-2">
          <Link
            className="font-medium hover:underline"
            to={`/leads/${row.original.id}`}
            onMouseEnter={() => prefetch(row.original)}
            onFocus={() => prefetch(row.original)}
            onTouchStart={() => prefetch(row.original)}
          >{row.original.name}</Link>
          {row.original.needsManager ? <span className={`rounded-md px-1.5 py-0.5 text-[11px] font-medium ${isManagerFollowUp(row.original.status, row.original.needsManager) ? 'bg-primary/15 text-primary' : 'bg-warning/15 text-warning'}`}>{t('leads.needsManager')}</span> : null}
        </span>
      )},
      {accessorKey: 'channel', header: t('leads.channel'), cell: ({row}) => t(`channel.${row.original.channel}`)},
      {accessorKey: 'status', header: t('leads.status'), cell: ({row}) => (
        <span className="inline-flex items-center gap-2">
          <StatusBadge status={row.original.status} needsManager={row.original.needsManager} />
          {isOverdue(row.original) ? <span className="text-xs text-warning">{t('leads.overdue')}</span> : null}
        </span>
      )},
      {id: 'assignee', header: t('leads.assignee'), cell: ({row}) => data?.members.find((member) => member.uid === row.original.assigneeId)?.displayName ?? t('leads.unassigned')},
      {accessorKey: 'createdAt', header: t('leads.date'), cell: ({row}) => formatDate(row.original.createdAt, locale)},
    ],
    [data?.members, locale, prefetch, selectedSet, t],
  )

  const table = useReactTable({
    data: rows,
    columns,
    state: {sorting, pagination},
    onSortingChange: setSorting,
    onPaginationChange: setPagination,
    getRowId: (row) => row.id,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    autoResetPageIndex: false,
  })

  const pageCount = table.getPageCount()
  const pageIndex = table.getState().pagination.pageIndex
  useEffect(() => {
    if (data && pageIndex > 0 && pageIndex >= pageCount) table.setPageIndex(Math.max(0, pageCount - 1))
  }, [data, pageCount, pageIndex, table])

  const pageIds = table.getRowModel().rows.map((row) => row.original.id)
  const pageSelectedCount = pageIds.filter((id) => selectedSet.has(id)).length
  const pageChecked = pageIds.length > 0 && pageSelectedCount === pageIds.length
  const pageIndeterminate = pageSelectedCount > 0 && pageSelectedCount < pageIds.length
  const canSelectAllFiltered = pageChecked && rows.length > pageIds.length && selectedCount < rows.length

  const togglePage = (checked: boolean) => {
    setSelected((current) => {
      if (!checked) return current.filter((id) => !pageIds.includes(id))
      return [...new Set([...current, ...pageIds])]
    })
  }

  const selectedLabel = t(`leads.selected${countForm(selectedCount, locale)}`, {count: selectedCount})
  const confirmTitle = t(`leads.confirmDelete${countForm(selectedCount, locale)}`, {count: selectedCount})
  const deletedLabel = (count: number) => t(`leads.deleted${countForm(count, locale)}`, {count})

  const deleteSelected = async () => {
    if (!repository || selectedCount === 0) return
    setDeleting(true)
    try {
      const result = await repository.deleteLeads(selectedLeads.map((lead) => lead.id))
      for (const id of result.deleted) removeLeadCache(repository, id)
      if (result.failed.length === 0) {
        setSelected([])
        setConfirmOpen(false)
        toast.success(deletedLabel(result.deleted.length))
        return
      }
      setSelected(result.failed)
      setConfirmOpen(false)
      toast.error(t('leads.deletePartial', {deleted: result.deleted.length, total: result.deleted.length + result.failed.length}))
    } catch {
      toast.error(t('common.forbidden'))
    } finally {
      setDeleting(false)
    }
  }

  if (loading) return null
  if (error || !data) return <PageError onRetry={() => void reload()} />

  const actionBar = selectedCount > 0 ? (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-accent px-3 py-2">
      <p className="text-sm font-medium text-accent-foreground">{selectedLabel}</p>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" onClick={() => setSelected([])}>{t('leads.clearSelection')}</Button>
        <Button variant="destructive" size="sm" onClick={() => setConfirmOpen(true)}>{t('leads.deleteSelected')}</Button>
      </div>
    </div>
  ) : null

  return (
    <div className={`space-y-4 ${selectedCount > 0 ? 'pb-24 md:pb-0' : ''}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-lg font-semibold">{t('leads.title')}</h1>
        <Button
          variant="outline"
          onClick={() => {
            downloadCsv('leads.csv', leadsToCsv(rows, data.members))
            toast.success(t('leads.exported'))
          }}
        >
          {t('common.exportCsv')}
        </Button>
      </div>
      <Tabs value={status} onValueChange={(value) => changeFilter(setStatus, value as LeadStatus | 'all')}>
        <TabsList className="h-auto flex-wrap">
          <TabsTrigger value="all">{t('common.all')}</TabsTrigger>
          {LEAD_STATUSES.map((item) => (
            <TabsTrigger key={item} value={item}>{t(`status.${item}`)}</TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      <div className="grid items-end gap-2 md:grid-cols-4">
        <div className="grid min-w-0 gap-1">
          <label htmlFor="leads-search" className="text-xs text-muted-foreground">{t('leads.search')}</label>
          <Input id="leads-search" value={query} onChange={(event) => changeFilter(setQuery, event.target.value)} placeholder={t('leads.search')} />
        </div>
        <div className="grid min-w-0 gap-1">
          <label htmlFor="leads-channel" className="text-xs text-muted-foreground">{t('leads.channel')}</label>
          <Select value={channel} onValueChange={(value) => changeFilter(setChannel, value as Channel | 'all')}>
            <SelectTrigger id="leads-channel"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t('common.all')}</SelectItem>
              {CHANNELS.map((item) => <SelectItem key={item} value={item}>{t(`channel.${item}`)}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="grid min-w-0 gap-1">
          <label htmlFor="leads-assignee" className="text-xs text-muted-foreground">{t('leads.assignee')}</label>
          <Select value={assignee} onValueChange={(value) => changeFilter(setAssignee, value)}>
            <SelectTrigger id="leads-assignee"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t('common.all')}</SelectItem>
              <SelectItem value="none">{t('leads.unassigned')}</SelectItem>
              {data.members.map((member) => <SelectItem key={member.uid} value={member.uid}>{member.displayName}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="grid min-w-0 gap-1">
          <label htmlFor="leads-from" className="text-xs text-muted-foreground">{t('period.from')}</label>
          <Input id="leads-from" type="date" value={from} onChange={(event) => changeFilter(setFrom, event.target.value)} className="min-w-0" />
        </div>
      </div>
      {rows.length === 0 ? <EmptyState text={t('leads.empty')} /> : (
        <>
          <div className="hidden md:block">{actionBar}</div>
          <div className="hidden rounded-lg border md:block">
            <Table>
              <TableHeader>
                {table.getHeaderGroups().map((group) => (
                  <TableRow key={group.id}>
                    {group.headers.map((header) => (
                      <TableHead key={header.id} className={header.column.id === 'select' ? 'w-10' : undefined}>
                        {header.column.id === 'select' ? (
                          <Checkbox
                            checked={pageIndeterminate ? 'indeterminate' : pageChecked}
                            onCheckedChange={(value) => togglePage(value === true)}
                            aria-label={t('leads.selectPage')}
                          />
                        ) : header.column.getCanSort() ? (
                          <button type="button" onClick={header.column.getToggleSortingHandler()}>
                            {flexRender(header.column.columnDef.header, header.getContext())}
                          </button>
                        ) : (
                          flexRender(header.column.columnDef.header, header.getContext())
                        )}
                      </TableHead>
                    ))}
                  </TableRow>
                ))}
              </TableHeader>
              <TableBody>
                {table.getRowModel().rows.map((row) => (
                  <TableRow key={row.id} className={selectedSet.has(row.original.id) ? 'bg-accent/70 hover:bg-accent/70' : isManagerFollowUp(row.original.status, row.original.needsManager) ? 'bg-primary/10 hover:bg-primary/15' : row.original.needsManager ? 'bg-warning/10 hover:bg-warning/15' : undefined}>
                    {row.getVisibleCells().map((cell) => (
                      <TableCell key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <div className="space-y-2 md:hidden">
            <label className="flex items-center gap-2 px-1 text-sm text-muted-foreground">
              <Checkbox
                checked={pageIndeterminate ? 'indeterminate' : pageChecked}
                onCheckedChange={(value) => togglePage(value === true)}
                aria-label={t('leads.selectPage')}
              />
              {t('leads.selectPage')}
            </label>
            {table.getRowModel().rows.map((row) => (
              <div key={row.id} className={`rounded-lg border p-3 ${selectedSet.has(row.original.id) ? 'border-primary/40 bg-accent text-accent-foreground [&_.text-muted-foreground]:text-accent-foreground/75' : isManagerFollowUp(row.original.status, row.original.needsManager) ? 'border-primary/40 bg-primary/10' : row.original.needsManager ? 'border-warning/50 bg-warning/10' : ''}`}>
                <div className="flex items-start gap-3">
                  <Checkbox
                    className="mt-1"
                    checked={selectedSet.has(row.original.id)}
                    onCheckedChange={(value) => toggleLead(row.original.id, value === true)}
                    aria-label={t('leads.select')}
                  />
                  <Link
                    to={`/leads/${row.original.id}`}
                    className="block min-w-0 flex-1"
                    onMouseEnter={() => prefetch(row.original)}
                    onFocus={() => prefetch(row.original)}
                    onTouchStart={() => prefetch(row.original)}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">{row.original.name}</span>
                      <StatusBadge status={row.original.status} needsManager={row.original.needsManager} />
                    </div>
                    {row.original.needsManager ? <p className={`mt-1 text-xs font-medium ${isManagerFollowUp(row.original.status, row.original.needsManager) ? 'text-primary' : 'text-warning'}`}>{t('leads.needsManager')}</p> : null}
                    <p className="mt-1 text-xs text-muted-foreground">{t(`channel.${row.original.channel}`)} · {row.original.phone ?? (row.original.telegramUsername ? `@${row.original.telegramUsername.replace(/^@/, '')}` : t('common.missing'))}</p>
                  </Link>
                </div>
              </div>
            ))}
          </div>
          {canSelectAllFiltered ? (
            <button type="button" className="text-sm text-link hover:underline" onClick={() => setSelected(rows.map((lead) => lead.id))}>
              {t('leads.selectAllFiltered', {count: rows.length})}
            </button>
          ) : null}
          <div className="flex items-center justify-between">
            <p className="text-xs text-muted-foreground">{t('common.page', {page: table.getState().pagination.pageIndex + 1, total: table.getPageCount()})}</p>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" disabled={!table.getCanPreviousPage()} onClick={() => table.previousPage()}>{t('common.previous')}</Button>
              <Button variant="outline" size="sm" disabled={!table.getCanNextPage()} onClick={() => table.nextPage()}>{t('common.next')}</Button>
            </div>
          </div>
        </>
      )}
      {selectedCount > 0 ? (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 p-3 backdrop-blur md:hidden">
          {actionBar}
        </div>
      ) : null}
      <AlertDialog open={confirmOpen} onOpenChange={(open) => { if (!deleting) setConfirmOpen(open) }}>
        <AlertDialogContent>
          <AlertDialogTitle>{confirmTitle}</AlertDialogTitle>
          <AlertDialogDescription>
            {selectedCount <= 5 ? selectedLeads.map((lead) => lead.name).join(', ') : t('common.confirmDeleteBody')}
          </AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
            <Button variant="destructive" disabled={deleting} onClick={() => void deleteSelected()}>
              {t('leads.deleteSelected')}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
