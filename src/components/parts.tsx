import * as React from 'react'
import { cn } from '@/lib/utils'

export function Group({ className, ...props }: React.ComponentProps<'div'>) {
  return <div className={cn('flex flex-col gap-2', className)} {...props} />
}
/* the dabs of paint that lead the labels take turns: sun, the accent, terracotta */
export const DABS = ['[--dab:var(--sun)]', '[--dab:var(--primary)]', '[--dab:var(--stamp)]'] as const
export function Heading({ className, ...props }: React.ComponentProps<'h3'>) {
  return <h3 className={cn('label dab m-0 text-muted-foreground', className)} {...props} />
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
