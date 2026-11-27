import * as React from "react"
import { SegmentedControl as Root, SegmentedControlItem as Item } from "@ui-sdk/react/segmented-control"

import { cn } from "@/lib/utils"

/* A row of pills where one is chosen: shapes, composition guides. */
function Segmented({ className, ...props }: React.ComponentProps<typeof Root>) {
  return <Root className={cn("flex flex-wrap gap-1.5", className as string)} {...props} />
}

function SegmentedItem({ className, ...props }: React.ComponentProps<typeof Item>) {
  return (
    <Item
      className={cn(
        "cursor-pointer rounded-full border border-border px-2.5 py-0.5 text-[0.8125rem] outline-none transition-colors hover:border-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card data-checked:border-foreground data-checked:bg-foreground data-checked:text-background",
        className as string
      )}
      {...props}
    />
  )
}

export { Segmented, SegmentedItem }
