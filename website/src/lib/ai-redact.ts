// What is sent to the AI service carries no identities: people become codes, and contact details,
// links and map positions are removed. The codes are turned back into names on the user's screen.
export interface Person { id: string; name: string; role: string }

/** Words that appear in some account names but are ordinary language. */
const ORDINARY = new Set(['user', 'test', 'sample', 'patient', 'doctor', 'admin', 'new', 'the', 'and', 'one', 'two', 'care', 'team'])

const hash = (s: string) => {
  let h = 2166136261
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  return (h >>> 0).toString(36).toUpperCase().padStart(4, '0').slice(-4)
}
const literal = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const strip = (text: string) => text
  .replace(/\b(https?:\/\/|www\.)\S+/gi, '[link]')
  .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[email]')
  .replace(/-?\d{1,3}\.\d{4,}\s*,\s*-?\d{1,3}\.\d{4,}/g, '[location]')
  // eight or more digits in a row is a phone number, unless it is a date
  .replace(/(?<![\w./])\+?\d(?:[ ()-]?\d){7,14}(?![\w./])/g, (m) => (/^\d{4}-\d{2}-\d{2}$/.test(m) ? m : '[phone]'))

export function codebook(people: Person[]) {
  const codes = new Map<string, string>()
  const names: Record<string, string> = {}
  const ids: Record<string, string> = {}
  for (const p of [...people].sort((a, b) => a.id.localeCompare(b.id))) {
    const base = `${p.role === 'doctor' ? 'DR' : p.role === 'admin' ? 'AD' : 'PT'}-${hash(p.id)}`
    let code = base
    for (let n = 2; names[code]; n++) code = base + n
    codes.set(p.id, code)
    names[code] = p.name
    ids[code] = p.id
  }

  const words = new Map<string, Set<string>>()
  for (const p of people) {
    const parts = p.name.split(/\s+/).filter((w) => w.length >= 3 && !ORDINARY.has(w.toLowerCase().replace(/\.$/, '')) && !/^dr\.?$/i.test(w))
    for (const w of [p.name.trim(), ...parts]) {
      if (w.length < 2) continue
      const key = w.toLowerCase()
      if (!words.has(key)) words.set(key, new Set())
      words.get(key)!.add(codes.get(p.id)!)
    }
  }
  // longest first, so a full name is replaced before the first name inside it
  const list = [...words.keys()].sort((a, b) => b.length - a.length)
  const named = list.length ? new RegExp(`(?<![\\p{L}\\p{N}])(?:${list.map(literal).join('|')})(?![\\p{L}\\p{N}])`, 'giu') : null

  return {
    names,
    code: (id: string) => codes.get(id) ?? 'someone',
    id: (code: string) => ids[code.trim().toUpperCase()] as string | undefined,
    hide: (text: string) => {
      const clean = strip(text)
      return named ? clean.replace(named, (m) => [...words.get(m.toLowerCase())!].join(' or ')) : clean
    },
    show: (text: string) => text.replace(/\b(?:PT|DR|AD)-[0-9A-Z]{4,6}\b/gi, (c) => names[c.toUpperCase()] ?? c),
  }
}
export type Codebook = ReturnType<typeof codebook>
