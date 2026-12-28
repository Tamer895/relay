import {useTranslation} from 'react-i18next'
import {Button} from '@/components/ui/button'

export function PageError({onRetry}: {onRetry?: () => void}) {
  const {t} = useTranslation()
  return (
    <div className="rounded-lg border p-6">
      <p className="text-sm">{t('common.error')}</p>
      {onRetry ? (
        <Button className="mt-3" variant="outline" onClick={onRetry}>
          {t('common.retry')}
        </Button>
      ) : null}
    </div>
  )
}

export function EmptyState({text}: {text: string}) {
  return <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">{text}</div>
}
