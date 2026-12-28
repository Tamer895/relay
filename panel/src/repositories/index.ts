import {dataMode} from '@/services/firebase/client'
import {createDemoRepository} from './demoRepository'
import {createFirestoreRepository} from './firestoreRepository'
import type {WorkspaceRepository} from './types'

export function createRepository(uid: string, organizationId: string): WorkspaceRepository {
  if (dataMode === 'firebase') return createFirestoreRepository(organizationId, uid)
  return createDemoRepository(uid)
}
