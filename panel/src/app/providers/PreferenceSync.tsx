import {useEffect} from 'react'
import {useAuth} from '@/hooks/useAuth'
import {useTheme} from '@/hooks/useTheme'
import i18n from '@/lib/i18n'

export function PreferenceSync() {
  const {user} = useAuth()
  const {setTheme} = useTheme()

  useEffect(() => {
    if (!user) return
    if (i18n.language !== user.locale) void i18n.changeLanguage(user.locale)
    setTheme(user.theme)
  }, [user, setTheme])

  return null
}
