import * as React from 'react'
import { actions } from '@/app/actions'
import { SHELL } from '@/app/store'
import type { Tab } from '@/app/store'
import { Tabs, TabsList, TabsPanel, TabsTab } from '@/components/ui/tabs'
import { ColorPanel } from './ColorPanel'
import { CropPanel } from './CropPanel'
import { Diagnose } from './Diagnose'
import { Scope } from './Scope'
import { useT } from './t'
import { tools } from './tools'

/* A panel is unmounted while another tab shows. The original page only hid it, which kept how far it was scrolled. */
const scrolled: Record<Tab, number> = { diag: 0, color: 0, crop: 0 }
function Pane({ value, children }: { value: Tab; children: React.ReactNode }) {
  const restore = React.useCallback((el: HTMLDivElement | null) => { if (el) el.scrollTop = scrolled[value] }, [value])
  return <TabsPanel ref={restore} value={value} onScroll={(e) => { scrolled[value] = e.currentTarget.scrollTop }}>{children}</TabsPanel>
}

export function Side() {
  const { app, t } = useT(SHELL)
  return (
    /* In one column the panel lies on the page's painted ground. Its own layer there keeps a slider's step from
       painting that ground again underneath it. */
    <aside className="flex min-h-0 flex-col overflow-hidden rounded-lg border border-rule-strong bg-card [grid-area:side] max-desk:mt-3 max-desk:overflow-visible max-desk:will-change-transform">
      <Scope />
      <Tabs controller={tools} value={app.tab} onValueChange={(v) => { if (v) actions.setTab(v as Tab) }}>
        <TabsList aria-label={t('a.tabs')}>
          <TabsTab value="diag">{t('tab.diag')}</TabsTab>
          <TabsTab value="color">{t('tab.color')}</TabsTab>
          <TabsTab value="crop">{t('tab.crop')}</TabsTab>
        </TabsList>
        <Pane value="diag"><Diagnose /></Pane>
        <Pane value="color"><ColorPanel /></Pane>
        <Pane value="crop"><CropPanel /></Pane>
      </Tabs>
    </aside>
  )
}
