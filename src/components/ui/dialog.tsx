import * as React from "react"
import { Dialog, DialogBackdrop as Backdrop, DialogClose, DialogContent as Content, DialogTitle } from "@ui-sdk/react/dialog"

import { cn } from "@/lib/utils"

function DialogBackdrop({ className, ...props }: React.ComponentProps<typeof Backdrop>) {
  return <Backdrop className={cn("fixed inset-0 z-30 bg-scope/88", className as string)} {...props} />
}

function DialogContent({ className, ...props }: React.ComponentProps<typeof Content>) {
  return (
    <Content
      className={cn(
        "fixed inset-0 z-30 m-auto flex h-fit max-h-[calc(100%-40px)] w-[calc(100%-40px)] max-w-[520px] flex-col gap-3 rounded-[10px] border border-border bg-card p-4 text-card-foreground outline-none backdrop:bg-transparent",
        className as string
      )}
      {...props}
    />
  )
}

export { Dialog, DialogBackdrop, DialogClose, DialogContent, DialogTitle }
