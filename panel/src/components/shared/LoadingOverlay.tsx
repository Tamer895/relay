import {useTranslation} from 'react-i18next'
import {useBusy} from '@/hooks/useBusy'

export function LoadingOverlay() {
  const {visible} = useBusy()
  const {t} = useTranslation()
  if (!visible) return null

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-background/60" role="status" aria-live="polite" aria-busy="true" aria-label={t('common.loading')}>
      <div className="flex flex-col items-center gap-3">
        <div className="flex items-end gap-1.5" aria-hidden="true">
          <span className="loading-dot" />
          <span className="loading-dot" />
          <span className="loading-dot" />
        </div>
        <p className="text-sm text-muted-foreground">{t('common.loading')}</p>
      </div>
    </div>
  )
}
