import {useState} from 'react'
import {useTranslation} from 'react-i18next'
import {Button} from '@/components/ui/button'
import {Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle} from '@/components/ui/dialog'
import {Textarea} from '@/components/ui/textarea'
import {SettingsField} from './SettingsField'

export function InstructionField({
  id,
  label,
  hint,
  value,
  canEdit,
  onApply,
}: {
  id: string
  label: string
  hint?: string
  value: string
  canEdit: boolean
  onApply: (value: string) => void
}) {
  const {t} = useTranslation()
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState(value)
  const preview = value.trim()

  const openEditor = () => {
    setDraft(value)
    setOpen(true)
  }

  return (
    <SettingsField label={label} hint={hint} htmlFor={id}>
      <div className="space-y-2">
        <p id={id} className="line-clamp-3 whitespace-pre-wrap text-sm leading-6 text-foreground">
          {preview || <span className="text-muted-foreground">{t('common.missing')}</span>}
        </p>
        <Button type="button" variant="outline" size="sm" onClick={openEditor}>
          {canEdit ? t('assistants.openEditor') : t('assistants.viewInstruction')}
        </Button>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="w-[min(100%-1.5rem,42rem)]">
          <DialogHeader>
            <DialogTitle>{label}</DialogTitle>
            <DialogDescription>{hint ?? t('assistants.editorHint')}</DialogDescription>
          </DialogHeader>
          <Textarea
            aria-label={label}
            value={draft}
            readOnly={!canEdit}
            onChange={(event) => setDraft(event.target.value)}
            className="min-h-64 resize-y leading-6"
          />
          <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-muted-foreground">{t('assistants.charCount', {count: draft.length})}</p>
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                {canEdit ? t('common.cancel') : t('assistants.closeEditor')}
              </Button>
              {canEdit ? (
                <Button
                  type="button"
                  onClick={() => {
                    onApply(draft)
                    setOpen(false)
                  }}
                >
                  {t('assistants.applyEditor')}
                </Button>
              ) : null}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </SettingsField>
  )
}
