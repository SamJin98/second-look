import * as React from "react"
import { SegmentedControl as Root, SegmentedControlItem as Item } from "@ui-sdk/react/segmented-control"

import { cn } from "@/lib/utils"

type RootProps = React.ComponentProps<typeof Root>

/* A row of pills where one is chosen: shapes, composition guides. onReselect reports a press on the pill that is
   already chosen, which a radio group itself never reports. */
function Segmented({ className, value, onValueChange, onReselect, ...props }: Omit<RootProps, "value" | "onValueChange"> & {
  value: string
  onValueChange: (value: string) => void
  onReselect?: (value: string) => void
}) {
  const before = React.useRef<string | null>(null)
  return (
    <Root
      className={cn("flex flex-wrap gap-1.5", className as string)}
      value={value}
      onValueChange={(v) => { before.current = null; if (v != null) onValueChange(v) }}
      onPointerDownCapture={() => { before.current = value }}
      onKeyDownCapture={(e) => { before.current = e.key === " " || e.key === "Enter" ? value : null }}
      /* Enter presses a plain button, which a pill was on the original page; the library leaves Enter to forms */
      onKeyDown={(e) => {
        const item = e.key === "Enter" ? (e.target as HTMLElement).closest<HTMLElement>('[data-slot="segmented-control-item"]') : null
        if (item) { e.preventDefault(); item.click() }
      }}
      onClick={(e) => {
        const item = (e.target as HTMLElement).closest<HTMLElement>('[data-slot="segmented-control-item"]')
        const was = before.current
        before.current = null
        if (item && was !== null && item.hasAttribute("data-checked") && was === value) onReselect?.(was)
      }}
      {...props}
    />
  )
}

function SegmentedItem({ className, ...props }: React.ComponentProps<typeof Item>) {
  return (
    <Item
      className={cn(
        "cursor-pointer rounded-full border border-rule-strong bg-transparent px-[11px] py-[3px] text-[13px] outline-none hover:bg-accent data-checked:hover:bg-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card data-checked:border-foreground data-checked:bg-foreground data-checked:font-semibold data-checked:text-background motion-safe:transition-colors",
        className as string
      )}
      {...props}
    />
  )
}

export { Segmented, SegmentedItem }
