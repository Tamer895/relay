import {useEffect, useRef, useState} from 'react'
import {useTranslation} from 'react-i18next'
import {toast} from 'sonner'
import {useAuth} from '@/hooks/useAuth'
import {PageError} from '@/components/shared/PageState'
import {Button} from '@/components/ui/button'
import {Checkbox} from '@/components/ui/checkbox'
import {Input} from '@/components/ui/input'
import {Select, SelectContent, SelectItem, SelectTrigger, SelectValue} from '@/components/ui/select'
import {Tabs, TabsContent, TabsList, TabsTrigger} from '@/components/ui/tabs'
import {useWorkspace} from '@/hooks/useWorkspace'
import type {AssistantConfig, LocaleCode} from '@/types/models'
import {AssistantPresetsCard} from './AssistantPresetsCard'
import {InstructionField} from './InstructionField'
import {QualificationEditor} from './QualificationEditor'
import {SettingsField} from './SettingsField'

const SETTINGS_TABS = ['identity', 'style', 'rules', 'work', 'qualification', 'presets'] as const
const BEHAVIOR_TABS = new Set<SettingsTab>(['identity', 'style', 'rules', 'work'])
type SettingsTab = (typeof SETTINGS_TABS)[number]

function sameLanguages(left: LocaleCode[], right: LocaleCode[]) {
  return left.length === right.length && left.every((code) => right.includes(code))
}

function isDirty(draft: AssistantConfig, saved: AssistantConfig) {
  return (
    draft.name !== saved.name ||
    draft.role !== saved.role ||
    draft.goal !== saved.goal ||
    draft.tone !== saved.tone ||
    draft.replyLength !== saved.replyLength ||
    !sameLanguages(draft.languages, saved.languages) ||
    draft.extraInstructions !== saved.extraInstructions ||
    draft.forbiddenTopics !== saved.forbiddenTopics ||
    draft.behaviorLimits !== saved.behaviorLimits ||
    draft.handoffRules !== saved.handoffRules ||
    draft.missingInfoAction !== saved.missingInfoAction ||
    draft.workMode !== saved.workMode
  )
}

export function AssistantSettingsPage() {
  const {t} = useTranslation()
  const {user, repository} = useAuth()
  const {data, loading, error, reload, refresh} = useWorkspace()
  const [defaults, setDefaults] = useState<AssistantConfig | null>(null)
  const [tab, setTab] = useState<SettingsTab>('identity')
  const [saving, setSaving] = useState(false)
  const hydrated = useRef(false)
  const owner = user?.role === 'owner'

  useEffect(() => {
    if (!data || hydrated.current) return
    setDefaults(data.assistantDefaults)
    hydrated.current = true
  }, [data])

  const dirty = Boolean(defaults && data && isDirty(defaults, data.assistantDefaults))

  useEffect(() => {
    if (!dirty) return
    const onLeave = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    const onNavigate = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest?.('a[href]')
      if (!link || link.getAttribute('target') === '_blank') return
      const href = link.getAttribute('href') ?? ''
      if (!href.startsWith('/') || href === '/assistants/settings') return
      if (!window.confirm(t('assistants.leaveUnsaved'))) {
        event.preventDefault()
        event.stopPropagation()
      }
    }
    window.addEventListener('beforeunload', onLeave)
    document.addEventListener('click', onNavigate, true)
    return () => {
      window.removeEventListener('beforeunload', onLeave)
      document.removeEventListener('click', onNavigate, true)
    }
  }, [dirty, t])

  if (loading) return null
  if (error || !data || !defaults) return <PageError onRetry={() => void reload()} />

  const set = <K extends keyof AssistantConfig>(key: K, value: AssistantConfig[K]) => setDefaults((current) => (current ? {...current, [key]: value} : current))
  const showSave = owner && BEHAVIOR_TABS.has(tab)

  const save = async () => {
    if (!repository || saving || !dirty) return
    if (!defaults.name.trim() || !defaults.role.trim() || !defaults.goal.trim()) {
      toast.error(t('assistants.requiredFields'))
      return
    }
    setSaving(true)
    try {
      await repository.saveAssistantDefaults({
        ...defaults,
        name: defaults.name.trim(),
        role: defaults.role.trim(),
        goal: defaults.goal.trim(),
      })
      setDefaults((current) => (current ? {...current, name: current.name.trim(), role: current.role.trim(), goal: current.goal.trim()} : current))
      await refresh()
      toast.success(t('assistants.saved'))
    } catch {
      toast.error(t('assistants.saveFailed'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="mx-auto w-full max-w-[1040px] space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 max-w-2xl">
          <h1 className="text-[28px] font-semibold tracking-tight">{t('assistants.shared')}</h1>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">{t('assistants.sharedHint')}</p>
          {!owner ? <p className="mt-2 text-sm text-muted-foreground">{t('common.ownerOnly')}</p> : null}
        </div>
        {showSave ? (
          <div className="flex flex-wrap items-center gap-3">
            {dirty ? <p className="text-sm text-muted-foreground">{t('assistants.unsaved')}</p> : <p className="text-sm text-muted-foreground">{t('assistants.noChanges')}</p>}
            <Button disabled={!dirty || saving} onClick={() => void save()}>
              {saving ? t('assistants.saving') : t('common.save')}
            </Button>
          </div>
        ) : null}
      </div>

      <Tabs value={tab} onValueChange={(value) => setTab(value as SettingsTab)}>
        <TabsList className="h-auto flex-wrap">
          {SETTINGS_TABS.map((item) => (
            <TabsTrigger key={item} value={item}>{t(`assistants.tabs.${item}`)}</TabsTrigger>
          ))}
        </TabsList>
        <p className="mt-4 text-sm leading-6 text-muted-foreground">{t(`assistants.tabHints.${tab}`)}</p>

        <TabsContent value="identity" className="mt-2">
          <SettingsField label={t('assistants.name')} htmlFor="assistant-name">
            <Input id="assistant-name" disabled={!owner} value={defaults.name} onChange={(e) => set('name', e.target.value)} />
          </SettingsField>
          <SettingsField label={t('assistants.role')} htmlFor="assistant-role">
            <Input id="assistant-role" disabled={!owner} value={defaults.role} onChange={(e) => set('role', e.target.value)} />
          </SettingsField>
          <InstructionField
            id="assistant-goal"
            label={t('assistants.goal')}
            value={defaults.goal}
            canEdit={owner}
            onApply={(value) => set('goal', value)}
          />
        </TabsContent>

        <TabsContent value="style" className="mt-2">
          <SettingsField label={t('assistants.tone')} htmlFor="assistant-tone">
            <Select disabled={!owner} value={defaults.tone} onValueChange={(value) => set('tone', value as AssistantConfig['tone'])}>
              <SelectTrigger id="assistant-tone"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="formal">{t('assistants.tones.formal')}</SelectItem>
                <SelectItem value="friendly">{t('assistants.tones.friendly')}</SelectItem>
                <SelectItem value="neutral">{t('assistants.tones.neutral')}</SelectItem>
              </SelectContent>
            </Select>
          </SettingsField>
          <SettingsField label={t('assistants.replyLength')} htmlFor="assistant-reply-length">
            <Select disabled={!owner} value={defaults.replyLength} onValueChange={(value) => set('replyLength', value as AssistantConfig['replyLength'])}>
              <SelectTrigger id="assistant-reply-length"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="short">{t('assistants.lengths.short')}</SelectItem>
                <SelectItem value="medium">{t('assistants.lengths.medium')}</SelectItem>
                <SelectItem value="long">{t('assistants.lengths.long')}</SelectItem>
              </SelectContent>
            </Select>
          </SettingsField>
          <SettingsField label={t('assistants.languages')} hint={t('assistants.languageRequired')}>
            <div className="flex flex-wrap gap-3 text-sm">
              {(['ru', 'kk', 'en'] as LocaleCode[]).map((code) => {
                const checked = defaults.languages.includes(code)
                const lastLanguage = checked && defaults.languages.length === 1
                return (
                  <label key={code} className="flex items-center gap-2">
                    <Checkbox
                      disabled={!owner || lastLanguage}
                      checked={checked}
                      onCheckedChange={(next) => {
                        if (next === true) {
                          if (!defaults.languages.includes(code)) set('languages', [...defaults.languages, code])
                          return
                        }
                        if (defaults.languages.length === 1) return
                        set('languages', defaults.languages.filter((item) => item !== code))
                      }}
                    />
                    {code.toUpperCase()}
                  </label>
                )
              })}
            </div>
          </SettingsField>
          <InstructionField
            id="assistant-extra"
            label={t('assistants.extra')}
            value={defaults.extraInstructions}
            canEdit={owner}
            onApply={(value) => set('extraInstructions', value)}
          />
        </TabsContent>

        <TabsContent value="rules" className="mt-2">
          <InstructionField
            id="assistant-forbidden"
            label={t('assistants.forbidden')}
            value={defaults.forbiddenTopics}
            canEdit={owner}
            onApply={(value) => set('forbiddenTopics', value)}
          />
          <InstructionField
            id="assistant-limits"
            label={t('assistants.limits')}
            value={defaults.behaviorLimits}
            canEdit={owner}
            onApply={(value) => set('behaviorLimits', value)}
          />
          <InstructionField
            id="assistant-handoff"
            label={t('assistants.handoff')}
            value={defaults.handoffRules}
            canEdit={owner}
            onApply={(value) => set('handoffRules', value)}
          />
          <SettingsField label={t('assistants.missing')} htmlFor="assistant-missing">
            <Select disabled={!owner} value={defaults.missingInfoAction} onValueChange={(value) => set('missingInfoAction', value as AssistantConfig['missingInfoAction'])}>
              <SelectTrigger id="assistant-missing"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="ask">{t('assistants.missingActions.ask')}</SelectItem>
                <SelectItem value="handoff">{t('assistants.missingActions.handoff')}</SelectItem>
                <SelectItem value="say_unknown">{t('assistants.missingActions.say_unknown')}</SelectItem>
              </SelectContent>
            </Select>
          </SettingsField>
        </TabsContent>

        <TabsContent value="work" className="mt-2">
          <SettingsField label={t('assistants.workMode')} htmlFor="assistant-work-mode">
            <Select disabled={!owner} value={defaults.workMode} onValueChange={(value) => set('workMode', value as AssistantConfig['workMode'])}>
              <SelectTrigger id="assistant-work-mode"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="always">{t('assistants.modes.always')}</SelectItem>
                <SelectItem value="schedule">{t('assistants.modes.schedule')}</SelectItem>
              </SelectContent>
            </Select>
          </SettingsField>
        </TabsContent>

        <TabsContent value="qualification" className="mt-2">
          <QualificationEditor fields={data.qualificationFields} canEdit={owner} onChange={refresh} />
        </TabsContent>

        <TabsContent value="presets" className="mt-2">
          <AssistantPresetsCard
            draft={defaults}
            saved={data.assistantDefaults}
            dirty={dirty}
            canEdit={owner}
            onActivated={(config) => {
              setDefaults(config)
              void refresh()
            }}
          />
        </TabsContent>
      </Tabs>
    </div>
  )
}
