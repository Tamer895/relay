import {useCallback, useEffect, useMemo, useRef, useState, type ReactNode} from 'react'
import {BusyContext} from '@/hooks/useBusy'

const HIDE_DELAY_MS = 180

export function BusyProvider({children}: {children: ReactNode}) {
  const [visible, setVisible] = useState(false)
  const pending = useRef(0)
  const silent = useRef(0)
  const hideTimer = useRef<number | null>(null)

  const clearHide = useCallback(() => {
    if (hideTimer.current === null) return
    window.clearTimeout(hideTimer.current)
    hideTimer.current = null
  }, [])

  const begin = useCallback(() => {
    pending.current += 1
    clearHide()
    setVisible(true)
  }, [clearHide])

  const end = useCallback(() => {
    pending.current = Math.max(0, pending.current - 1)
    if (pending.current > 0) return
    clearHide()
    hideTimer.current = window.setTimeout(() => {
      hideTimer.current = null
      if (pending.current === 0) setVisible(false)
    }, HIDE_DELAY_MS)
  }, [clearHide])

  const track = useCallback(<T,>(promise: Promise<T>) => {
    begin()
    return promise.finally(() => end())
  }, [begin, end])

  const trackUnlessSilent = useCallback(<T,>(promise: Promise<T>) => {
    if (silent.current > 0) return promise
    return track(promise)
  }, [track])

  const withoutBusy = useCallback(<T,>(action: () => Promise<T>) => {
    silent.current += 1
    return action().finally(() => {
      silent.current = Math.max(0, silent.current - 1)
    })
  }, [])

  useEffect(() => () => clearHide(), [clearHide])

  const value = useMemo(() => ({visible, begin, end, track, trackUnlessSilent, withoutBusy}), [visible, begin, end, track, trackUnlessSilent, withoutBusy])
  return <BusyContext.Provider value={value}>{children}</BusyContext.Provider>
}
