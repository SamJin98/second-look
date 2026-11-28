import { announce } from "@ui-sdk/core"
import { Toast, ToastRegion, ToastTitle, toast } from "@ui-sdk/react/toast"

import { setNotifier } from "@/app/notify"

/* One message at a time, as on the original page: a new one replaces the one showing. The clock is a plain timer,
   as it was there: the library's own stops while the window is inactive or the pointer is over the message. */
const ID = "status"
let timer = 0
setNotifier({
  show: (msg, ms) => {
    clearTimeout(timer)
    toast(msg, { id: ID, duration: Infinity })
    if (ms) timer = window.setTimeout(() => toast.dismiss(ID), ms)
  },
  hide: () => { clearTimeout(timer); toast.dismiss() },
  say: (msg) => announce(msg),
})

/* Short status messages over the bottom of the photo. They hold nothing to act on and go by themselves, so the
   tab stop the library gives a toast is taken away, as the original message had none. The empty region is not
   laid out: a box anchored to the stage makes the browser lay the page out twice after every change. */
function Toaster({ label }: { label: string }) {
  return (
    <ToastRegion aria-label={label} side="bottom" align="center" maxVisible={1} shortcut={null} className="pointer-events-none fixed [&:not(:has([data-slot=toast]))]:hidden inset-x-3 top-auto bottom-16 m-0 translate-none flex h-auto w-auto flex-col items-center overflow-visible border-0 bg-transparent p-0 text-inherit supports-[anchor-name:--stage]:right-[calc(anchor(right)+12px)] supports-[anchor-name:--stage]:bottom-[calc(anchor(bottom)+54px)] supports-[anchor-name:--stage]:left-[calc(anchor(left)+12px)] supports-[anchor-name:--stage]:[position-anchor:--stage]">
      {() => (
        <Toast
          render={(props) => <li {...props} tabIndex={-1} />}
          className="max-w-full rounded-[18px] border border-[#afaba3] bg-ink px-4 py-1.5 text-center font-semibold text-paper data-ending-style:hidden"
        >
          <ToastTitle />
        </Toast>
      )}
    </ToastRegion>
  )
}

export { Toaster }
