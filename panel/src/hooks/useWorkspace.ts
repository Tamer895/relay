import {createContext, useContext} from 'react'
import type {WorkspaceSnapshot} from '@/types/models'

export interface WorkspaceContextValue {
  data: WorkspaceSnapshot | null
  loading: boolean
  error: string | null
  offline: boolean
  reload: () => Promise<void>
  refresh: () => Promise<void>
}

export const WorkspaceContext = createContext<WorkspaceContextValue | null>(null)

export function useWorkspace() {
  const value = useContext(WorkspaceContext)
  if (!value) throw new Error('WorkspaceProvider is missing')
  return value
}
