import {useAuth} from '@/hooks/useAuth'
import {useWorkspace} from '@/hooks/useWorkspace'
import {tabsForUser} from '@/lib/access'
import type {PanelTab} from '@/types/models'

export function useAllowedTabs(): PanelTab[] {
  const {user} = useAuth()
  const {data} = useWorkspace()
  if (!user) return []
  const member = data?.members.find((item) => item.uid === user.uid)
  return tabsForUser(user, member)
}
