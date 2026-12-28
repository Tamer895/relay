import * as DialogPrimitive from '@radix-ui/react-dialog'
import {X} from 'lucide-react'
import type {ComponentProps} from 'react'
import {useTranslation} from 'react-i18next'
import {cn} from '@/lib/utils'

export const Dialog = DialogPrimitive.Root

export function DialogContent({className, children, ...props}: ComponentProps<typeof DialogPrimitive.Content>) {
  const {t} = useTranslation()
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/40" />
      <DialogPrimitive.Content
        className={cn('fixed left-1/2 top-1/2 z-50 max-h-[calc(100dvh-1.5rem)] w-[min(100%-1.5rem,32rem)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-lg border bg-background p-5 shadow-sm', className)}
        {...props}
      >
        {children}
        <DialogPrimitive.Close className="absolute right-3 top-3 rounded-sm opacity-70 hover:opacity-100 focus-visible:outline-2" aria-label={t('common.close')}>
          <X className="size-4" />
        </DialogPrimitive.Close>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  )
}

export function DialogHeader({className, ...props}: ComponentProps<'div'>) {
  return <div className={cn('mb-4 flex flex-col gap-1 pr-6', className)} {...props} />
}
export function DialogTitle({className, ...props}: ComponentProps<typeof DialogPrimitive.Title>) {
  return <DialogPrimitive.Title className={cn('text-base font-semibold', className)} {...props} />
}
export function DialogDescription({className, ...props}: ComponentProps<typeof DialogPrimitive.Description>) {
  return <DialogPrimitive.Description className={cn('text-sm text-muted-foreground', className)} {...props} />
}
