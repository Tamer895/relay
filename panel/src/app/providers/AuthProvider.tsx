import {onAuthStateChanged, sendPasswordResetEmail, signInWithEmailAndPassword, signOut, type User} from 'firebase/auth'
import {doc, getDoc} from 'firebase/firestore'
import {useEffect, useMemo, useState, type ReactNode} from 'react'
import {DEMO_SESSION_KEY, LOCALE_KEY, THEME_KEY} from '@/constants'
import {demoAccounts, demoMember} from '@/repositories/demoRepository'
import {normalizeAllowedTabs} from '@/lib/access'
import {createRepository} from '@/repositories'
import {dataMode, getFirebase} from '@/services/firebase/client'
import {AuthContext, type AuthContextValue} from '@/hooks/useAuth'
import {useBusy} from '@/hooks/useBusy'
import {trackRepository} from '@/repositories/trackRepository'
import type {LocaleCode, ThemePreference, UserProfile} from '@/types/models'

function asLocale(value: unknown): LocaleCode {
  return value === 'kk' || value === 'en' ? value : 'ru'
}

function asTheme(value: unknown): ThemePreference {
  return value === 'light' || value === 'dark' ? value : 'system'
}

function demoProfile(uid: string): UserProfile | null {
  const member = demoMember(uid)
  if (!member || member.status === 'disabled') return null
  return {
    uid,
    email: member.email,
    displayName: member.displayName,
    photoUrl: null,
    organizationId: 'org-northline',
    role: member.role,
    locale: asLocale(localStorage.getItem(LOCALE_KEY)),
    theme: asTheme(localStorage.getItem(THEME_KEY)),
    allowedTabs: member.allowedTabs,
  }
}

export function AuthProvider({children}: {children: ReactNode}) {
  const {begin, end, track, trackUnlessSilent} = useBusy()
  const [status, setStatus] = useState<AuthContextValue['status']>('loading')
  const [user, setUser] = useState<UserProfile | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let pending = true
    begin()
    const finish = () => {
      if (!pending) return
      pending = false
      end()
    }

    if (dataMode === 'demo') {
      const uid = localStorage.getItem(DEMO_SESSION_KEY)
      if (!uid) {
        setUser(null)
        setStatus('signedOut')
        finish()
        return
      }
      const member = demoMember(uid)
      if (!member) {
        setUser(null)
        setStatus('unprovisioned')
        finish()
        return
      }
      if (member.status === 'disabled') {
        setUser(null)
        setStatus('disabled')
        finish()
        return
      }
      setUser(demoProfile(uid))
      setStatus('signedIn')
      finish()
      return
    }

    const {auth, db} = getFirebase()
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser: User | null) => {
      const first = pending
      if (!first) begin()
      try {
        if (!firebaseUser) {
          setUser(null)
          setStatus('signedOut')
          return
        }
        try {
          const snap = await getDoc(doc(db, 'users', firebaseUser.uid))
          if (!snap.exists()) {
            setUser(null)
            setStatus('unprovisioned')
            return
          }
          const data = snap.data()
          const organizationId = String(data.organizationId)
          const memberSnap = await getDoc(doc(db, 'organizations', organizationId, 'members', firebaseUser.uid))
          if (!memberSnap.exists()) {
            setUser(null)
            setStatus('unprovisioned')
            return
          }
          if (memberSnap.data().status === 'disabled') {
            setUser(null)
            setStatus('disabled')
            return
          }
          setUser({
            uid: firebaseUser.uid,
            email: firebaseUser.email ?? String(data.email ?? ''),
            displayName: String(data.displayName ?? firebaseUser.displayName ?? ''),
            photoUrl: data.photoUrl ?? null,
            organizationId,
            role: data.role === 'owner' ? 'owner' : 'manager',
            locale: asLocale(data.locale),
            theme: asTheme(data.theme),
            allowedTabs: normalizeAllowedTabs(memberSnap.data().allowedTabs),
          })
          setStatus('signedIn')
        } catch {
          setError('profile')
          setStatus('signedOut')
        }
      } finally {
        if (first) finish()
        else end()
      }
    })

    return () => {
      unsubscribe()
      finish()
    }
  }, [begin, end])

  const uid = user?.uid ?? null
  const organizationId = user?.organizationId ?? null
  const repository = useMemo(
    () => (uid && organizationId ? trackRepository(createRepository(uid, organizationId), trackUnlessSilent) : null),
    [uid, organizationId, trackUnlessSilent],
  )

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      error,
      repository,
      async signIn(email, password) {
        setError(null)
        await track((async () => {
          if (dataMode === 'demo') {
            const account = demoAccounts().find((item) => item.email === email.trim().toLowerCase() && item.password === password)
            if (!account) throw new Error('auth/invalid-credential')
            const member = demoMember(account.uid)
            if (!member) throw new Error('auth/unprovisioned')
            if (member.status === 'disabled') {
              localStorage.setItem(DEMO_SESSION_KEY, account.uid)
              setUser(null)
              setStatus('disabled')
              return
            }
            localStorage.setItem(DEMO_SESSION_KEY, account.uid)
            setUser(demoProfile(account.uid))
            setStatus('signedIn')
            return
          }
          const {auth} = getFirebase()
          await signInWithEmailAndPassword(auth, email.trim(), password)
        })())
      },
      async signOutUser() {
        await track((async () => {
          if (dataMode === 'demo') {
            localStorage.removeItem(DEMO_SESSION_KEY)
            setUser(null)
            setStatus('signedOut')
            return
          }
          await signOut(getFirebase().auth)
        })())
      },
      async resetPassword(email) {
        await track((async () => {
          if (dataMode === 'demo') return
          await sendPasswordResetEmail(getFirebase().auth, email.trim())
        })())
      },
      refreshProfile(patch) {
        setUser((current) => (current ? {...current, ...patch} : current))
      },
    }),
    [status, user, error, repository, track],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
