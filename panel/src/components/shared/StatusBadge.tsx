import {useTranslation} from 'react-i18next'
import {Badge} from '@/components/ui/badge'
import {isManagerFollowUp} from '@/lib/leadAttention'
import type {LeadStatus} from '@/types/models'

const tone: Record<LeadStatus, 'default' | 'secondary' | 'success' | 'warning' | 'destructive' | 'outline'> = {
  new: 'default',
  in_progress: 'secondary',
  follow_up: 'warning',
  converted: 'success',
  rejected: 'destructive',
  unqualified: 'outline',
}

export function StatusBadge({status, needsManager}: {status: LeadStatus; needsManager?: boolean}) {
  const {t} = useTranslation()
  const handoff = isManagerFollowUp(status, needsManager)
  return <Badge variant={tone[status]} className={handoff ? 'bg-primary/10 text-primary' : undefined}>{t(`status.${status}`)}</Badge>
}
