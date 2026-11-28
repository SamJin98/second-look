import * as React from 'react'

/* Shows a canvas that the app layer owns and draws on its own schedule. React only places it. */
export function CanvasHost({ canvas, className }: { canvas: HTMLCanvasElement; className?: string }) {
  const ref = React.useRef<HTMLSpanElement>(null)
  React.useLayoutEffect(() => {
    const host = ref.current
    if (!host) return
    host.replaceChildren(canvas)
    return () => { if (canvas.parentNode === host) host.removeChild(canvas) }
  }, [canvas])
  return <span ref={ref} className={className} />
}
