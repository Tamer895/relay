import {useEffect, useState} from 'react'
import {useTranslation} from 'react-i18next'
import {Link, useParams} from 'react-router-dom'
import {toast} from 'sonner'
import {useAuth} from '@/hooks/useAuth'
import {PageError} from '@/components/shared/PageState'
import {Badge} from '@/components/ui/badge'
import {Button} from '@/components/ui/button'
import {Card, CardContent, CardHeader, CardTitle} from '@/components/ui/card'
import {Switch} from '@/components/ui/switch'
import {CHANNELS} from '@/constants'
import {useWorkspace} from '@/hooks/useWorkspace'
import type {Channel} from '@/types/models'

export function AssistantChannelPage() {
  const {channel} = useParams()
  const {t} = useTranslation()
  const {user, repository} = useAuth()
  const {data, loading, error, reload, refresh} = useWorkspace()
  const [enabled, setEnabled] = useState(false)
  const owner = user?.role === 'owner'
  const assistant = data?.assistants.find((item) => item.channel === channel)
  const savedEnabled = assistant?.desiredEnabled

  useEffect(() => {
    if (savedEnabled === undefined) return
    setEnabled(savedEnabled)
  }, [savedEnabled])

  if (loading) return null
  if (error || !data) return <PageError onRetry={() => void reload()} />
  if (!CHANNELS.includes(channel as Channel) || !assistant) return <PageError />

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-lg font-semibold">{t(`channel.${channel}`)}</h1>
        <Badge variant={assistant.connectionStatus === 'connected' ? 'success' : 'outline'}>{t(`assistants.${assistant.connectionStatus}`)}</Badge>
      </div>
      <p className="text-sm text-muted-foreground">{t('assistants.channelHint')}</p>
      {!owner ? <p className="text-sm text-muted-foreground">{t('common.ownerOnly')}</p> : null}
      <Card>
        <CardHeader><CardTitle>{t('assistants.channelState')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <label className="flex items-center justify-between gap-3">
            <span className="text-sm">{t('assistants.enable')}</span>
            <Switch checked={enabled} disabled={!owner} onCheckedChange={setEnabled} />
          </label>
          <Button asChild variant="outline"><Link to="/assistants/settings">{t('assistants.openShared')}</Link></Button>
          {owner ? (
            <Button
              onClick={async () => {
                if (!repository || !channel) return
                try {
                  await repository.saveAssistant(channel as Channel, {desiredEnabled: enabled})
                  await refresh()
                  toast.success(t('assistants.saved'))
                } catch {
                  toast.error(t('common.saveFailed'))
                }
              }}
            >
              {t('common.save')}
            </Button>
          ) : null}
        </CardContent>
      </Card>
    </div>
  )
}
