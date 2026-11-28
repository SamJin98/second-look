/* Status messages over the photo, and words for screen readers only. The toast component registers itself here,
   so the app layer never imports UI. */
interface Sink { show(msg: string, ms: number): void; hide(): void; say(msg: string): void }
let sink: Sink | null = null
export function setNotifier(s: Sink | null): void { sink = s }
/* ms = 0 keeps the message until the next one replaces it */
export function notify(msg: string, ms = 2200): void { sink?.show(msg, ms) }
export function hideNotice(): void { sink?.hide() }
export function say(msg: string): void { sink?.say(msg) }
