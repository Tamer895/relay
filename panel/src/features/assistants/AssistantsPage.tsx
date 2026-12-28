import {useTranslation} from 'react-i18next'
import {Link} from 'react-router-dom'
import {PageError} from '@/components/shared/PageState'
import {Badge} from '@/components/ui/badge'
import {Button} from '@/components/ui/button'
import {Card, CardContent, CardHeader, CardTitle} from '@/components/ui/card'
import {useLocale} from '@/hooks/useLocale'
import {useWorkspace} from '@/hooks/useWorkspace'
import {formatDateTime} from '@/lib/format'
import type {Channel} from '@/types/models'

const CHANNEL_LOGO: Record<Channel, string> = {
  instagram: '/instagram.png',
  whatsapp: '/whatsapp.svg',
  telegram: '/telegram.svg',
}

export function AssistantsPage() {
  const {t} = useTranslation()
  const locale = useLocale()
  const {data, loading, error, reload} = useWorkspace()
  if (loading) return null
  if (error || !data) return <PageError onRetry={() => void reload()} />

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold">{t('assistants.title')}</h1>
          <p className="text-sm text-muted-foreground">{t('assistants.connectionNote')}</p>
        </div>
        <Button asChild><Link to="/assistants/settings">{t('assistants.shared')}</Link></Button>
      </div>
      <div className="grid gap-3 lg:grid-cols-3">
        {data.assistants.map((assistant) => (
          <Card key={assistant.channel}>
            <CardHeader className="flex-row items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <img src={CHANNEL_LOGO[assistant.channel]} alt="" className="size-5 shrink-0" />
                <CardTitle className="truncate">{t(`channel.${assistant.channel}`)}</CardTitle>
              </div>
              <Badge variant={assistant.connectionStatus === 'connected' ? 'success' : 'outline'}>{t(`assistants.${assistant.connectionStatus}`)}</Badge>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <p>{t('assistants.desired')}: {assistant.desiredEnabled ? t('assistants.enabled') : t('assistants.disabled')}</p>
              <p className="text-muted-foreground">{t('assistants.lastActivity')}: {formatDateTime(assistant.lastActivityAt, locale) ?? t('common.missing')}</p>
              <Button asChild variant="outline" className="mt-2"><Link to={`/assistants/${assistant.channel}`}>{t('assistants.channelState')}</Link></Button>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  )
}
