import {useState} from 'react'
import {useTranslation} from 'react-i18next'
import {MoreHorizontal, Plus} from 'lucide-react'
import {toast} from 'sonner'
import {useAuth} from '@/hooks/useAuth'
import {AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogTitle} from '@/components/ui/alert-dialog'
import {Badge} from '@/components/ui/badge'
import {Button} from '@/components/ui/button'
import {Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle} from '@/components/ui/dialog'
import {DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger} from '@/components/ui/dropdown-menu'
import {Input} from '@/components/ui/input'
import {Label} from '@/components/ui/label'
import {Switch} from '@/components/ui/switch'
import {Textarea} from '@/components/ui/textarea'
import type {FieldType, QualificationField} from '@/types/models'

export function QualificationEditor({fields, canEdit, onChange}: {fields: QualificationField[]; canEdit: boolean; onChange: () => Promise<void>}) {
  const {t} = useTranslation()
  const {repository} = useAuth()
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [required, setRequired] = useState(false)
  const [adding, setAdding] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const [editing, setEditing] = useState<QualificationField | null>(null)
  const [editName, setEditName] = useState('')
  const [editDescription, setEditDescription] = useState('')
  const [savingEdit, setSavingEdit] = useState(false)
  const [settingsId, setSettingsId] = useState<string | null>(null)
  const [savingSettings, setSavingSettings] = useState(false)
  const [pendingDelete, setPendingDelete] = useState<QualificationField | null>(null)
  const [deleting, setDeleting] = useState(false)
  const canAdd = Boolean(name.trim() && description.trim()) && !adding
  const canSaveEdit = Boolean(editing && editName.trim() && editDescription.trim()) && !savingEdit
  const settingsField = settingsId ? fields.find((field) => field.id === settingsId) ?? null : null

  const saveField = async (field: QualificationField, patch: Partial<QualificationField>) => {
    await repository?.saveQualificationField({...field, ...patch, updatedAt: new Date().toISOString()})
    await onChange()
  }

  const openEdit = (field: QualificationField) => {
    setEditing(field)
    setEditName(field.name)
    setEditDescription(field.description)
  }

  const saveSettings = async (patch: Partial<QualificationField>) => {
    if (!settingsField || savingSettings) return
    setSavingSettings(true)
    try {
      await saveField(settingsField, patch)
    } catch {
      toast.error(t('common.saveFailed'))
    } finally {
      setSavingSettings(false)
    }
  }

  const resetCreate = () => {
    setName('')
    setDescription('')
    setRequired(false)
  }

  const createField = async () => {
    if (!canAdd) return
    setAdding(true)
    try {
      const now = new Date().toISOString()
      await repository?.saveQualificationField({
        id: `custom-${Date.now()}`,
        name: name.trim(),
        description: description.trim(),
        type: 'text' as FieldType,
        required,
        active: true,
        builtin: false,
        options: [],
        createdAt: now,
        updatedAt: now,
      })
      resetCreate()
      setCreateOpen(false)
      await onChange()
      toast.success(t('common.saved'))
    } catch {
      toast.error(t('common.saveFailed'))
    } finally {
      setAdding(false)
    }
  }

  return (
    <div className="space-y-6">
      {canEdit ? (
        <div className="flex justify-end">
          <Button onClick={() => { resetCreate(); setCreateOpen(true) }}>
            <Plus />
            {t('assistants.createField')}
          </Button>
        </div>
      ) : null}
      <div className="divide-y">
        {fields.map((field) => (
          <div key={field.id} className="flex items-start gap-3 py-4 text-sm first:pt-0">
            <div className="min-w-0 flex-1">
              <p className="font-medium">{field.name}</p>
              {field.description ? <p className="mt-1 text-[13px] leading-5 text-muted-foreground">{field.description}</p> : null}
              <div className="mt-2 flex flex-wrap gap-1.5">
                <Badge variant="outline">{t(`assistants.types.${field.type}`)}</Badge>
                <Badge variant={field.required ? 'secondary' : 'outline'}>{field.required ? t('common.required') : t('common.optional')}</Badge>
                <Badge variant={field.active ? 'success' : 'outline'}>{field.active ? t('assistants.fieldActive') : t('assistants.fieldInactive')}</Badge>
              </div>
            </div>
            {canEdit ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button size="icon" variant="ghost" className="size-8 shrink-0" aria-label={t('assistants.fieldMenu')}>
                    <MoreHorizontal />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onSelect={() => openEdit(field)}>{t('common.edit')}</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setSettingsId(field.id)}>{t('assistants.settings')}</DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem className="text-destructive" onSelect={() => setPendingDelete(field)}>{t('common.delete')}</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
          </div>
        ))}
      </div>
      <Dialog open={createOpen} onOpenChange={(open) => { if (!adding) { setCreateOpen(open); if (!open) resetCreate() } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('assistants.createFieldTitle')}</DialogTitle>
            <DialogDescription>{t('assistants.fieldDescriptionHint')}</DialogDescription>
          </DialogHeader>
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault()
              void createField()
            }}
          >
            <div className="space-y-1">
              <Label htmlFor="qualification-create-name">{t('assistants.fieldName')}</Label>
              <Input id="qualification-create-name" value={name} onChange={(event) => setName(event.target.value)} placeholder={t('assistants.fieldName')} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="qualification-create-description">{t('assistants.fieldDescription')}</Label>
              <Textarea id="qualification-create-description" value={description} onChange={(event) => setDescription(event.target.value)} placeholder={t('assistants.fieldDescription')} />
            </div>
            <label className="flex items-center justify-between gap-3 text-sm">
              <span>{t('assistants.fieldRequiredHint')}</span>
              <Switch checked={required} onCheckedChange={setRequired} />
            </label>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" disabled={adding} onClick={() => { setCreateOpen(false); resetCreate() }}>{t('common.cancel')}</Button>
              <Button type="submit" disabled={!canAdd}>{t('assistants.addField')}</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!editing} onOpenChange={(open) => { if (!savingEdit && !open) setEditing(null) }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('assistants.editField')}</DialogTitle>
            <DialogDescription>{t('assistants.fieldDescriptionHint')}</DialogDescription>
          </DialogHeader>
          <form
            className="space-y-3"
            onSubmit={async (event) => {
              event.preventDefault()
              if (!editing || !canSaveEdit) return
              setSavingEdit(true)
              try {
                await saveField(editing, {name: editName.trim(), description: editDescription.trim()})
                setEditing(null)
                toast.success(t('common.saved'))
              } catch {
                toast.error(t('common.saveFailed'))
              } finally {
                setSavingEdit(false)
              }
            }}
          >
            <div className="space-y-1">
              <Label htmlFor="qualification-edit-name">{t('assistants.fieldName')}</Label>
              <Input id="qualification-edit-name" value={editName} onChange={(event) => setEditName(event.target.value)} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="qualification-edit-description">{t('assistants.fieldDescription')}</Label>
              <Textarea id="qualification-edit-description" value={editDescription} onChange={(event) => setEditDescription(event.target.value)} />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" disabled={savingEdit} onClick={() => setEditing(null)}>{t('common.cancel')}</Button>
              <Button type="submit" disabled={!canSaveEdit}>{t('common.save')}</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!settingsField} onOpenChange={(open) => { if (!savingSettings && !open) setSettingsId(null) }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('assistants.fieldSettings')}</DialogTitle>
            <DialogDescription>{settingsField ? settingsField.name : t('assistants.qualification')}</DialogDescription>
          </DialogHeader>
          {settingsField ? (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">{t('assistants.fieldType')}: {t(`assistants.types.${settingsField.type}`)}</p>
              <label className="flex items-center justify-between gap-3 text-sm">
                <span>
                  {t('assistants.fieldRequired')}
                  <span className="mt-0.5 block text-xs text-muted-foreground">{t('assistants.fieldRequiredHint')}</span>
                </span>
                <Switch
                  checked={settingsField.required}
                  disabled={savingSettings}
                  onCheckedChange={(next) => void saveSettings({required: next})}
                />
              </label>
              <label className="flex items-center justify-between gap-3 text-sm">
                <span>{t('assistants.fieldActive')}</span>
                <Switch
                  checked={settingsField.active}
                  disabled={savingSettings}
                  onCheckedChange={(active) => void saveSettings({active})}
                />
              </label>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!pendingDelete} onOpenChange={(open) => { if (!deleting && !open) setPendingDelete(null) }}>
        <AlertDialogContent>
          <AlertDialogTitle>{t('assistants.deleteFieldTitle')}</AlertDialogTitle>
          <AlertDialogDescription>
            {pendingDelete ? t('assistants.deleteFieldBody', {name: pendingDelete.name}) : t('common.confirmDeleteBody')}
          </AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                if (!pendingDelete || deleting) return
                setDeleting(true)
                try {
                  await repository?.deleteQualificationField(pendingDelete.id)
                  setPendingDelete(null)
                  await onChange()
                  toast.success(t('common.deleted'))
                } catch {
                  toast.error(t('common.saveFailed'))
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
