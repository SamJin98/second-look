import { actions } from '@/app/actions'
import { buildFindings } from '@/app/findings'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'
import { Foot, Group, Heading, Hint } from './parts'
import { useT } from './t'
import { openTab } from './tools'

const pct = (v: number): string => Math.round(v * 100) + '%'
const DOT = { ok: 'rounded-full bg-ok', tip: 'rounded-[2px] bg-tip', warn: 'rotate-45 bg-warn', na: 'rounded-full bg-border' }
const TAG = { ok: 'text-muted-foreground', tip: 'text-tip', warn: 'text-warn', na: 'text-muted-foreground' }

/* What was measured, one line on why, and a switch for each fix. Nothing changes until a switch or Fix all is used. */
export function Diagnose() {
  const { app, t, ph } = useT()
  const base = ph?.base, m = base?.m
  const f = ph && base ? buildFindings(ph, app.lang) : null
  const many = app.photos.filter((p) => !p.sample).length > 1
  return (
    <>
      <div className="flex items-center justify-between gap-2.5">
        <strong data-testid="lead" className="text-[15px]">{f?.lead}</strong>
        {f?.button && (
          <Button size="sm" variant={f.todo ? 'default' : 'outline'} onClick={actions.fixAll}>{t(f.button)}</Button>
        )}
      </div>
      <div className="flex flex-col">
        {f?.rows.map((r) => (
          <div key={r.title} data-k={r.title} data-s={r.dot} data-state={r.state} className="grid grid-cols-[10px_minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-0.5 border-t border-border py-2.5 last:border-b">
            <span aria-hidden="true" className={cn('size-2', DOT[r.dot])} />
            <div className="font-semibold">
              {t(r.title)}
              {r.tag && <small className={cn('ml-2 text-xs font-normal', TAG[r.dot])}>{t(r.tag)}</small>}
            </div>
            {r.control === 'fix' || r.control === 'look'
              ? <Switch aria-label={t(r.title)} checked={r.on} onCheckedChange={() => actions.toggleFinding(r)} />
              : r.control === 'go'
                ? <Button size="sm" onClick={() => openTab('crop')}>{t('go')}</Button>
                : <span />}
            <p className="col-[2/4] m-0 text-[13px] text-muted-foreground">{r.msg}</p>
            {r.fixText && <div className="col-[2/4] font-mono text-xs tabular-nums">{r.fixText}</div>}
          </div>
        ))}
      </div>
      <Group>
        <Heading>{t('h.palette')}</Heading>
        <div className="flex h-6 overflow-hidden rounded-[4px] border border-border">
          {m?.pal.map((p) => {
            const rgb = `rgb(${p.rgb.map((v) => Math.round(v)).join(',')})`
            return <span key={rgb + p.share} title={pct(p.share)} className="min-w-1.5" style={{ flex: p.share, background: rgb }} />
          })}
        </div>
        <Hint>{m && t('pal.note', { a: pct(m.hues.aqua), g: pct(m.hues.green), w: pct(m.hues.warm) })}</Hint>
      </Group>
      <Foot>
        {many && <Button size="sm" onClick={actions.fixEvery}>{t('fixEvery')}</Button>}
        <Button size="sm" onClick={actions.resetPhoto}>{t('reset')}</Button>
      </Foot>
    </>
  )
}
