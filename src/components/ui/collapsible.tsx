import * as React from "react"
import { Collapsible as Root, CollapsiblePanel, CollapsibleTrigger } from "@ui-sdk/react/collapsible"
import { ChevronRightIcon } from "lucide-react"

/* A section that starts closed, for controls most people never need. */
function Fold({ title, open, onOpenChange, children }: { title: string; open: boolean; onOpenChange: (open: boolean) => void; children: React.ReactNode }) {
  return (
    <Root open={open} onOpenChange={(v) => onOpenChange(v)}>
      <CollapsibleTrigger className="group flex cursor-pointer items-center gap-1 text-xs font-semibold tracking-[0.08em] text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <ChevronRightIcon aria-hidden="true" className="size-3.5 group-data-open:rotate-90 motion-safe:transition-transform rtl:rotate-180" />
        {title}
      </CollapsibleTrigger>
      <CollapsiblePanel className="mt-2 flex flex-col gap-2">{children}</CollapsiblePanel>
    </Root>
  )
}

export { Fold }
