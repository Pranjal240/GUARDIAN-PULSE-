// Turns an assistant answer into titled sections, lists and paragraphs, as it arrives.
export type Block =
  | { type: 'title'; text: string }
  | { type: 'list'; ordered: boolean; items: string[] }
  | { type: 'text'; text: string; label?: string }

export function blocks(answer: string): Block[] {
  const out: Block[] = []
  for (const raw of answer.split('\n')) {
    const line = raw.trim()
    if (!line) continue
    const bullet = line.match(/^(?:[•*-]|(\d{1,2})[.)])(?:\s+|$)(.*)$/)
    if (bullet) {
      const ordered = Boolean(bullet[1]), item = bullet[2].trim()
      if (!item) continue
      const last = out.at(-1)
      if (last?.type === 'list' && last.ordered === ordered) last.items.push(item)
      else out.push({ type: 'list', ordered, items: [item] })
      continue
    }
    // a short line ending in a colon, or marked as a heading, names the section that follows
    const title = line.match(/^#{1,4}\s+(.+?):?$/) ?? line.match(/^([A-Za-z][^:.!?]{0,38}):$/)
    if (title) { out.push({ type: 'title', text: title[1] }); continue }
    const labelled = line.match(/^(Next step|Summary|Why|Advice|Warning|Note):\s+(.+)$/i)
    out.push(labelled ? { type: 'text', label: labelled[1], text: labelled[2] } : { type: 'text', text: line })
  }
  return out
}
