// Which people come first in a list.
export type Order = 'active' | 'name'
type Person = { name: string; last_active: string | null }

const seen = (p: Person) => (p.last_active ? Date.parse(p.last_active) || 0 : 0)

/** Signed in and using the app: an open patient panel reports every 20 seconds. */
export const isActiveNow = (p: Person, now: number) => now - seen(p) < 5 * 60_000

/**
 * 'active': those here now, then everyone else; within each group the most urgent, then the most
 * recently seen (never signed in last). 'name': alphabetical.
 */
export function byOrder<T>(order: Order, now: number, person: (item: T) => Person, urgency: (item: T) => number = () => 0) {
  return (a: T, b: T) => {
    const [x, y] = [person(a), person(b)]
    if (order === 'name') return x.name.localeCompare(y.name)
    return Number(isActiveNow(y, now)) - Number(isActiveNow(x, now)) || urgency(a) - urgency(b) || seen(y) - seen(x) || x.name.localeCompare(y.name)
  }
}
