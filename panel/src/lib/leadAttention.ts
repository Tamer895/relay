import type {LeadStatus} from '@/types/models'

export function isManagerFollowUp(status: LeadStatus, needsManager?: boolean) {
  return status === 'follow_up' && needsManager === true
}
