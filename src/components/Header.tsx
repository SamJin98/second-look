import { outSize } from '@/engine'
import { actions } from '@/app/actions'
import { SHELL } from '@/app/store'
import type { Topic } from '@/app/store'
import { Button } from '@/components/ui/button'
import { Tooltip } from '@/components/ui/tooltip'
import { useT } from './t'

const Sun = () => (
  <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
    <circle cx="12" cy="12" r="4.2" />
    <path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6" />
  </svg>
)
const Moon = () => (
  <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
    <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z" />
  </svg>
)

const EDITS: readonly Topic[] = ['crop', 'adjust']

/* its own component: the size follows the crop box while it is dragged, and nothing else in the header does.
   In one column it is its own layer too: there it sits on the band's brushed edge, which would be painted again with every number. */
function Sizes() {
  const { ph } = useT(EDITS)
  if (!ph) return null
  const size = outSize(ph.w, ph.h, ph.angle, ph.crop)
  return <span data-testid="sizes" className="max-desk:will-change-transform">{`${ph.w}×${ph.h} → ${size[0]}×${size[1]}`}</span>
}

export function Header() {
  const { app, t, ph } = useT(SHELL)
  const many = app.photos.filter((p) => !p.sample).length > 1
  const busy = !!app.saving, s = app.saving
  const name = ph ? (ph.sample ? t('sampleName') : ph.name) : ''
  return (
    <header className="band mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 py-2.5 [grid-area:bar] max-desk:gap-x-3 max-desk:py-2">
      <div className="flex items-baseline gap-2 whitespace-nowrap [--dab:var(--sun)]">
        <span className="dab flex items-center gap-2 text-[23px] leading-none font-[740] tracking-[-0.032em] before:h-[15px]! before:w-[17px]! max-desk:text-[21px] max-[380px]:before:hidden">Second Look</span>
        {app.lang === 'zh' && <span className="font-semibold text-muted-foreground">第二眼</span>}
      </div>
      {/* the name gives way, the sizes stay */}
      <div className="flex min-w-0 flex-[1_1_160px] items-baseline overflow-hidden font-mono text-[11px] whitespace-nowrap text-muted-foreground tabular-nums max-desk:order-3 max-desk:basis-full">
        {ph && (
          <>
            <b title={name} className="mr-2.5 min-w-0 overflow-hidden font-sans text-[13px] font-semibold font-stretch-normal text-ellipsis text-foreground">{name}</b>
            <Sizes />
          </>
        )}
      </div>
      <div className="ml-auto flex flex-wrap items-center gap-2">
        <Tooltip label={t('a.lang')}>
          <Button variant="ghost" size="icon" lang={app.lang === 'zh' ? 'en' : 'zh-CN'} onClick={actions.toggleLang}>
            {app.lang === 'zh' ? 'EN' : '中'}
          </Button>
        </Tooltip>
        <Tooltip label={t('a.theme')}>
          <Button variant="ghost" size="icon" onClick={actions.toggleTheme}>
            {app.dark ? <Sun /> : <Moon />}
          </Button>
        </Tooltip>
        {many && app.canZip && (
          <Button disabled={busy} focusableWhenDisabled onClick={() => { void actions.saveAll() }}>
            {s?.which === 'all' ? t('busyN', { i: s.i, n: s.n }) : t('saveAll')}
          </Button>
        )}
        <Button variant="default" disabled={busy} focusableWhenDisabled onClick={() => { void actions.save() }}>
          {s?.which === 'one' && s.p > 0 ? t('busy', { p: s.p }) : t('save')}
        </Button>
      </div>
    </header>
  )
}
