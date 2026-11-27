import * as React from "react"
import { Collapsible as Root, CollapsiblePanel, CollapsibleTrigger } from "@ui-sdk/react/collapsible"
import { ChevronRightIcon } from "lucide-react"

/* A section that starts closed, for controls most people never need. */
function Fold({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Root className="flex flex-col gap-2">
      <CollapsibleTrigger className="group flex cursor-pointer items-center gap-1 self-start text-xs font-semibold tracking-wider text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <ChevronRightIcon aria-hidden="true" className="size-3.5 transition-transform group-data-open:rotate-90 rtl:rotate-180 motion-reduce:transition-none" />
        {title}
      </CollapsibleTrigger>
      <CollapsiblePanel className="flex flex-col gap-2">{children}</CollapsiblePanel>
    </Root>
  )
}

export { Fold }
