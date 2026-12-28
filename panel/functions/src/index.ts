import {initializeApp} from 'firebase-admin/app'
import {getAuth} from 'firebase-admin/auth'
import {getFirestore} from 'firebase-admin/firestore'
import {HttpsError, onCall} from 'firebase-functions/v2/https'

initializeApp()

const TABS = ['leads', 'assistants', 'knowledge', 'settings'] as const

function asTabs(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return TABS.filter((tab) => value.includes(tab))
}

export const createManager = onCall(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in required')

  const displayName = typeof request.data?.displayName === 'string' ? request.data.displayName.trim() : ''
  const email = typeof request.data?.email === 'string' ? request.data.email.trim().toLowerCase() : ''
  const password = typeof request.data?.password === 'string' ? request.data.password : ''
  const organizationId = typeof request.data?.organizationId === 'string' ? request.data.organizationId : ''
  const allowedTabs = asTabs(request.data?.allowedTabs)

  if (!displayName || !email.includes('@') || password.length < 6 || !organizationId || allowedTabs.length === 0) {
    throw new HttpsError('invalid-argument', 'Invalid manager data')
  }

  const db = getFirestore()
  const auth = getAuth()
  const caller = await db.doc(`users/${request.auth.uid}`).get()
  const member = await db.doc(`organizations/${organizationId}/members/${request.auth.uid}`).get()
  if (!caller.exists || caller.data()?.organizationId !== organizationId || caller.data()?.role !== 'owner') {
    throw new HttpsError('permission-denied', 'Only the organization owner can create a manager')
  }
  if (!member.exists || member.data()?.role !== 'owner' || member.data()?.status === 'disabled') {
    throw new HttpsError('permission-denied', 'Only the organization owner can create a manager')
  }

  let uid: string
  try {
    const created = await auth.createUser({email, password, displayName})
    uid = created.uid
  } catch (reason) {
    const code = typeof reason === 'object' && reason && 'code' in reason ? String(reason.code) : ''
    if (code === 'auth/email-already-exists') throw new HttpsError('already-exists', 'Email is already in use')
    throw new HttpsError('internal', 'Could not create the account')
  }

  try {
    await db.doc(`users/${uid}`).set({
      email,
      displayName,
      photoUrl: null,
      organizationId,
      role: 'manager',
      locale: 'ru',
      theme: 'system',
    })
    await db.doc(`organizations/${organizationId}/members/${uid}`).set({
      email,
      displayName,
      role: 'manager',
      status: 'active',
      allowedTabs,
    })
  } catch {
    await auth.deleteUser(uid).catch(() => undefined)
    throw new HttpsError('internal', 'Could not save the manager')
  }

  return {uid}
})
