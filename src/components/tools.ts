import { flushSync } from 'react-dom'
import { createTabsController } from '@ui-sdk/react/tabs'
import { actions } from '@/app/actions'
import type { Tab } from '@/app/store'

/* the three tabs of the side panel */
export const tools = createTabsController()

/* Shows a tab and moves keyboard focus to it: for a button inside a panel, which goes away with its panel. */
export function openTab(t: Tab): void {
  flushSync(() => actions.setTab(t))
  tools.focus()
}
