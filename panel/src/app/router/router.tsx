import {lazy, Suspense, useEffect, type ReactNode} from 'react'
import {useTranslation} from 'react-i18next'
import {BrowserRouter, Route, Routes, useLocation, useParams} from 'react-router-dom'
import {AppLayout} from '@/app/layouts/AppLayout'
import {LoginPage} from '@/features/auth/LoginPage'
import {ResetPasswordPage} from '@/features/auth/ResetPasswordPage'
import {LeadDetailPage} from '@/features/leads/LeadDetailPage'
import {LeadsPage} from '@/features/leads/LeadsPage'
import {useBusy} from '@/hooks/useBusy'
import {HomeRedirect, RequireAccess, RequireAuth} from './guards'

const AssistantsPage = lazy(() => import('@/features/assistants/AssistantsPage').then((module) => ({default: module.AssistantsPage})))
const AssistantSettingsPage = lazy(() => import('@/features/assistants/AssistantSettingsPage').then((module) => ({default: module.AssistantSettingsPage})))
const AssistantChannelPage = lazy(() => import('@/features/assistants/AssistantChannelPage').then((module) => ({default: module.AssistantChannelPage})))
const KnowledgePage = lazy(() => import('@/features/knowledge-base/KnowledgePage').then((module) => ({default: module.KnowledgePage})))
const SettingsPage = lazy(() => import('@/features/settings/SettingsPage').then((module) => ({default: module.SettingsPage})))

function LeadDetailRoute() {
  const {leadId} = useParams()
  return <LeadDetailPage key={leadId} />
}

function LazyFallback() {
  const {begin, end} = useBusy()
  useEffect(() => {
    begin()
    return () => end()
  }, [begin, end])
  return null
}

function LazyPage({children}: {children: ReactNode}) {
  return <Suspense fallback={<LazyFallback />}>{children}</Suspense>
}

function AuthDocumentTitle() {
  const {t, i18n} = useTranslation()
  const {pathname} = useLocation()
  useEffect(() => {
    if (pathname === '/login') document.title = `${t('auth.title')} · ${t('app.name')}`
    if (pathname === '/reset-password') document.title = `${t('auth.resetTitle')} · ${t('app.name')}`
  }, [pathname, t, i18n.language])
  return null
}

export function AppRouter() {
  return (
    <BrowserRouter>
      <AuthDocumentTitle />
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route element={<RequireAuth />}>
          <Route element={<RequireAccess />}>
          <Route element={<AppLayout />}>
            <Route index element={<HomeRedirect />} />
            <Route path="leads" element={<LeadsPage />} />
            <Route path="leads/:leadId" element={<LeadDetailRoute />} />
            <Route path="assistants" element={<LazyPage><AssistantsPage /></LazyPage>} />
            <Route path="assistants/settings" element={<LazyPage><AssistantSettingsPage /></LazyPage>} />
            <Route path="assistants/:channel" element={<LazyPage><AssistantChannelPage /></LazyPage>} />
            <Route path="knowledge" element={<LazyPage><KnowledgePage /></LazyPage>} />
            <Route path="settings" element={<LazyPage><SettingsPage /></LazyPage>} />
          </Route>
          </Route>
        </Route>
        <Route path="*" element={<HomeRedirect />} />
      </Routes>
    </BrowserRouter>
  )
}
