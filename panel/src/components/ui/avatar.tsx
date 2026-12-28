import * as AvatarPrimitive from '@radix-ui/react-avatar'
import {cn} from '@/lib/utils'

export function Avatar({name, src, className}: {name: string; src?: string | null; className?: string}) {
  const initials = name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('')
  return (
    <AvatarPrimitive.Root className={cn('inline-flex size-8 items-center justify-center overflow-hidden rounded-full bg-muted text-xs font-medium', className)}>
      {src ? <AvatarPrimitive.Image src={src} alt="" className="size-full object-cover" /> : null}
      <AvatarPrimitive.Fallback>{initials || '?'}</AvatarPrimitive.Fallback>
    </AvatarPrimitive.Root>
  )
}
