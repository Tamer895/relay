import {zodResolver} from '@hookform/resolvers/zod'
import {Eye, EyeOff} from 'lucide-react'
import {useState} from 'react'
import {useForm} from 'react-hook-form'
import {useTranslation} from 'react-i18next'
import {Link, Navigate, useLocation} from 'react-router-dom'
import {z} from 'zod'
import {useAuth} from '@/hooks/useAuth'
import {Button} from '@/components/ui/button'
import {Input} from '@/components/ui/input'
import {Label} from '@/components/ui/label'
import {dataMode} from '@/services/firebase/client'

const schema = z.object({
  email: z.email(),
  password: z.string().min(1),
})

type FormValues = z.infer<typeof schema>

function authMessage(code: string, t: (key: string) => string) {
  if (code.includes('invalid-credential') || code.includes('wrong-password') || code.includes('user-not-found') || code.includes('invalid-email')) return t('auth.invalidCredential')
  if (code.includes('too-many-requests')) return t('auth.tooMany')
  if (code.includes('network')) return t('auth.network')
  return t('auth.generic')
}

function afterLoginPath(from?: string) {
  if (!from || from === '/') return '/leads'
  return from
}

export function LoginPage() {
  const {t} = useTranslation()
  const {status, signIn} = useAuth()
  const location = useLocation()
  const [visible, setVisible] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const form = useForm<FormValues>({resolver: zodResolver(schema), defaultValues: {email: '', password: ''}})

  if (status === 'signedIn') return <Navigate to={afterLoginPath((location.state as {from?: string} | null)?.from)} replace />
  if (status === 'disabled' || status === 'unprovisioned') return <Navigate to="/leads" replace />

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <form
        className="w-full max-w-sm space-y-4 rounded-lg border p-6"
        onSubmit={form.handleSubmit(async (values) => {
          setError(null)
          try {
            await signIn(values.email, values.password)
          } catch (reason) {
            const code = reason instanceof Error ? reason.message : ''
            setError(authMessage(code, t))
          }
        })}
      >
        <div>
          <img src="/relay-logo.png" alt="Relay" className="h-8 w-auto" />
          <h1 className="mt-2 text-xl font-semibold">{t('auth.title')}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{t('auth.subtitle')}</p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="email">{t('auth.email')}</Label>
          <Input id="email" type="email" autoComplete="username" {...form.register('email')} />
          {form.formState.errors.email ? <p className="text-xs text-destructive">{t('auth.invalidEmail')}</p> : null}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="password">{t('auth.password')}</Label>
          <div className="relative">
            <Input id="password" type={visible ? 'text' : 'password'} autoComplete="current-password" className="pr-10" {...form.register('password')} />
            <button type="button" className="absolute right-2 top-1.5 text-muted-foreground" aria-label={visible ? t('auth.hidePassword') : t('auth.showPassword')} onClick={() => setVisible((value) => !value)}>
              {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
          {form.formState.errors.password ? <p className="text-xs text-destructive">{t('auth.passwordRequired')}</p> : null}
        </div>
        {error ? <p className="text-sm text-destructive" role="alert">{error}</p> : null}
        <Button className="w-full" type="submit" disabled={form.formState.isSubmitting}>
          {t('auth.submit')}
        </Button>
        <Link className="block text-sm text-muted-foreground hover:text-foreground" to="/reset-password">
          {t('auth.forgot')}
        </Link>
        {dataMode === 'demo' ? (
          <div className="rounded-md bg-muted p-3 text-xs text-muted-foreground">
            <p>{t('auth.demoHint')}</p>
            <p>{t('auth.demoOwner')} / DemoOwner123!</p>
            <p>{t('auth.demoManager')} / DemoManager123!</p>
          </div>
        ) : null}
      </form>
    </div>
  )
}
