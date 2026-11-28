import * as React from "react"
import { Tooltip as Root, TooltipContent as Content, TooltipTrigger } from "@ui-sdk/react/tooltip"

import { cn } from "@/lib/utils"

/* The tip is the trigger's accessible name, for buttons that show only an icon or a single letter. */
function Tooltip({ label, children }: { label: string; children: React.ReactElement }) {
  return (
    <Root type="label">
      <TooltipTrigger render={children} />
      <TooltipContent sideOffset={6}>{label}</TooltipContent>
    </Root>
  )
}

function TooltipContent({ className, ...props }: React.ComponentProps<typeof Content>) {
  return (
    <Content
      className={cn(
        "rounded-full border border-[#afaba3] bg-foreground px-3 py-1 text-xs font-semibold text-background dark:border-foreground data-closed:opacity-0 motion-safe:transition-opacity",
        className as string
      )}
      {...props}
    />
  )
}

export { Tooltip }
