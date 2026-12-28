import * as DialogPrimitive from '@radix-ui/react-dialog'
import {X} from 'lucide-react'
import type {ComponentProps} from 'react'
import {useTranslation} from 'react-i18next'
import {cn} from '@/lib/utils'

export const Sheet = DialogPrimitive.Root
export const SheetTitle = DialogPrimitive.Title

export function SheetContent({className, children, side = 'left', ...props}: ComponentProps<typeof DialogPrimitive.Content> & {side?: 'left' | 'right'}) {
  const {t} = useTranslation()
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/40" />
      <DialogPrimitive.Content
        className={cn(
          'fixed inset-y-0 z-50 flex w-[min(100%,22rem)] flex-col border bg-background p-4 shadow-sm',
          side === 'left' ? 'left-0' : 'right-0',
          className,
        )}
        aria-describedby={undefined}
        {...props}
      >
        {children}
        <DialogPrimitive.Close className="absolute right-3 top-3 rounded-sm opacity-70 hover:opacity-100" aria-label={t('common.close')}>
          <X className="size-4" />
        </DialogPrimitive.Close>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  )
}
