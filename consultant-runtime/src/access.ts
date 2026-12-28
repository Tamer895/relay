import {parseServiceAccount} from './auth.js'
import type {FirebaseAccess} from './types.js'

export function firebaseAccessFromEnv(env: {
  FIREBASE_PROJECT_ID?: string
  FIREBASE_ORG_ID?: string
  FIREBASE_SERVICE_ACCOUNT?: string
}): FirebaseAccess {
  const raw = env.FIREBASE_SERVICE_ACCOUNT?.trim()
  if (!raw) throw new Error('Missing FIREBASE_SERVICE_ACCOUNT')
  const account = parseServiceAccount(raw)
  return {
    projectId: env.FIREBASE_PROJECT_ID?.trim() || account.project_id,
    orgId: env.FIREBASE_ORG_ID?.trim() || 'org-northline',
    account,
  }
}
