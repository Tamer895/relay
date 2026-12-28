import {createContext, useContext} from 'react'

export interface BusyContextValue {
  visible: boolean
  begin: () => void
  end: () => void
  track: <T>(promise: Promise<T>) => Promise<T>
  trackUnlessSilent: <T>(promise: Promise<T>) => Promise<T>
  withoutBusy: <T>(action: () => Promise<T>) => Promise<T>
}

export const BusyContext = createContext<BusyContextValue | null>(null)

export function useBusy() {
  const value = useContext(BusyContext)
  if (!value) throw new Error('BusyProvider is missing')
  return value
}
