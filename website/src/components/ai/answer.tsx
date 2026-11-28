'use client'

// An assistant answer laid out in sections, revealed at a steady pace while it streams.
import { Fragment, useEffect, useRef, useState } from 'react'
import { blocks } from '@/lib/ai-format'

/** Text arrives in lumps; this lets it flow onto the screen evenly, catching up faster the further behind it is. */
function useSteady(text: string, streaming: boolean) {
  const [length, setLength] = useState(streaming ? 0 : text.length)
  const target = useRef(text.length)
  target.current = text.length
  const behind = length < text.length
  useEffect(() => {
    if (!behind) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return setLength(target.current)
    let frame = requestAnimationFrame(function step() {
      setLength((n) => Math.min(target.current, n + Math.max(2, Math.ceil((target.current - n) / 14))))
      frame = requestAnimationFrame(step)
    })
    return () => cancelAnimationFrame(frame)
  }, [behind])
  return text.slice(0, Math.min(length, text.length))
}

function Line({ text, sources }: { text: string; sources: Record<string, string> }) {
  return <>{text.split(/(\[\d{1,2}\])/).map((part, i) => {
    const n = part.match(/^\[(\d+)\]$/)?.[1]
    if (n == null) return <Fragment key={i}>{part}</Fragment>
    return sources[n]
      ? <sup key={i} title={sources[n]} className="ml-0.5 inline-grid size-4 place-items-center rounded-full bg-green/15 font-mono text-[9px] font-bold text-green">{n}</sup>
      : null
  })}</>
}

export default function Answer({ text, streaming, sources }: { text: string; streaming: boolean; sources: Record<string, string> }) {
  const shown = useSteady(text, streaming)
  const writing = streaming || shown.length < text.length
  const root = useRef<HTMLDivElement>(null)
  // the conversation follows the words as they appear, unless you have scrolled up to read
  useEffect(() => {
    const view = root.current?.closest<HTMLElement>('.overflow-y-auto')
    if (view && shown.length < text.length && view.scrollHeight - view.scrollTop - view.clientHeight < 90) view.scrollTop = view.scrollHeight
  }, [shown.length, text.length])
  return (
    <div ref={root} className="space-y-2 text-sm leading-relaxed">
      {blocks(shown).map((b, i) => b.type === 'title' ? (
        <h4 key={i} className="gp-rise pt-1 text-[11px] font-bold tracking-[0.12em] text-muted-foreground uppercase">{b.text}</h4>
      ) : b.type === 'list' ? (
        <ul key={i} className="gp-rise space-y-1.5">
          {b.items.map((item, k) => (
            <li key={k} className="flex gap-2.5 rounded-xl bg-background px-3 py-2 shadow-[0_0_0_1px_rgba(23,18,13,0.07)]">
              {b.ordered ? <b className="font-mono text-xs leading-relaxed text-green">{k + 1}</b> : <i className="mt-[7px] size-1.5 shrink-0 rounded-full bg-green" />}
              <span className="min-w-0 flex-1"><Line text={item} sources={sources} /></span>
            </li>
          ))}
        </ul>
      ) : b.label ? (
        <p key={i} className="gp-rise rounded-xl border border-green/30 bg-green/[0.08] px-3 py-2"><b className="mr-1.5 text-green">{b.label}:</b><Line text={b.text} sources={sources} /></p>
      ) : (
        <p key={i} className={i === 0 ? 'gp-rise font-semibold' : 'gp-rise'}><Line text={b.text} sources={sources} /></p>
      ))}
      {writing && <span aria-hidden="true" className="gp-blink inline-block h-4 w-[3px] rounded-full bg-green" />}
    </div>
  )
}
