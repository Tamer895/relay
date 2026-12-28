import {useState} from 'react'
import {useForm} from 'react-hook-form'
import {useTranslation} from 'react-i18next'
import {Link} from 'react-router-dom'
import {useAuth} from '@/hooks/useAuth'
import {Button} from '@/components/ui/button'
import {Input} from '@/components/ui/input'
import {Label} from '@/components/ui/label'
import {dataMode} from '@/services/firebase/client'

export function ResetPasswordPage() {
  const {t} = useTranslation()
  const {resetPassword} = useAuth()
  const [sent, setSent] = useState(false)
  const [error, setError] = useState(false)
  const form = useForm<{email: string}>({defaultValues: {email: ''}})

  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <form
        className="w-full max-w-sm space-y-4 rounded-lg border p-6"
        onSubmit={form.handleSubmit(async ({email}) => {
          setError(false)
          setSent(false)
          try {
            await resetPassword(email)
            setSent(true)
          } catch {
            setError(true)
          }
        })}
      >
        <h1 className="text-xl font-semibold">{t('auth.resetTitle')}</h1>
        <p className="text-sm text-muted-foreground">{t('auth.resetSubtitle')}</p>
        <div className="space-y-1.5">
          <Label htmlFor="reset-email">{t('auth.email')}</Label>
          <Input id="reset-email" type="email" required {...form.register('email')} />
        </div>
        {dataMode === 'demo' ? <p className="text-xs text-muted-foreground">{t('auth.demoHint')}</p> : null}
        {sent ? <p className="text-sm">{t('auth.resetSent')}</p> : null}
        {error ? <p className="text-sm text-destructive" role="alert">{t('auth.resetFailed')}</p> : null}
        <Button type="submit" className="w-full">{t('auth.resetSubmit')}</Button>
        <Link className="block text-sm text-muted-foreground" to="/login">{t('auth.backToLogin')}</Link>
      </form>
    </div>
  )
}
