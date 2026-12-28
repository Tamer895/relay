import {httpsCallable} from 'firebase/functions'
import type {CreateManagerInput} from '@/repositories/types'
import {getFirebase} from './client'

export async function createManagerAccount(input: CreateManagerInput & {organizationId: string}) {
  const callable = httpsCallable(getFirebase().functions, 'createManager')
  try {
    await callable(input)
  } catch (reason) {
    const code = typeof reason === 'object' && reason && 'code' in reason ? String(reason.code) : ''
    if (code.includes('already-exists') || code.includes('email-already-exists')) throw new Error('email-taken', {cause: reason})
    if (code.includes('permission-denied')) throw new Error('permission-denied', {cause: reason})
    if (code.includes('invalid-argument')) throw new Error('invalid-argument', {cause: reason})
    throw reason instanceof Error ? reason : new Error('create-failed', {cause: reason})
  }
}
