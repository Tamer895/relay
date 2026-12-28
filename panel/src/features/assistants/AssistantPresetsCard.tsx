import {useRef, useState} from 'react'
import {useTranslation} from 'react-i18next'
import {MoreHorizontal} from 'lucide-react'
import {toast} from 'sonner'
import {useAuth} from '@/hooks/useAuth'
import {AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogTitle} from '@/components/ui/alert-dialog'
import {Badge} from '@/components/ui/badge'
import {Button} from '@/components/ui/button'
import {Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle} from '@/components/ui/dialog'
import {DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger} from '@/components/ui/dropdown-menu'
import {Input} from '@/components/ui/input'
import {Label} from '@/components/ui/label'
import {useLocale} from '@/hooks/useLocale'
import {useWorkspace} from '@/hooks/useWorkspace'
import {applyBehaviorConfig, downloadJson, parsePresetFile, pickBehaviorConfig, presetFilename, sameBehaviorConfig, serializePresetFile} from '@/lib/assistantPreset'
import {formatDateTime} from '@/lib/format'
import type {AssistantConfig, AssistantPreset} from '@/types/models'

export function AssistantPresetsCard({
  draft,
  saved,
  dirty,
  canEdit,
  onActivated,
}: {
  draft: AssistantConfig
  saved: AssistantConfig
  dirty: boolean
  canEdit: boolean
  onActivated: (config: AssistantConfig) => void
}) {
  const {t} = useTranslation()
  const locale = useLocale()
  const {user, repository} = useAuth()
  const {data, refresh} = useWorkspace()
  const fileRef = useRef<HTMLInputElement>(null)
  const [saveOpen, setSaveOpen] = useState(false)
  const [presetName, setPresetName] = useState('')
  const [saving, setSaving] = useState(false)
  const [pendingActivate, setPendingActivate] = useState<AssistantPreset | null>(null)
  const [activating, setActivating] = useState(false)
  const [pendingDelete, setPendingDelete] = useState<AssistantPreset | null>(null)
  const [deleting, setDeleting] = useState(false)
  const presets = data?.assistantPresets ?? []

  const exportConfig = (name: string, config: AssistantConfig | AssistantPreset['config']) => {
    downloadJson(presetFilename(name), serializePresetFile(name, pickBehaviorConfig(config)))
    toast.success(t('assistants.presets.exported'))
  }

  const savePreset = async () => {
    if (!repository || !user || !presetName.trim() || saving) return
    setSaving(true)
    try {
      const now = new Date().toISOString()
      await repository.saveAssistantPreset({
        id: `preset-${Date.now()}`,
        name: presetName.trim(),
        config: pickBehaviorConfig(draft),
        createdBy: user.uid,
        createdByName: user.displayName,
        createdAt: now,
        updatedAt: now,
      })
      setSaveOpen(false)
      setPresetName('')
      await refresh()
      toast.success(t('assistants.presets.saved'))
    } catch {
      toast.error(t('common.forbidden'))
    } finally {
      setSaving(false)
    }
  }

  const importFile = async (file: File | undefined) => {
    if (!file || !repository || !user) return
    try {
      const parsed = parsePresetFile(JSON.parse(await file.text()) as unknown)
      if (!parsed.ok) {
        toast.error(t(`assistants.presets.importErrors.${parsed.error}`))
        return
      }
      const now = new Date().toISOString()
      await repository.saveAssistantPreset({
        id: `preset-${Date.now()}`,
        name: parsed.file.name,
        config: parsed.file.config,
        createdBy: user.uid,
        createdByName: user.displayName,
        createdAt: now,
        updatedAt: now,
      })
      await refresh()
      toast.success(t('assistants.presets.imported'))
    } catch {
      toast.error(t('assistants.presets.importErrors.invalid'))
    } finally {
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2">
        {canEdit ? <Button onClick={() => setSaveOpen(true)}>{t('assistants.presets.saveCurrent')}</Button> : null}
        {canEdit ? (
          <Button variant="outline" onClick={() => fileRef.current?.click()}>{t('assistants.presets.import')}</Button>
        ) : null}
        <Button variant="outline" onClick={() => exportConfig(draft.name || t('assistants.presets.currentName'), draft)}>
          {t('assistants.presets.exportCurrent')}
        </Button>
        {canEdit ? (
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(event) => void importFile(event.target.files?.[0])}
          />
        ) : null}
      </div>
      {presets.length === 0 ? <p className="text-sm text-muted-foreground">{t('assistants.presets.empty')}</p> : null}
      <div className="divide-y">
        {presets.map((preset) => {
          const active = sameBehaviorConfig(saved, preset.config)
          return (
            <div key={preset.id} className="flex flex-wrap items-start justify-between gap-3 py-4 first:pt-0">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-medium">{preset.name}</p>
                  {active ? <Badge variant="success">{t('assistants.presets.active')}</Badge> : null}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {preset.config.name} · {t(`assistants.tones.${preset.config.tone}`)} · {formatDateTime(preset.updatedAt, locale)}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="outline" onClick={() => exportConfig(preset.name, preset.config)}>{t('assistants.presets.export')}</Button>
                {canEdit ? (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button size="icon" variant="ghost" className="size-8" aria-label={t('assistants.presets.menu')}>
                        <MoreHorizontal />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onSelect={() => setPendingActivate(preset)}>{t('assistants.presets.activate')}</DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem className="text-destructive" onSelect={() => setPendingDelete(preset)}>{t('common.delete')}</DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                ) : null}
              </div>
            </div>
          )
        })}
      </div>

      <Dialog open={saveOpen} onOpenChange={(open) => { if (!saving) setSaveOpen(open) }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('assistants.presets.saveCurrent')}</DialogTitle>
            <DialogDescription>{t('assistants.presets.saveHint')}</DialogDescription>
          </DialogHeader>
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault()
              void savePreset()
            }}
          >
            <div className="space-y-1">
              <Label htmlFor="preset-name">{t('assistants.presets.name')}</Label>
              <Input id="preset-name" value={presetName} onChange={(event) => setPresetName(event.target.value)} />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" disabled={saving} onClick={() => setSaveOpen(false)}>{t('common.cancel')}</Button>
              <Button type="submit" disabled={saving || !presetName.trim()}>{t('common.save')}</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!pendingActivate} onOpenChange={(open) => { if (!activating && !open) setPendingActivate(null) }}>
        <AlertDialogContent>
          <AlertDialogTitle>{t('assistants.presets.activateTitle')}</AlertDialogTitle>
          <AlertDialogDescription>
            {pendingActivate
              ? dirty
                ? t('assistants.presets.activateDirtyBody', {name: pendingActivate.name})
                : t('assistants.presets.activateBody', {name: pendingActivate.name})
              : t('common.confirmDeleteBody')}
          </AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
            <Button
              disabled={activating}
              onClick={async () => {
                if (!pendingActivate || !repository || !data || activating) return
                setActivating(true)
                try {
                  const next = applyBehaviorConfig(data.assistantDefaults, pendingActivate.config)
                  await repository.saveAssistantDefaults(next)
                  onActivated(next)
                  setPendingActivate(null)
                  toast.success(t('assistants.presets.activated'))
                } catch {
                  toast.error(t('common.forbidden'))
                } finally {
                  setActivating(false)
                }
              }}
            >
              {t('assistants.presets.activate')}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!pendingDelete} onOpenChange={(open) => { if (!deleting && !open) setPendingDelete(null) }}>
        <AlertDialogContent>
          <AlertDialogTitle>{t('assistants.presets.deleteTitle')}</AlertDialogTitle>
          <AlertDialogDescription>
            {pendingDelete ? t('assistants.presets.deleteBody', {name: pendingDelete.name}) : t('common.confirmDeleteBody')}
          </AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                if (!pendingDelete || !repository || deleting) return
                setDeleting(true)
                try {
                  await repository.deleteAssistantPreset(pendingDelete.id)
                  setPendingDelete(null)
                  await refresh()
                  toast.success(t('common.deleted'))
                } catch {
                  toast.error(t('common.forbidden'))
                } finally {
                  setDeleting(false)
                }
              }}
            >
              {t('common.delete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
