import type {SortingState, PaginationState} from '@tanstack/react-table'
import type {WorkspaceRepository} from '@/repositories/types'
import type {Channel, LeadStatus} from '@/types/models'

export interface LeadsListState {
  status: LeadStatus | 'all'
  channel: Channel | 'all'
  assignee: string
  from: string
  query: string
  sorting: SortingState
  pagination: PaginationState
}

const initialState: LeadsListState = {
  status: 'all',
  channel: 'all',
  assignee: 'all',
  from: '',
  query: '',
  sorting: [],
  pagination: {pageIndex: 0, pageSize: 10},
}

const states = new WeakMap<WorkspaceRepository, LeadsListState>()

export function readLeadsListState(repository: WorkspaceRepository | null): LeadsListState {
  if (!repository) return initialState
  return states.get(repository) ?? initialState
}

export function writeLeadsListState(repository: WorkspaceRepository | null, patch: Partial<LeadsListState>) {
  if (!repository) return
  states.set(repository, {...readLeadsListState(repository), ...patch})
}
