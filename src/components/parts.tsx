import * as React from 'react'
import { cn } from '@/lib/utils'

export function Group({ className, ...props }: React.ComponentProps<'div'>) {
  return <div className={cn('flex flex-col gap-2', className)} {...props} />
}
export function Heading({ className, ...props }: React.ComponentProps<'h3'>) {
  return <h3 className={cn('m-0 text-xs font-semibold tracking-[0.08em] text-muted-foreground', className)} {...props} />
}
export function Hint({ className, ...props }: React.ComponentProps<'p'>) {
  return <p className={cn('m-0 text-xs text-muted-foreground', className)} {...props} />
}
export function Foot({ className, ...props }: React.ComponentProps<'div'>) {
  return <div className={cn('flex flex-wrap gap-2', className)} {...props} />
}
export const Tiles = ({ className, ...props }: React.ComponentProps<'div'>) => (
  <div className={cn('grid grid-cols-3 gap-x-2 gap-y-2.5', className)} {...props} />
)
