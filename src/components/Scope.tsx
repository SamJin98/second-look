import * as React from 'react'
import { attachHist } from '@/app/renderer'
import type { Topic } from '@/app/store'
import { cn } from '@/lib/utils'
import { useT } from './t'

const CLIP: readonly Topic[] = ['clip']
const p1 = (v: number): string => (v * 100).toFixed(1) + '%'

/* The histogram of what is on screen, always on a dark ground, with how much is clipped at each end. */
export function Scope() {
  const { app, t } = useT(CLIP)
  const ref = React.useRef<HTMLCanvasElement>(null)
  React.useEffect(() => (ref.current ? attachHist(ref.current) : undefined), [])
  const clip = app.clip, hi = clip?.hi ?? 0, lo = clip?.lo ?? 0, hot = 'text-[#f39a7b]'
  return (
    <div className="flex-none rounded-t-[9px] bg-scope px-2.5 pt-2 pb-1.5">
      <canvas ref={ref} width={640} height={152} role="img" aria-label={t('a.hist')} className="block h-[76px] w-full" />
      <div className="mt-[3px] flex min-h-[18px] justify-between font-mono text-[11px] text-[#aaadad] tabular-nums [&:lang(zh)]:text-xs">
        <span className={cn(lo > 0.004 && hot)}>{clip && (lo > 0.004 ? t('hist.loClip', { p: p1(lo) }) : t('hist.lo'))}</span>
        <span className={cn(hi > 0.004 && hot)}>{clip && (hi > 0.004 ? t('hist.hiClip', { p: p1(hi) }) : t('hist.hi'))}</span>
      </div>
    </div>
  )
}
