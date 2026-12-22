import { useState } from 'react'
import { useMutation, useQuery } from 'convex/react'
import { makeFunctionReference } from 'convex/server'
import { PLACES } from '../places'
import { Hd, load } from '../ui'

type Day = { day: string; slug: string; clear: boolean; rain: boolean; sundog: boolean; rainbow: boolean; saw?: string[] }
const saw = makeFunctionReference<'mutation', { day: string; slug: string; kind: 'sundog' | 'rainbow' }>('log:saw')
const ratings = makeFunctionReference<'query', { me: string }, { at: number; value: number; mine: boolean }[]>('log:ratings')
const year = makeFunctionReference<'query', Record<string, never>, Day[]>('log:year')
const KINDS = [['sundog', 'Sundog chance', '#FFE29A'], ['rainbow', 'Rainbow chance', '#E8828C'], ['rain', 'Rain', '#8DB8E8'], ['clear', 'Clear night', '#3B2F5B']] as const

function LogView() {
  const [place, setPlace] = useState(() => PLACES.find((p) => p.id === load('sundog.place', 'cashmere')) ?? PLACES[0])
  const days = useQuery(year, {})
  const mine = new Map((days ?? []).filter((d) => d.slug === place.id).map((d) => [d.day, d]))
  const now = new Date(Date.now() + 10 * 3_600_000)
  const y = now.getUTCFullYear()
  const mark = useMutation(saw)
  const rated = useQuery(ratings, { me: load('sundog.me', '') })
  const today = mine.get(now.toISOString().slice(0, 10))
  const asking = (['sundog', 'rainbow'] as const).filter((k) => today?.[k] && !today.saw?.includes(k))
  return (
    <>
      <Hd title="Sky log" sub={`${place.name} · ${y}`} />
      <div className="m20 places" role="group" aria-label="Place">
        {PLACES.map((p) => <button key={p.id} className={`pill ${p === place ? 'on' : ''}`} aria-pressed={p === place} onClick={() => setPlace(p)}>{p.name}</button>)}
      </div>
      <div className="c">
        <div className="stat">{KINDS.map(([k, label]) => <div key={k}><b>{[...mine.values()].filter((d) => d.day.startsWith(String(y)) && d[k]).length}</b>{label}</div>)}</div>
        <p className="s">{days === undefined ? 'Loading…' : KINDS.map(([k, label, c]) => <span key={k} style={{ marginRight: 8, whiteSpace: 'nowrap' }}><i style={{ display: 'inline-block', width: 10, height: 10, background: c }} /> {label}</span>)}</p>
      </div>
      {today && asking.map((k) => (
        <div className="c y" key={k}>
          <div className="row">
            <div className="t">Did you see a {k} today?</div>
            <button className="tg" onClick={() => mark({ day: today.day, slug: place.id, kind: k })}>I saw it</button>
          </div>
        </div>
      ))}
      <div className="c">
        <div className="t">Seen this year</div>
        <p className="s">{(['sundog', 'rainbow'] as const).map((k) => `${[...mine.values()].filter((d) => d.saw?.includes(k)).length} ${k}s`).join(', ')}</p>
        {!!rated?.length && <p className="s">Sunset ratings: {rated.slice(0, 8).map((r) => `${new Date(r.at).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', timeZone: 'Australia/Brisbane' })} ${r.value}★ (${r.mine ? 'you' : 'partner'})`).join(' · ')}</p>}
      </div>
      {Array.from({ length: now.getUTCMonth() + 1 }, (_, i) => now.getUTCMonth() - i).map((m) => (
        <div className="c" key={m}>
          <div className="t">{new Date(Date.UTC(y, m, 15)).toLocaleDateString('en-AU', { month: 'long', timeZone: 'UTC' })}</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 4, marginTop: 8 }}>
            {Array.from({ length: new Date(Date.UTC(y, m + 1, 0)).getUTCDate() }, (_, i) => {
              const d = mine.get(new Date(Date.UTC(y, m, i + 1)).toISOString().slice(0, 10))
              const hit = d ? KINDS.filter(([k]) => d[k]) : []
              const text = `${i + 1}: ${hit.map((h) => h[1]).join(', ') || (d ? 'quiet' : 'no record')}`
              return <div key={i} role="img" aria-label={text} title={text} style={{ aspectRatio: '1', background: hit[0]?.[2] ?? (d ? '#F7E4D4' : '#FBF1E8'), color: hit[0]?.[0] === 'clear' ? '#FFF6E9' : '#3B2F5B', font: '700 11px Nunito', display: 'grid', placeItems: 'center' }}>{i + 1}</div>
            })}
          </div>
        </div>
      ))}
    </>
  )
}

export default function Log() {
  if (!import.meta.env.VITE_CONVEX_URL) return <Hd title="Sky log" sub="The log needs Convex." />
  return <LogView />
}
