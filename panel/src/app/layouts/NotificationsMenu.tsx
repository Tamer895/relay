import {Bell, X} from 'lucide-react'
import {useState} from 'react'
import {useTranslation} from 'react-i18next'
import {useNavigate} from 'react-router-dom'
import {toast} from 'sonner'
import {useAuth} from '@/hooks/useAuth'
import {useLocale} from '@/hooks/useLocale'
import {useWorkspace} from '@/hooks/useWorkspace'
import {AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogTitle} from '@/components/ui/alert-dialog'
import {Button} from '@/components/ui/button'
import {DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger} from '@/components/ui/dropdown-menu'
import {formatDateTime} from '@/lib/format'
import {cn} from '@/lib/utils'

export function NotificationsMenu() {
  const {t} = useTranslation()
  const locale = useLocale()
  const {repository} = useAuth()
  const {data, refresh} = useWorkspace()
  const navigate = useNavigate()
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [clearing, setClearing] = useState(false)
  const notifications = (data?.notifications ?? []).filter((item) => item.kind !== 'new_lead' || data?.notificationPrefs.newLeads !== false)
  const unread = notifications.filter((item) => !item.read).length

  const run = async (action: () => Promise<void>, success?: string) => {
    try {
      await action()
      await refresh()
      if (success) toast.success(success)
    } catch {
      toast.error(t('common.forbidden'))
    }
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className="relative" aria-label={t('header.notifications')}>
            <Bell className="size-4" />
            {unread > 0 ? <span className="absolute right-2 top-2 size-1.5 rounded-full bg-primary" /> : null}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-80 p-1">
          <div className="flex items-center justify-between gap-2 px-1">
            <DropdownMenuLabel className="px-1">{t('header.notifications')}</DropdownMenuLabel>
            {notifications.length > 0 ? (
              <Button
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs text-muted-foreground"
                disabled={clearing}
                onClick={() => setConfirmOpen(true)}
              >
                {t('header.clearNotifications')}
              </Button>
            ) : null}
          </div>
          <DropdownMenuSeparator />
          {notifications.length === 0 ? <p className="px-2 py-3 text-sm text-muted-foreground">{t('header.emptyNotifications')}</p> : null}
          <div className="max-h-80 overflow-y-auto">
            {notifications.map((item) => (
              <DropdownMenuItem
                key={item.id}
                className="items-start gap-2 py-2"
                onSelect={() => {
                  if (!item.read && repository) void run(() => repository.markNotificationRead(item.id))
                  if (item.leadId) navigate(`/leads/${item.leadId}`)
                }}
              >
                <span className={cn('mt-1.5 size-1.5 shrink-0 rounded-full', item.read ? 'bg-transparent' : 'bg-primary')} aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className={cn('block truncate', item.read ? 'text-muted-foreground' : 'font-medium')}>{t(item.titleKey)}</span>
                  <span className="mt-0.5 block truncate text-xs text-muted-foreground">{t(item.bodyKey)}</span>
                  <span className="mt-0.5 block text-[11px] text-muted-foreground">{formatDateTime(item.createdAt, locale)}</span>
                </span>
                <button
                  type="button"
                  className="mt-0.5 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                  aria-label={t('header.dismissNotification')}
                  onPointerDown={(event) => event.preventDefault()}
                  onClick={(event) => {
                    event.preventDefault()
                    event.stopPropagation()
                    if (repository) void run(() => repository.dismissNotification(item.id))
                  }}
                >
                  <X className="size-3.5" />
                </button>
              </DropdownMenuItem>
            ))}
          </div>
        </DropdownMenuContent>
      </DropdownMenu>

      <AlertDialog open={confirmOpen} onOpenChange={(open) => { if (!clearing) setConfirmOpen(open) }}>
        <AlertDialogContent>
          <AlertDialogTitle>{t('header.clearNotificationsTitle')}</AlertDialogTitle>
          <AlertDialogDescription>{t('header.clearNotificationsBody')}</AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setClearing(true)
                void run(async () => {
                  if (!repository) throw new Error('forbidden')
                  await repository.clearNotifications()
                }, t('header.clearedNotifications')).finally(() => {
                  setClearing(false)
                  setConfirmOpen(false)
                })
              }}
            >
              {t('header.clearNotifications')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
