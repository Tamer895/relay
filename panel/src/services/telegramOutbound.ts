import {dataMode, getFirebase} from '@/services/firebase/client'

export async function dispatchTelegramOutbound(): Promise<void> {
  if (dataMode !== 'firebase') return
  const base = import.meta.env.VITE_TELEGRAM_WORKER_URL?.trim()
  if (!base) return
  const user = getFirebase().auth.currentUser
  if (!user) throw new Error('signed-out')
  const token = await user.getIdToken()
  const response = await fetch(`${base.replace(/\/$/, '')}/outbound`, {
    method: 'POST',
    headers: {Authorization: `Bearer ${token}`},
  })
  if (!response.ok) {
    throw new Error(`telegram-outbound-${response.status}`)
  }
}
