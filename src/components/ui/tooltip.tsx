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
        "rounded-[6px] bg-scope px-2.5 py-1 text-xs text-scope-foreground shadow-md data-closed:opacity-0 motion-safe:transition-opacity",
        className as string
      )}
      {...props}
    />
  )
}

export { Tooltip }
