// Keeps live screens quick while readings stream in.

/** Runs `fn` as soon as asked, then no more than once per `gap` ms however often it is asked. */
export function atMostEvery(gap: number, fn: () => void) {
  let timer: ReturnType<typeof setTimeout> | undefined
  let last = -Infinity
  return {
    ask() { timer ??= setTimeout(() => { timer = undefined; last = Date.now(); fn() }, Math.max(0, last + gap - Date.now())) },
    stop() { clearTimeout(timer); timer = undefined },
  }
}

const running = new Map<string, { at: number; result: Promise<unknown> }>()

/** Screens asking for the same thing at the same moment share one request. */
export function shared<T>(key: string, load: () => Promise<T>): Promise<T> {
  const now = Date.now()
  const open = running.get(key)
  // an older request may have left before the latest change, so it is not reused
  if (open && now - open.at < 200) return open.result as Promise<T>
  const entry = { at: now, result: load() as Promise<unknown> }
  running.set(key, entry)
  const done = () => { if (running.get(key) === entry) running.delete(key) }
  entry.result.then(done, done)
  return entry.result as Promise<T>
}

/** A comparable form of a loaded result, to skip redrawing when nothing changed. */
export const fingerprint = (value: unknown) => JSON.stringify(value, (_, v) =>
  v instanceof Map || v instanceof Set ? [...v] : typeof v === 'string' && v.length > 2000 ? `${v.length}:${v.slice(-64)}` : v)
