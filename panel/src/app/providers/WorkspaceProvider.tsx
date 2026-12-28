import {useCallback, useEffect, useState, type ReactNode} from 'react'
import {useAuth} from '@/hooks/useAuth'
import {WorkspaceContext} from '@/hooks/useWorkspace'
import type {WorkspaceSnapshot} from '@/types/models'

export function WorkspaceProvider({children}: {children: ReactNode}) {
  const {repository, status} = useAuth()
  const [data, setData] = useState<WorkspaceSnapshot | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [offline, setOffline] = useState(!navigator.onLine)

  const reload = useCallback(async () => {
    if (!repository) return
    setLoading(true)
    setError(null)
    try {
      setData(await repository.load())
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'load')
    } finally {
      setLoading(false)
    }
  }, [repository])

  const refresh = useCallback(async () => {
    if (!repository) return
    try {
      setData(await repository.load())
      setError(null)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'load')
    }
  }, [repository])

  useEffect(() => {
    if (status !== 'signedIn') {
      setData(null)
      setLoading(status === 'loading')
      return
    }
    void reload()
  }, [reload, status])

  useEffect(() => {
    if (status !== 'signedIn' || !repository) return
    return repository.watchWorkspace((update) => {
      setData((current) => current ? {...current, ...update} : current)
    })
  }, [repository, status])

  useEffect(() => {
    const on = () => setOffline(false)
    const off = () => setOffline(true)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
    }
  }, [])

  return <WorkspaceContext.Provider value={{data, loading, error, offline, reload, refresh}}>{children}</WorkspaceContext.Provider>
}
