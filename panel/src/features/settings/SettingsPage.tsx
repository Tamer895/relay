import {useEffect, useRef, useState} from 'react'
import {useTranslation} from 'react-i18next'
import {toast} from 'sonner'
import {useAuth} from '@/hooks/useAuth'
import {useTheme} from '@/hooks/useTheme'
import {PageError} from '@/components/shared/PageState'
import {Button} from '@/components/ui/button'
import {Card, CardContent, CardHeader, CardTitle} from '@/components/ui/card'
import {Checkbox} from '@/components/ui/checkbox'
import {Input} from '@/components/ui/input'
import {Label} from '@/components/ui/label'
import {Select, SelectContent, SelectItem, SelectTrigger, SelectValue} from '@/components/ui/select'
import {Switch} from '@/components/ui/switch'
import {Tabs, TabsContent, TabsList, TabsTrigger} from '@/components/ui/tabs'
import {Textarea} from '@/components/ui/textarea'
import {useWorkspace} from '@/hooks/useWorkspace'
import {useAllowedTabs} from '@/hooks/useAllowedTabs'
import i18n from '@/lib/i18n'
import {effectiveTabs, PANEL_TABS} from '@/lib/access'
import {NOTIFICATIONS_ENABLED} from '@/constants'
import type {LocaleCode, Member, NotificationPrefs, Organization, PanelTab, ThemePreference} from '@/types/models'

const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const

export function SettingsPage() {
  const {t} = useTranslation()
  const {user, repository, resetPassword, refreshProfile} = useAuth()
  const {theme, setTheme} = useTheme()
  const {data, loading, error, reload, refresh} = useWorkspace()
  const [name, setName] = useState(user?.displayName ?? '')
  const [savingProfile, setSavingProfile] = useState(false)
  const [savingOrg, setSavingOrg] = useState(false)
  const [resetting, setResetting] = useState(false)
  const [org, setOrg] = useState<Organization | null>(null)
  const [prefs, setPrefs] = useState<NotificationPrefs | null>(null)
  const orgHydrated = useRef(false)
  const prefsHydrated = useRef(false)
  const owner = user?.role === 'owner'
  const allowedTabs = useAllowedTabs()
  const settingsOpen = allowedTabs.includes('settings')
  const [managerName, setManagerName] = useState('')
  const [managerEmail, setManagerEmail] = useState('')
  const [managerPassword, setManagerPassword] = useState('')
  const [managerTabs, setManagerTabs] = useState<PanelTab[]>([...PANEL_TABS])
  const [creating, setCreating] = useState(false)
  const [savingTabs, setSavingTabs] = useState<string | null>(null)

  useEffect(() => {
    if (!data) return
    if (!orgHydrated.current) {
      setOrg(data.organization)
      orgHydrated.current = true
    }
    if (!prefsHydrated.current) {
      setPrefs(data.notificationPrefs)
      prefsHydrated.current = true
    }
  }, [data])

  if (loading) return null
  if (error || !data || !user || !org || (NOTIFICATIONS_ENABLED && !prefs)) return <PageError onRetry={() => void reload()} />

  const toggleTab = (current: PanelTab[], tab: PanelTab, checked: boolean) => {
    const next = checked ? PANEL_TABS.filter((item) => item === tab || current.includes(item)) : current.filter((item) => item !== tab)
    return next
  }

  return (
    <div className="space-y-4">
      <h1 className="text-lg font-semibold">{t(settingsOpen ? 'settings.title' : 'settings.profile')}</h1>
      <Tabs defaultValue="profile">
        <TabsList className="h-auto flex-wrap">
          <TabsTrigger value="profile">{t('settings.profile')}</TabsTrigger>
          {settingsOpen ? <TabsTrigger value="organization">{t('settings.organization')}</TabsTrigger> : null}
          {settingsOpen && NOTIFICATIONS_ENABLED ? <TabsTrigger value="notifications">{t('settings.notifications')}</TabsTrigger> : null}
          {settingsOpen && owner ? <TabsTrigger value="team">{t('settings.team')}</TabsTrigger> : null}
        </TabsList>
        <TabsContent value="profile">
          <Card>
            <CardContent className="space-y-3 pt-4">
              <div className="space-y-1"><Label htmlFor="profile-name">{t('settings.name')}</Label><Input id="profile-name" value={name} onChange={(event) => setName(event.target.value)} /></div>
              <div className="space-y-1"><Label htmlFor="profile-email">{t('settings.email')}</Label><Input id="profile-email" value={user.email} disabled /></div>
              <div className="space-y-1">
                <Label htmlFor="profile-language">{t('settings.language')}</Label>
                <Select
                  value={i18n.language}
                  onValueChange={(value) => {
                    const locale = value as LocaleCode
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
                  <SelectTrigger id="profile-language"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ru">RU</SelectItem>
                    <SelectItem value="kk">KZ</SelectItem>
                    <SelectItem value="en">EN</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="profile-theme">{t('settings.theme')}</Label>
                <Select
                  value={theme}
                  onValueChange={(value) => {
                    const next = value as ThemePreference
                    const previous = theme
                    setTheme(next)
                    refreshProfile({theme: next})
                    void repository?.updateProfile({theme: next}).catch(() => {
                      setTheme(previous)
                      refreshProfile({theme: previous})
                      toast.error(t('common.saveFailed'))
                    })
                  }}
                >
                  <SelectTrigger id="profile-theme"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="light">{t('theme.light')}</SelectItem>
                    <SelectItem value="dark">{t('theme.dark')}</SelectItem>
                    <SelectItem value="system">{t('theme.system')}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  disabled={savingProfile}
                  onClick={async () => {
                    const displayName = name.trim()
                    if (!displayName) {
                      toast.error(t('settings.nameRequired'))
                      return
                    }
                    setSavingProfile(true)
                    try {
                      await repository?.updateProfile({displayName, photoUrl: user.photoUrl, locale: (i18n.language as LocaleCode) || 'ru', theme})
                      setName(displayName)
                      refreshProfile({displayName})
                      toast.success(t('common.saved'))
                    } catch {
                      toast.error(t('common.saveFailed'))
                    } finally {
                      setSavingProfile(false)
                    }
                  }}
                >
                  {t('common.save')}
                </Button>
                <Button
                  variant="outline"
                  disabled={resetting}
                  onClick={async () => {
                    setResetting(true)
                    try {
                      await resetPassword(user.email)
                      toast.success(t('settings.resetSent'))
                    } catch {
                      toast.error(t('auth.resetFailed'))
                    } finally {
                      setResetting(false)
                    }
                  }}
                >
                  {t('settings.resetPassword')}
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
        {settingsOpen ? <TabsContent value="organization">
          <Card>
            <CardContent className="space-y-3 pt-4">
              {!owner ? <p className="text-sm text-muted-foreground">{t('common.ownerOnly')}</p> : null}
              <div className="space-y-1"><Label htmlFor="org-name">{t('settings.orgName')}</Label><Input id="org-name" disabled={!owner} value={org.name} onChange={(event) => setOrg({...org, name: event.target.value})} /></div>
              <div className="space-y-1"><Label htmlFor="org-description">{t('settings.description')}</Label><Textarea id="org-description" className="break-words" disabled={!owner} value={org.description} onChange={(event) => setOrg({...org, description: event.target.value})} /></div>
              <div className="space-y-1"><Label htmlFor="org-email">{t('settings.orgEmail')}</Label><Input id="org-email" disabled={!owner} value={org.email} onChange={(event) => setOrg({...org, email: event.target.value})} /></div>
              <div className="space-y-1"><Label htmlFor="org-phone">{t('settings.phone')}</Label><Input id="org-phone" disabled={!owner} value={org.phone} onChange={(event) => setOrg({...org, phone: event.target.value})} /></div>
              <div className="space-y-1"><Label htmlFor="org-timezone">{t('settings.timezone')}</Label><Input id="org-timezone" disabled={!owner} value={org.timezone} onChange={(event) => setOrg({...org, timezone: event.target.value})} /></div>
              <div className="space-y-2">
                <p className="text-sm font-medium">{t('settings.schedule')}</p>
                {DAYS.map((day) => (
                  <div key={day} className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,6rem)_minmax(0,6rem)] items-center gap-2 text-sm">
                    <span className="min-w-0 break-words">{t(`settings.days.${day}`)}</span>
                    <label className="flex items-center gap-1"><Switch disabled={!owner} aria-label={`${t('settings.schedule')}: ${t(`settings.days.${day}`)}`} checked={!org.schedule[day].closed} onCheckedChange={(open) => setOrg({...org, schedule: {...org.schedule, [day]: {...org.schedule[day], closed: !open}}})} /></label>
                    <Input className="min-w-0" aria-label={`${t(`settings.days.${day}`)}: ${t('period.from')}`} disabled={!owner || org.schedule[day].closed} value={org.schedule[day].from} onChange={(event) => setOrg({...org, schedule: {...org.schedule, [day]: {...org.schedule[day], from: event.target.value}}})} />
                    <Input className="min-w-0" aria-label={`${t(`settings.days.${day}`)}: ${t('period.to')}`} disabled={!owner || org.schedule[day].closed} value={org.schedule[day].to} onChange={(event) => setOrg({...org, schedule: {...org.schedule, [day]: {...org.schedule[day], to: event.target.value}}})} />
                  </div>
                ))}
              </div>
              {owner ? (
                <Button
                  disabled={savingOrg}
                  onClick={async () => {
                    const nameValue = org.name.trim()
                    if (!nameValue) {
                      toast.error(t('settings.orgNameRequired'))
                      return
                    }
                    if (org.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(org.email.trim())) {
                      toast.error(t('settings.invalidEmail'))
                      return
                    }
                    try {
                      new Intl.DateTimeFormat('en', {timeZone: org.timezone.trim()}).format(new Date())
                    } catch {
                      toast.error(t('settings.invalidTimezone'))
                      return
                    }
                    const time = /^([01]\d|2[0-3]):[0-5]\d$/
                    const invalidSchedule = DAYS.some((day) => {
                      const hours = org.schedule[day]
                      if (hours.closed) return false
                      return !time.test(hours.from) || !time.test(hours.to) || hours.from === hours.to
                    })
                    if (invalidSchedule) {
                      toast.error(t('settings.invalidSchedule'))
                      return
                    }
                    setSavingOrg(true)
                    try {
                      await repository?.saveOrganization({...org, name: nameValue, email: org.email.trim(), timezone: org.timezone.trim()})
                      orgHydrated.current = false
                      await refresh()
                      orgHydrated.current = true
                      toast.success(t('common.saved'))
                    } catch {
                      toast.error(t('common.saveFailed'))
                    } finally {
                      setSavingOrg(false)
                    }
                  }}
                >
                  {t('common.save')}
                </Button>
              ) : null}
            </CardContent>
          </Card>
        </TabsContent> : null}
        {settingsOpen && NOTIFICATIONS_ENABLED && prefs ? (
        <TabsContent value="notifications">
          <Card>
            <CardContent className="space-y-3 pt-4">
              {(
                [
                  ['newLeads', 'settings.newLeads'],
                  ['overdueFollowUp', 'settings.overdue'],
                  ['assistantState', 'settings.assistant'],
                  ['system', 'settings.system'],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="flex items-center justify-between gap-3 text-sm">
                  <span>{t(label)}</span>
                  <Switch checked={prefs[key]} disabled={!owner} onCheckedChange={(checked) => setPrefs({...prefs, [key]: checked})} />
                </label>
              ))}
              {owner ? (
                <Button
                  onClick={async () => {
                    await repository?.saveNotificationPrefs(prefs)
                    prefsHydrated.current = false
                    await refresh()
                    prefsHydrated.current = true
                    toast.success(t('common.saved'))
                  }}
                >
                  {t('common.save')}
                </Button>
              ) : (
                <p className="text-sm text-muted-foreground">{t('common.ownerOnly')}</p>
              )}
            </CardContent>
          </Card>
        </TabsContent>
        ) : null}
        {settingsOpen && owner ? <TabsContent value="team">
          <Card>
            <CardHeader><CardTitle>{t('settings.createManager')}</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <p className="text-sm text-muted-foreground">{t('settings.teamHint')}</p>
              <div className="space-y-1"><Label htmlFor="manager-name">{t('settings.name')}</Label><Input id="manager-name" value={managerName} onChange={(event) => setManagerName(event.target.value)} /></div>
              <div className="space-y-1"><Label htmlFor="manager-email">{t('settings.email')}</Label><Input id="manager-email" type="email" value={managerEmail} onChange={(event) => setManagerEmail(event.target.value)} /></div>
              <div className="space-y-1"><Label htmlFor="manager-password">{t('settings.managerPassword')}</Label><Input id="manager-password" type="password" value={managerPassword} onChange={(event) => setManagerPassword(event.target.value)} /></div>
              <div className="space-y-2">
                <p className="text-sm font-medium">{t('settings.sections')}</p>
                <div className="flex flex-wrap gap-3">
                  {PANEL_TABS.map((tab) => (
                    <label key={tab} className="flex items-center gap-2 text-sm">
                      <Checkbox checked={managerTabs.includes(tab)} onCheckedChange={(checked) => setManagerTabs(toggleTab(managerTabs, tab, checked === true))} />
                      {t(`nav.${tab}`)}
                    </label>
                  ))}
                </div>
              </div>
              <Button
                disabled={creating}
                onClick={async () => {
                  if (!managerName.trim()) {
                    toast.error(t('settings.nameRequired'))
                    return
                  }
                  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(managerEmail.trim())) {
                    toast.error(t('settings.invalidEmail'))
                    return
                  }
                  if (managerPassword.length < 6) {
                    toast.error(t('settings.passwordShort'))
                    return
                  }
                  if (managerTabs.length === 0) {
                    toast.error(t('settings.needSection'))
                    return
                  }
                  setCreating(true)
                  try {
                    await repository?.createManager({
                      displayName: managerName.trim(),
                      email: managerEmail.trim(),
                      password: managerPassword,
                      allowedTabs: managerTabs,
                    })
                    setManagerName('')
                    setManagerEmail('')
                    setManagerPassword('')
                    setManagerTabs([...PANEL_TABS])
                    await refresh()
                    toast.success(t('settings.managerCreated'))
                  } catch (reason) {
                    const code = reason instanceof Error ? reason.message : ''
                    toast.error(code === 'email-taken' ? t('settings.emailTaken') : t('settings.createFailed'))
                  } finally {
                    setCreating(false)
                  }
                }}
              >
                {t('settings.createManager')}
              </Button>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>{t('settings.team')}</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              {data.members.map((member: Member) => {
                const tabs = effectiveTabs(member.role, member.allowedTabs)
                return (
                  <div key={member.uid} className="space-y-2 rounded-md border px-3 py-2 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="break-words font-medium">{member.uid === user.uid ? user.displayName : member.displayName}</p>
                        <p className="break-words text-xs text-muted-foreground">{member.email}</p>
                      </div>
                      <p className="break-words">{t(`role.${member.role}`)} · {t(`memberStatus.${member.status}`)}</p>
                    </div>
                    {member.role === 'manager' ? (
                      <div className="flex flex-wrap gap-3">
                        {PANEL_TABS.map((tab) => (
                          <label key={tab} className="flex items-center gap-2">
                            <Checkbox
                              checked={tabs.includes(tab)}
                              disabled={savingTabs === member.uid}
                              onCheckedChange={(checked) => {
                                const next = toggleTab(tabs, tab, checked === true)
                                // #region agent log
                                fetch('http://127.0.0.1:7565/ingest/f85241dd-0713-46d4-97ac-34dd64f82fc2',{method:'POST',headers:{'Content-Type':'application/json','X-Debug-Session-Id':'74741f'},body:JSON.stringify({sessionId:'74741f',hypothesisId:'D',location:'SettingsPage.tsx:onCheckedChange',message:'manager tab toggle',data:{memberId:member.uid,role:member.role,tab,checked:String(checked),currentTabs:tabs,nextTabs:next,hasRepository:Boolean(repository),savingTabs},timestamp:Date.now()})}).catch(()=>{});
                                // #endregion
                                if (next.length === 0) {
                                  toast.error(t('settings.needSection'))
                                  return
                                }
                                setSavingTabs(member.uid)
                                void repository?.saveMemberTabs(member.uid, next).then(async () => {
                                  await refresh()
                                  // #region agent log
                                  fetch('http://127.0.0.1:7565/ingest/f85241dd-0713-46d4-97ac-34dd64f82fc2',{method:'POST',headers:{'Content-Type':'application/json','X-Debug-Session-Id':'74741f'},body:JSON.stringify({sessionId:'74741f',hypothesisId:'E',location:'SettingsPage.tsx:saveMemberTabs.then',message:'tab save resolved',data:{memberId:member.uid,nextTabs:next},timestamp:Date.now()})}).catch(()=>{});
                                  // #endregion
                                  toast.success(t('settings.sectionsSaved'))
                                }).catch((reason) => {
                                  // #region agent log
                                  fetch('http://127.0.0.1:7565/ingest/f85241dd-0713-46d4-97ac-34dd64f82fc2',{method:'POST',headers:{'Content-Type':'application/json','X-Debug-Session-Id':'74741f'},body:JSON.stringify({sessionId:'74741f',hypothesisId:'A',location:'SettingsPage.tsx:saveMemberTabs.catch',message:'tab save failed',data:{memberId:member.uid,error:reason instanceof Error ? reason.message : String(reason),code:typeof reason==='object'&&reason&&'code' in reason?String(reason.code):null},timestamp:Date.now()})}).catch(()=>{});
                                  // #endregion
                                  toast.error(t('common.saveFailed'))
                                }).finally(() => setSavingTabs(null))
                              }}
                            />
                            {t(`nav.${tab}`)}
                          </label>
                        ))}
                      </div>
                    ) : null}
                  </div>
                )
              })}
            </CardContent>
          </Card>
        </TabsContent> : null}
      </Tabs>
    </div>
  )
}
