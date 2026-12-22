import { useState } from 'react'
import { useMutation, useQuery } from 'convex/react'
import { makeFunctionReference } from 'convex/server'
import { MoonPhase, SearchMoonPhase } from 'astronomy-engine'
import { PLACES } from '../places'
import { PixelMoon } from '../sky/NightCards'
import { Hd, load, save } from '../ui'

type Day = { day: string; slug: string; clear: boolean; rain: boolean; sundog: boolean; rainbow: boolean; saw?: string[] }
const year = makeFunctionReference<'query', Record<string, never>, Day[]>('log:year')
const cloudsToday = makeFunctionReference<'query', { slug: string }, string[]>('log:cloudsToday')
const saw = makeFunctionReference<'mutation', { day: string; slug: string; kind: 'sundog' | 'rainbow' }>('log:saw')
const ratings = makeFunctionReference<'query', { me: string }, { at: number; value: number; mine: boolean }[]>('log:ratings')

// Little pixel icons as [x, y, width, height, colour] on a 9 by 9 grid.
type Px = [number, number, number, number, string]
const P = '#3B2F5B'
const Y = '#FFE29A'
const ICONS: Record<string, Px[]> = {
  clear: [[2, 1, 3, 1, Y], [1, 2, 2, 5, Y], [2, 7, 3, 1, Y], [3, 6, 3, 1, Y], [7, 1, 1, 3, '#FFF6E9'], [6, 2, 3, 1, '#FFF6E9']],
  sundog: [[3, 2, 3, 5, '#F2A65A'], [2, 3, 5, 3, '#F2A65A'], [0, 4, 1, 1, '#E8828C'], [8, 4, 1, 1, '#E8828C']],
  rainbow: [[2, 2, 5, 1, '#E8828C'], [1, 3, 1, 4, '#E8828C'], [7, 3, 1, 4, '#E8828C'], [3, 4, 3, 1, '#F2A65A'], [2, 5, 1, 2, '#F2A65A'], [6, 5, 1, 2, '#F2A65A']],
  rain: [[4, 1, 1, 2, P], [3, 3, 3, 1, P], [2, 4, 5, 3, P], [3, 7, 3, 1, P], [3, 4, 1, 2, '#DCEBFF']],
  cloud: [[3, 2, 3, 1, '#B9A8DB'], [2, 3, 5, 1, '#B9A8DB'], [1, 4, 7, 3, '#B9A8DB']],
}
const Icon = ({ name, size = 18 }: { name: string; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 9 9" shapeRendering="crispEdges" aria-hidden="true">{ICONS[name].map(([x, y, w, h, f], i) => <rect key={i} x={x} y={y} width={w} height={h} fill={f} />)}</svg>
)
const TILES: Record<string, [label: string, background: string]> = { clear: ['Clear night', P], sundog: ['Sundog', Y], rainbow: ['Rainbow', '#F9D5CF'], rain: ['Rain', '#B9A8DB'], cloud: ['Cloudy or quiet', '#F6E3D0'] }
// Everything a day is remembered for, rarest first. The first one colours the tile.
const kindsOf = (d: Day) => {
  const all = [d.saw?.includes('sundog') && 'sundog', d.saw?.includes('rainbow') && 'rainbow', d.rain && 'rain', d.clear && 'clear'].filter(Boolean) as string[]
  return all.length ? all : ['cloud']
}

function Calendar({ days }: { days: Map<string, Day> }) {
  const now = new Date(Date.now() + 10 * 3_600_000) // Queensland time
  const [back, setBack] = useState(0)
  const first = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1))
  const [y, m] = [first.getUTCFullYear(), first.getUTCMonth()]
  const month = first.toLocaleDateString('en-AU', { month: 'long', year: 'numeric', timeZone: 'UTC' })
  const length = new Date(Date.UTC(y, m + 1, 0)).getUTCDate()
  const keys = Array.from({ length }, (_, i) => new Date(Date.UTC(y, m, i + 1)).toISOString().slice(0, 10))
  const seen = keys.filter((k) => days.get(k)?.saw?.includes('sundog')).length
  const arrow = { minWidth: 44, padding: 0, justifyContent: 'center' }
  return (
    <div className="c">
      <div className="row">
        <button className="tg" style={arrow} aria-label="Previous month" disabled={back >= 23} onClick={() => setBack(back + 1)}>‹</button>
        <div className="t" aria-live="polite">{month}</div>
        <button className="tg" style={{ ...arrow, opacity: back ? 1 : 0.35 }} aria-label="Next month" disabled={!back} onClick={() => setBack(back - 1)}>›</button>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 6, marginTop: 10, textAlign: 'center' }}>
        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <div key={i} className="s" style={{ margin: 0 }}>{d}</div>)}
        {Array.from({ length: (first.getUTCDay() + 6) % 7 }, (_, i) => <div key={`e${i}`} />)}
        {keys.map((k, i) => {
          const d = days.get(k)
          const kinds = d ? kindsOf(d) : []
          const kind = kinds[0]
          const text = `${i + 1} ${month}: ${kinds.length ? kinds.map((x) => TILES[x][0]).join(', ') : 'no record'}`
          return (
            <div key={k} role="img" aria-label={text} title={text} style={{ aspectRatio: '1', borderRadius: 12, background: kind ? TILES[kind][1] : '#FCF3EA', color: kind === 'clear' ? '#FFF6E9' : P, position: 'relative', display: 'grid', placeItems: 'center', paddingTop: 8, boxShadow: k === now.toISOString().slice(0, 10) ? `0 0 0 2px ${P}` : 'none' }}>
              <span style={{ position: 'absolute', top: 2, left: 6, font: '700 11px Nunito', opacity: 0.75 }}>{i + 1}</span>
              <span style={{ display: 'flex', gap: 1 }}>{kinds.slice(0, 3).map((x) => <Icon key={x} name={x} size={kinds.length > 1 ? (kinds.length > 2 ? 9 : 13) : 18} />)}</span>
            </div>
          )
        })}
      </div>
      <p className="s">{Object.entries(TILES).map(([k, [label, bg]]) => <span key={k} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, marginRight: 10 }}><i style={{ display: 'inline-flex', padding: 2, borderRadius: 6, background: bg }}><Icon name={k} size={14} /></i>{label}</span>)}</p>
      <p className="s">{seen} {seen === 1 ? 'sundog' : 'sundogs'} seen this month. A day can show more than one icon.</p>
    </div>
  )
}

// [x, y, width, height, colour] on a 100 by 66 sky.
const W = '#FFFFFF'
const CLOUDS: [string, string, Px[]][] = [
  ['Cirro', 'wispy streaks high up', [[12, 12, 42, 5, W], [29, 21, 50, 5, W], [8, 33, 38, 5, W], [50, 42, 33, 5, W]]],
  ['Alto', 'rows of small patches', [0, 1, 2].flatMap((r) => [0, 1, 2].map((c): Px => [8 + c * 30 + (r % 2) * 8, 16 + r * 13, 17, 5, W]))],
  ['Cumulo', 'flat-based puffs', [[33, 25, 21, 9, W], [21, 33, 50, 9, W], [17, 42, 58, 5, '#E6EEF8']]],
  ['Strato', 'a flat band', [[4, 29, 92, 13, '#E6EEF8'], [4, 42, 92, 4, '#CBD7E8']]],
  ['Nimbo', 'dark slab with rain', [[8, 12, 84, 17, '#5E4D8C'], [8, 29, 84, 4, '#4B3D75'], ...[21, 42, 62, 79].map((x, i): Px => [x, 37 + (i % 2) * 4, 4, 13, '#DCEBFF'])]],
  ['Cumulonimbus', 'tall tower, anvil top', [[17, 12, 71, 4, W], [12, 16, 80, 5, '#E6EEF8'], [42, 21, 21, 12, W], [37, 33, 30, 21, W], [25, 54, 54, 5, '#8A7FB8']]],
]

function Clouds({ slug }: { slug: string }) {
  const today = useQuery(cloudsToday, { slug }) ?? []
  // The satellite sorts low cloud into cumulo or strato; ids match the card names.
  const seen = (name: string) => today.includes(name.toLowerCase())
  return (
    <div className="c">
      <div className="t">Six clouds</div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginTop: 10 }}>
        {CLOUDS.map(([name, what, px]) => (
          <div key={name}>
            <svg viewBox="0 0 100 66" shapeRendering="crispEdges" aria-hidden="true" style={{ display: 'block', width: '100%', borderRadius: 14, background: '#BDD3EE' }}>{px.map(([x, y, w, h, f], i) => <rect key={i} x={x} y={y} width={w} height={h} fill={f} />)}</svg>
            <p className="s" style={{ marginTop: 4 }}><b style={{ color: P }}>{name}{seen(name) && <span aria-label="seen today" style={{ color: '#C2410C' }}> ★</span>}</b><br />{what}</p>
          </div>
        ))}
      </div>
      <p className="s">{today.length ? '★ seen over you by satellite today.' : 'No satellite sightings yet today.'}</p>
    </div>
  )
}

const PHASES = ['New', 'Waxing crescent', 'First quarter', 'Waxing gibbous', 'Full', 'Waning gibbous', 'Last quarter', 'Waning crescent']

function MoonCycle() {
  const now = new Date()
  const today = Math.round(MoonPhase(now) / 45) % 8
  const full = Math.max(0, Math.round((SearchMoonPhase(180, now, 40)!.date.getTime() - now.getTime()) / 86_400_000))
  return (
    <div className="c">
      <div className="t">Moon cycle</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6, marginTop: 10, textAlign: 'center' }}>
        {PHASES.map((name, i) => (
          <div key={name} style={{ borderRadius: 14, padding: '8px 2px', background: i === today ? Y : 'transparent', font: '700 11px/1.2 Nunito' }}>
            <PixelMoon at={i * 45} size={40} />
            <div aria-current={i === today ? 'date' : undefined}>{name}</div>
          </div>
        ))}
      </div>
      <p className="s">{full === 0 ? 'Full Moon around now.' : `Full in ${full} ${full === 1 ? 'day' : 'days'}.`} Bright moons wash out faint stars, so planets are the better bet.</p>
    </div>
  )
}

function LogView() {
  const [place, setPlace] = useState(() => PLACES.find((p) => p.id === load('sundog.place', 'cashmere')) ?? PLACES[0])
  const [gone, setGone] = useState(() => load<string[]>('sundog.dismissed', []))
  const days = useQuery(year, {})
  const mine = new Map((days ?? []).filter((d) => d.slug === place.id).map((d) => [d.day, d]))
  const mark = useMutation(saw)
  const rated = useQuery(ratings, { me: load('sundog.me', '') })
  const today = mine.get(new Date(Date.now() + 10 * 3_600_000).toISOString().slice(0, 10))
  const id = (k: string) => `${today?.day}:${place.id}:${k}`
  const asking = (['sundog', 'rainbow'] as const).filter((k) => today?.[k] && !today.saw?.includes(k) && !gone.includes(id(k)))
  const dismiss = (k: string) => {
    const next = [...gone, id(k)].slice(-20)
    setGone(next)
    save('sundog.dismissed', next)
  }
  return (
    <>
      <Hd title="Sky log" sub={`${place.name}${days === undefined ? ' · loading…' : ''}`} />
      <div className="m20 places" role="group" aria-label="Place">
        {PLACES.map((p) => <button key={p.id} className={`pill ${p === place ? 'on' : ''}`} aria-pressed={p === place} onClick={() => setPlace(p)}>{p.name}</button>)}
      </div>
      {today && asking.map((k) => (
        <div className="c y" key={k}>
          <div className="row">
            <div className="t">Did you see a {k} today?</div>
            <button className="tg" onClick={() => mark({ day: today.day, slug: place.id, kind: k })}>I saw it</button>
            <button className="tg" aria-label={`Dismiss the ${k} question`} style={{ minWidth: 44, padding: 0, justifyContent: 'center' }} onClick={() => dismiss(k)}>×</button>
          </div>
        </div>
      ))}
      <Calendar days={mine} />
      {!!rated?.length && (
        <div className="c">
          <div className="t">Sunset ratings</div>
          <p className="s">{rated.slice(0, 8).map((r) => `${new Date(r.at).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', timeZone: 'Australia/Brisbane' })} ${r.value}★ (${r.mine ? 'you' : 'partner'})`).join(' · ')}</p>
        </div>
      )}
      <Clouds slug={place.id} />
      <MoonCycle />
    </>
  )
}

export default function Log() {
  if (!import.meta.env.VITE_CONVEX_URL) return <Hd title="Sky log" sub="The log needs Convex." />
  return <LogView />
}
