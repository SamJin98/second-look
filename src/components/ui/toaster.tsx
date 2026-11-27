import { Toast, ToastRegion, ToastTitle } from "@ui-sdk/react/toast"

/* Short status messages over the bottom of the photo. Raise one with toast() from @ui-sdk/react/toast. */
function Toaster() {
  return (
    <ToastRegion side="bottom" align="center" maxVisible={1} shortcut={null} className="pointer-events-none fixed inset-x-0 bottom-16 z-40 flex flex-col items-center gap-2 px-3">
      {() => (
        <Toast className="pointer-events-auto max-w-full rounded-md bg-scope px-3.5 py-1.5 text-center text-scope-foreground shadow-md transition-opacity data-starting-style:opacity-0 data-ending-style:opacity-0 motion-reduce:transition-none">
          <ToastTitle />
        </Toast>
      )}
    </ToastRegion>
  )
}

export { Toaster }
