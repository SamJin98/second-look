import { tr } from '@/i18n'
import type { Key } from '@/i18n'
import { useApp } from '@/app/store'
import type { Topic } from '@/app/store'

/* the session and a tr() bound to its language */
export function useT(only?: readonly Topic[]) {
  const app = useApp(only)
  const t = (key: Key, vars?: Record<string, string | number>): string => tr(app.lang, key, vars)
  return { app, t, ph: app.photos[app.cur] }
}
