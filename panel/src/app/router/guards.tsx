import {Navigate, Outlet, useLocation} from 'react-router-dom'
import {useTranslation} from 'react-i18next'
import {useAuth} from '@/hooks/useAuth'
import {useAllowedTabs} from '@/hooks/useAllowedTabs'
import {useWorkspace} from '@/hooks/useWorkspace'
import {Button} from '@/components/ui/button'
import {firstAllowedPath, sectionForPath} from '@/lib/access'

export function RequireAuth() {
  const {status, signOutUser} = useAuth()
  const location = useLocation()
  const {t} = useTranslation()

  if (status === 'loading') return null
  if (status === 'unprovisioned' || status === 'disabled') {
    return (
      <div className="mx-auto max-w-md p-8">
        <h1 className="text-lg font-semibold">{t(status === 'disabled' ? 'auth.disabledTitle' : 'auth.unprovisionedTitle')}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{t(status === 'disabled' ? 'auth.disabledBody' : 'auth.unprovisionedBody')}</p>
        <Button className="mt-4" variant="outline" onClick={() => void signOutUser()}>
          {t('header.signOut')}
        </Button>
      </div>
    )
  }
  if (status !== 'signedIn') return <Navigate to="/login" replace state={{from: location.pathname}} />
  return <Outlet />
}

export function RequireAccess() {
  const {signOutUser} = useAuth()
  const {loading} = useWorkspace()
  const tabs = useAllowedTabs()
  const location = useLocation()
  const {t} = useTranslation()

  if (loading) return null

  if (tabs.length === 0) {
    return (
      <div className="mx-auto max-w-md p-8">
        <h1 className="text-lg font-semibold">{t('auth.noAccessTitle')}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{t('auth.noAccessBody')}</p>
        <Button className="mt-4" variant="outline" onClick={() => void signOutUser()}>
          {t('header.signOut')}
        </Button>
      </div>
    )
  }

  const section = sectionForPath(location.pathname)
  const home = firstAllowedPath(tabs) ?? '/settings'
  if (section && section !== 'settings' && !tabs.includes(section)) return <Navigate to={home} replace />
  if (location.pathname === '/' ) return <Navigate to={home} replace />
  return <Outlet />
}

export function HomeRedirect() {
  const {status} = useAuth()
  const tabs = useAllowedTabs()
  const {loading} = useWorkspace()
  if (status !== 'signedIn') return <Navigate to="/login" replace />
  if (loading) return null
  return <Navigate to={firstAllowedPath(tabs) ?? '/settings'} replace />
}
