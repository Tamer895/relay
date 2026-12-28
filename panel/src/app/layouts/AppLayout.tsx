import {ArrowLeft, BookOpen, Menu, MessageSquare, PanelLeft, Settings, Users} from 'lucide-react'
import {useEffect, useMemo, useState} from 'react'
import {useTranslation} from 'react-i18next'
import {toast} from 'sonner'
import {Link, NavLink, Outlet, useLocation, useNavigate} from 'react-router-dom'
import {useAuth} from '@/hooks/useAuth'
import {useTheme} from '@/hooks/useTheme'
import {Avatar} from '@/components/ui/avatar'
import {Button} from '@/components/ui/button'
import {DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger} from '@/components/ui/dropdown-menu'
import {Sheet, SheetContent, SheetTitle} from '@/components/ui/sheet'
import {LOCALES, NOTIFICATIONS_ENABLED} from '@/constants'
import {useWorkspace} from '@/hooks/useWorkspace'
import {useAllowedTabs} from '@/hooks/useAllowedTabs'
import {cn} from '@/lib/utils'
import {dataMode} from '@/services/firebase/client'
import type {LocaleCode, ThemePreference} from '@/types/models'
import i18n from '@/lib/i18n'
import {NotificationsMenu} from './NotificationsMenu'

const NAV = [
  {to: '/leads', key: 'leads', icon: Users},
  {to: '/assistants', key: 'assistants', icon: MessageSquare},
  {to: '/knowledge', key: 'knowledge', icon: BookOpen},
  {to: '/settings', key: 'settings', icon: Settings},
] as const

function NavItems({collapsed, onNavigate}: {collapsed: boolean; onNavigate?: () => void}) {
  const {t} = useTranslation()
  const {data} = useWorkspace()
  const tabs = useAllowedTabs()
  const fresh = data?.leads.filter((lead) => lead.status === 'new' || lead.needsManager).length ?? 0
  return (
    <nav className="flex flex-1 flex-col gap-1" aria-label={t('nav.main')}>
      {NAV.filter((item) => tabs.includes(item.key)).map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          onClick={onNavigate}
          className={({isActive}) => cn('flex items-center gap-2 rounded-md px-2 py-2 text-sm text-muted-foreground hover:bg-sidebar-accent hover:text-foreground', isActive && 'bg-sidebar-accent text-foreground')}
        >
          <item.icon className="size-4 shrink-0" />
          {!collapsed ? <span className="flex-1">{t(`nav.${item.key}`)}</span> : <span className="sr-only">{t(`nav.${item.key}`)}</span>}
          {!collapsed && item.key === 'leads' && fresh > 0 ? <span className="rounded-md bg-primary px-1.5 text-[11px] text-primary-foreground">{fresh}</span> : null}
        </NavLink>
      ))}
    </nav>
  )
}

export function AppLayout() {
  const {t} = useTranslation()
  const {user, signOutUser, repository, refreshProfile} = useAuth()
  const {data, offline} = useWorkspace()
  const {theme, setTheme} = useTheme()
  const location = useLocation()
  const navigate = useNavigate()
  const [collapsed, setCollapsed] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const titleKey = NAV.find((item) => location.pathname.startsWith(item.to))?.key ?? 'leads'

  const crumbs = useMemo(() => {
    if (location.pathname.startsWith('/leads/') && location.pathname !== '/leads') return [t('nav.leads'), t('lead.title')]
    if (location.pathname === '/assistants/settings') return [t('nav.assistants'), t('assistants.shared')]
    if (location.pathname.startsWith('/assistants/') && location.pathname !== '/assistants') {
      const channel = location.pathname.split('/')[2]
      const channelName = channel === 'instagram' || channel === 'telegram' || channel === 'whatsapp' ? t(`channel.${channel}`) : t('assistants.channelState')
      return [t('nav.assistants'), channelName]
    }
    return [t(`nav.${titleKey}`)]
  }, [location.pathname, t, titleKey])

  const pageTitle = crumbs.length > 1 ? crumbs[crumbs.length - 1] : crumbs[0]
  const backTo = location.pathname.startsWith('/leads/') && location.pathname !== '/leads'
    ? '/leads'
    : location.pathname.startsWith('/assistants/') && location.pathname !== '/assistants'
      ? '/assistants'
      : null
  useEffect(() => {
    document.title = `${pageTitle} · ${t('app.name')}`
  }, [pageTitle, t])

  return (
    <div className="flex min-h-screen bg-background">
      <aside className={cn('sticky top-0 hidden h-screen shrink-0 flex-col border-r bg-sidebar p-3 md:flex', collapsed ? 'w-16' : 'w-60')}>
        <div className={cn('mb-4', collapsed ? 'flex justify-center' : 'min-w-0 px-1')}>
          {collapsed ? (
            <div className="flex items-center justify-center overflow-hidden">
              <img src="/relay-mark.png" alt="Relay" className="size-9 scale-140" />
            </div>
          ) : (
            <>
              <img src="/relay-logo.png" alt="Relay" className="h-7 w-auto max-w-full" />
              <p className="mt-1 truncate text-xs text-muted-foreground">{data?.organization.name}</p>
            </>
          )}
        </div>
        <NavItems collapsed={collapsed} />
        <Button variant="ghost" size="sm" className="mt-2 justify-start" onClick={() => setCollapsed((value) => !value)} aria-label={collapsed ? t('nav.expand') : t('nav.collapse')}>
          <PanelLeft className="size-4" />
          {!collapsed ? t('nav.collapse') : null}
        </Button>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b bg-background px-3 md:px-5">
          <Button variant="ghost" size="icon" className="md:hidden" aria-label={t('nav.openMenu')} onClick={() => setMenuOpen(true)}>
            <Menu className="size-4" />
          </Button>
          {backTo ? (
            <Button variant="ghost" size="icon" asChild>
              <Link to={backTo} aria-label={t('common.back')}>
                <ArrowLeft className="size-4" />
              </Link>
            </Button>
          ) : null}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{crumbs.join(' / ')}</p>
          </div>
          {NOTIFICATIONS_ENABLED ? <NotificationsMenu /> : null}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="sm" aria-label={t('header.language')}>
                {LOCALES.find((item) => item.code === i18n.language)?.label ?? 'RU'}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {LOCALES.map((item) => (
                <DropdownMenuItem
                  key={item.code}
                  onSelect={() => {
                    const locale = item.code as LocaleCode
                    const previous = i18n.language as LocaleCode
                    void i18n.changeLanguage(locale)
                    refreshProfile({locale})
                    void repository?.updateProfile({locale}).catch(() => {
                      void i18n.changeLanguage(previous)
                      refreshProfile({locale: previous})
                      toast.error(t('common.saveFailed'))
                    })
                  }}
                >
                  {item.label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="sm" aria-label={t('header.theme')}>
                {t(`theme.${theme}`)}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {(['light', 'dark', 'system'] as ThemePreference[]).map((item) => (
                <DropdownMenuItem
                  key={item}
                  onSelect={() => {
                    const previous = theme
                    setTheme(item)
                    refreshProfile({theme: item})
                    void repository?.updateProfile({theme: item}).catch(() => {
                      setTheme(previous)
                      refreshProfile({theme: previous})
                      toast.error(t('common.saveFailed'))
                    })
                  }}
                >
                  {t(`theme.${item}`)}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" className="rounded-full" aria-label={t('header.profile')}>
                <Avatar name={user?.displayName ?? ''} src={user?.photoUrl} />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuLabel>{user?.displayName}</DropdownMenuLabel>
              <DropdownMenuItem onSelect={() => navigate('/settings')}>{t('header.profile')}</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => void signOutUser()}>{t('header.signOut')}</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </header>
        {dataMode === 'demo' ? <p className="border-b bg-muted px-4 py-2 text-xs text-muted-foreground">{t('common.demoBanner')}</p> : null}
        {offline ? <p className="border-b px-4 py-2 text-xs text-warning">{t('common.offline')}</p> : null}
        <main className="min-w-0 flex-1 p-4 md:p-6">
          <Outlet />
        </main>
      </div>

      <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
        <SheetContent>
          <SheetTitle className="mb-4">
            <img src="/relay-logo.png" alt="Relay" className="h-7 w-auto" />
            {data?.organization.name ? <span className="mt-1 block truncate text-xs font-normal text-muted-foreground">{data.organization.name}</span> : null}
          </SheetTitle>
          <NavItems collapsed={false} onNavigate={() => setMenuOpen(false)} />
        </SheetContent>
      </Sheet>
    </div>
  )
}
