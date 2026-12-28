import {createContext, useContext} from 'react'
import type {WorkspaceRepository} from '@/repositories/types'
import type {UserProfile} from '@/types/models'

export interface AuthContextValue {
  status: 'loading' | 'signedOut' | 'signedIn' | 'unprovisioned' | 'disabled'
  user: UserProfile | null
  error: string | null
  repository: WorkspaceRepository | null
  signIn: (email: string, password: string) => Promise<void>
  signOutUser: () => Promise<void>
  resetPassword: (email: string) => Promise<void>
  refreshProfile: (patch: Partial<UserProfile>) => void
}

export const AuthContext = createContext<AuthContextValue | null>(null)

export function useAuth() {
  const value = useContext(AuthContext)
  if (!value) throw new Error('AuthProvider is missing')
  return value
}
