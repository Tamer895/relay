import * as Alert from '@radix-ui/react-alert-dialog'
import type {ComponentProps, ReactNode} from 'react'
import {cn} from '@/lib/utils'
import {Button} from './button'

export const AlertDialog = Alert.Root

export function AlertDialogContent({className, ...props}: ComponentProps<typeof Alert.Content>) {
  return (
    <Alert.Portal>
      <Alert.Overlay className="fixed inset-0 z-50 bg-black/40" />
      <Alert.Content className={cn('fixed left-1/2 top-1/2 z-50 max-h-[calc(100dvh-1.5rem)] w-[min(100%-1.5rem,28rem)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-lg border bg-background p-5', className)} {...props} />
    </Alert.Portal>
  )
}

export function AlertDialogTitle({className, ...props}: ComponentProps<typeof Alert.Title>) {
  return <Alert.Title className={cn('text-base font-semibold', className)} {...props} />
}
export function AlertDialogDescription({className, ...props}: ComponentProps<typeof Alert.Description>) {
  return <Alert.Description className={cn('mt-1 text-sm text-muted-foreground', className)} {...props} />
}
export function AlertDialogFooter({className, ...props}: ComponentProps<'div'>) {
  return <div className={cn('mt-4 flex justify-end gap-2', className)} {...props} />
}
export function AlertDialogCancel({children}: {children: ReactNode}) {
  return (
    <Alert.Cancel asChild>
      <Button variant="outline">{children}</Button>
    </Alert.Cancel>
  )
}
export function AlertDialogAction({children, onClick}: {children: ReactNode; onClick?: () => void}) {
  return (
    <Alert.Action asChild>
      <Button variant="destructive" onClick={onClick}>
        {children}
      </Button>
    </Alert.Action>
  )
}
