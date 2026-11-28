import * as React from "react"
import { Tabs as TabsPrimitive, TabsList as List, TabsPanel as Panel, TabsTab as Tab } from "@ui-sdk/react/tabs"

import { cn } from "@/lib/utils"

function Tabs({ className, ...props }: React.ComponentProps<typeof TabsPrimitive>) {
  return <TabsPrimitive className={cn("flex min-h-0 flex-1 flex-col", className as string)} {...props} />
}

function TabsList({ className, ...props }: React.ComponentProps<typeof List>) {
  return <List className={cn("grid flex-none auto-cols-fr grid-flow-col border-b border-border", className as string)} {...props} />
}

function TabsTab({ className, ...props }: React.ComponentProps<typeof Tab>) {
  return (
    <Tab
      className={cn(
        "-mb-px cursor-pointer border-b-2 border-transparent px-1 py-2.5 font-semibold text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring data-[selected]:border-primary data-[selected]:text-foreground motion-safe:transition-colors",
        className as string
      )}
      {...props}
    />
  )
}

function TabsPanel({ className, ...props }: React.ComponentProps<typeof Panel>) {
  return <Panel className={cn("flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-3.5 pt-3 pb-5 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring max-desk:overflow-visible", className as string)} {...props} />
}

export { Tabs, TabsList, TabsPanel, TabsTab }
