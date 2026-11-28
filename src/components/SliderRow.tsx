import * as React from 'react'
import { Slider } from '@/components/ui/slider'

/* A named slider with its number on the right. The number is the text a screen reader hears for the value.
   Memoized: a panel holds some twenty of these and a drag changes one, so pass handlers that keep their identity. */
export const SliderRow = React.memo(function SliderRow({ label, text, scope, ...props }: Omit<React.ComponentProps<typeof Slider>, 'aria-label' | 'aria-labelledby' | 'format'> & {
  label: string
  text: string
  /* The id of a heading that the label only makes sense under, like Saturation under Sky and water. */
  scope?: string
}) {
  const id = React.useId()
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-2">
      <span id={id} className="text-[13px]">{label}</span>
      <span aria-hidden="true" data-slot="readout" className="min-w-[4ch] text-right font-mono text-[11px] text-muted-foreground tabular-nums">{text}</span>
      <Slider className="col-span-2" aria-labelledby={scope ? `${scope} ${id}` : id} format={text ? () => text : undefined} {...props} />
    </div>
  )
})
