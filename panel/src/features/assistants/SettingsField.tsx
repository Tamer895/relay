import type {ReactNode} from 'react'
import {Label} from '@/components/ui/label'

export function SettingsField({
  label,
  hint,
  htmlFor,
  children,
}: {
  label: string
  hint?: string
  htmlFor?: string
  children: ReactNode
}) {
  return (
    <div className="grid gap-2 border-b py-5 last:border-b-0 md:grid-cols-[minmax(0,240px)_minmax(0,1fr)] md:items-start md:gap-8">
      <div className="min-w-0">
        <Label htmlFor={htmlFor}>{label}</Label>
        {hint ? <p className="mt-1.5 text-[13px] leading-5 text-muted-foreground">{hint}</p> : null}
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  )
}
