import { useEffect, useState } from 'react'
import { useConvex } from 'convex/react'
import { makeFunctionReference } from 'convex/server'
import { Body, GeoVector, MoonPhase } from 'astronomy-engine'
import { degreesToRadians, ecfToLookAngles, eciToEcf, gstime, json2satrec, propagate } from 'satellite.js'
import type { Place } from '../places'
import { load, save } from '../ui'
import { sunPosition } from './sun'
import { starClarity } from './stars'

// Pixel Moon showing the real phase, as seen from the southern hemisphere (waxing is lit on the left).
export function PixelMoon({ when, at, size = 52 }: { when?: Date; at?: number; size?: number }) {
  const phase = at ?? MoonPhase(when!)
  const cos = Math.cos((phase * Math.PI) / 180)
  const cells = []
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const d = Math.hypot(x - 7.5, y - 7.5)
    if (d > 6.9) continue
    const nx = (x - 7.5) / 5.9
    const w = Math.sqrt(Math.max(0, 1 - ((y - 7.5) / 5.9) ** 2))
    const lit = phase < 180 ? nx < -cos * w : nx > cos * w
    cells.push(<rect key={`${x},${y}`} x={x} y={y} width="1" height="1" fill={d > 5.9 ? '#3B2F5B' : lit ? '#FFE29A' : '#B9A8DB'} />)
  }
  return <svg width={size} height={size} viewBox="0 0 16 16" shapeRendering="crispEdges" aria-hidden="true" style={{ flex: 'none' }}>{cells}</svg>
}

type Pass = { start: Date; end: Date; peak: number; from: string }
type Omm = Parameters<typeof json2satrec>[0]
const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west']

// Orbit data from CelesTrak, kept for 12 hours as their usage policy asks.
async function issOrbit(): Promise<Omm> {
  const kept = load<{ at: number; omm: Omm } | null>('sundog.iss', null)
  if (kept && Date.now() - kept.at < 12 * 3_600_000) return kept.omm
  const r = await fetch('https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=JSON')
  if (!r.ok) throw new Error(`CelesTrak ${r.status}`)
  const omm = (await r.json())[0] as Omm
  save('sundog.iss', { at: Date.now(), omm })
  return omm
}

// Next visible pass in five days: station above 10 degrees and sunlit, sky dark, peaking at 20 or more.
function nextPass(omm: Omm, place: Place): Pass | null {
  const rec = json2satrec(omm)
  const site = { latitude: degreesToRadians(place.lat), longitude: degreesToRadians(place.lon), height: 0 }
  let pass: Pass | null = null
  for (let t = Date.now(); t < Date.now() + 5 * 86_400_000; t += 20_000) {
    const when = new Date(t)
    const p = propagate(rec, when)?.position
    if (!p || typeof p === 'boolean') continue
    const look = ecfToLookAngles(site, eciToEcf(p, gstime(when)))
    const alt = (look.elevation * 180) / Math.PI
    let seen = alt > 10 && sunPosition(place.lat, place.lon, when).alt < -6
    if (seen) {
      const s = GeoVector(Body.Sun, when, true)
      const along = (p.x * s.x + p.y * s.y + p.z * s.z) / s.Length()
      seen = along > 0 || Math.sqrt(p.x ** 2 + p.y ** 2 + p.z ** 2 - along ** 2) > 6378 // not in Earth's shadow
    }
    if (seen) {
      pass ??= { start: when, end: when, peak: alt, from: COMPASS[Math.round((look.azimuth * 180) / Math.PI / 45) % 8] }
      pass.end = when
      pass.peak = Math.max(pass.peak, alt)
    } else if (pass) {
      if (pass.peak >= 20) return pass
      pass = null
    }
  }
  return null
}

// Push arrives in a later step, so the nudge is a calendar reminder 5 minutes ahead.
function nudge(pass: Pass, place: Place) {
  const f = (d: Date) => d.toISOString().replace(/[-:]|\.\d{3}/g, '')
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Sundog//EN', 'BEGIN:VEVENT', `UID:iss-${f(pass.start)}-${place.id}@sundog`, `DTSTAMP:${f(new Date())}`, `DTSTART:${f(pass.start)}`, `DTEND:${f(pass.end)}`, `SUMMARY:ISS pass over ${place.name}, look ${pass.from}`, 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:ISS pass soon', 'TRIGGER:-PT5M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }))
  a.download = 'iss-pass.ics'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
}

const issNudge = makeFunctionReference<'mutation', { me: string; at: number; body: string }, boolean>('log:issNudge')

export function IssCard({ place }: { place: Place }) {
  const convex = import.meta.env.VITE_CONVEX_URL ? useConvex() : null // fixed for the life of the app
  const [note, setNote] = useState('')
  const remind = async (pass: Pass) => {
    const me = load('sundog.me', '')
    const body = `Over ${place.name} in 5 minutes. Look ${pass.from}.`
    const pushed = me && convex ? await convex.mutation(issNudge, { me, at: pass.start.getTime(), body }).catch(() => false) : false
    if (pushed) setNote('We’ll send a notification 5 minutes before.')
    else nudge(pass, place)
  }
  const [res, setRes] = useState<{ id: string; pass: Pass | null; error?: boolean }>()
  useEffect(() => {
    let live = true
    issOrbit()
      .then((o) => live && setRes({ id: place.id, pass: nextPass(o, place) }))
      .catch(() => live && setRes({ id: place.id, pass: null, error: true }))
    return () => { live = false }
  }, [place])
  const r = res?.id === place.id ? res : undefined
  const pass = r?.pass
  const at = pass?.start.toLocaleString('en-AU', { weekday: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Australia/Brisbane' })
  return (
    <div className="c">
      <div className="row">
        <div>
          <div className="t">{pass ? `ISS pass ${at}` : 'ISS passes'}</div>
          <p className="s">{pass ? `${Math.max(1, Math.round((pass.end.getTime() - pass.start.getTime()) / 60_000))} minutes, from the ${pass.from}, up to ${Math.round(pass.peak)}° high` : !r ? 'Looking for the next one…' : r.error ? 'Couldn’t get the orbit data. Try again later.' : 'None visible in the next 5 days.'}</p>
        </div>
        {pass && <button className="tg" onClick={() => remind(pass)}>Set a nudge</button>}
      </div>
      {note && <p className="s" role="status">{note}</p>}
    </div>
  )
}

function useHaze(place: Place) {
  const [res, setRes] = useState<{ id: string; byHour: Map<number, number> }>()
  useEffect(() => {
    const ac = new AbortController()
    fetch(`https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${place.lat}&longitude=${place.lon}&hourly=aerosol_optical_depth&forecast_days=5&past_days=1&timeformat=unixtime`, { signal: ac.signal })
      .then((r) => r.json())
      .then(({ hourly: h }) => setRes({ id: place.id, byHour: new Map(h.time.map((t: number, i: number) => [t * 1000, h.aerosol_optical_depth[i]])) }))
      .catch(() => {})
    return () => ac.abort()
  }, [place])
  return res?.id === place.id ? res.byHour : null
}

const STAR = 'M4 0h2v2h2v1h2v4H8v3H6V8H4v2H2V7H0V3h2V2h2z'

export function StarsCard({ place, when, cloud, moon }: { place: Place; when: Date; cloud: [number, number, number]; moon: { alt: number; lit: number } }) {
  const [why, setWhy] = useState(false)
  const haze = useHaze(place)?.get(Math.floor(when.getTime() / 3_600_000) * 3_600_000)
  const [high, mid, low] = cloud
  const score = starClarity(high, mid, low, moon.lit, moon.alt)
  const clear = Math.round(100 * (1 - 0.8 * high / 100) * (1 - 0.9 * mid / 100) * (1 - low / 100))
  const glare = moon.alt > 0 ? moon.lit * Math.sin((moon.alt * Math.PI) / 180) : 0
  const sky = [[20, 18], [90, 34], [200, 22], [300, 30], [385, 14], [160, 46], [260, 52], [40, 56]]
  return (
    <div className="c" style={{ background: '#3B2F5B', color: '#FFF6E9', padding: 0, overflow: 'hidden' }}>
      <svg viewBox="0 0 400 70" aria-hidden="true" shapeRendering="crispEdges" style={{ display: 'block', width: '100%' }}>
        <rect width="400" height="24" fill="#2E2449" /><rect y="48" width="400" height="22" fill="#4B3D75" />
        {sky.map(([x, y]) => <rect key={x} x={x} y={y} width="5" height="5" fill="#fff" />)}
        <path d="M340 36h10v8h8v8h-8v10h-10V52h-8v-8h8z" fill="#FFE29A" />
      </svg>
      <div style={{ padding: '10px 16px 14px' }}>
        <div className="row">
          <div className="t" style={{ fontSize: 16 }}>Stars {score}/10</div>
          <svg width="140" height="22" viewBox="0 0 70 11" aria-hidden="true" shapeRendering="crispEdges">
            {[0, 1, 2, 3, 4].map((i) => (
              // each star is worth 2 points, so an odd score half-fills one
              <g key={i} transform={`translate(${i * 14 + 2})`}>
                <path d={STAR} fill="#6B5B8A" />
                <svg width={6 * Math.max(0, Math.min(2, score - i * 2))} height="10" viewBox={`0 0 ${6 * Math.max(0, Math.min(2, score - i * 2))} 10`}><path d={STAR} fill="#FFE29A" /></svg>
              </g>
            ))}
          </svg>
        </div>
        <div className="row" style={{ marginTop: 8 }}>
          <p className="s" style={{ color: '#D9CCF0' }}>Cloud {clear}% clear, moon glare {glare > 0.5 ? 'high' : glare > 0.2 ? 'medium' : 'low'}{haze == null ? '' : `, haze ${haze > 0.3 ? 'heavy' : haze > 0.15 ? 'mild' : 'low'}`}</p>
          <button className="tg" style={{ background: '#FFE29A', minHeight: 30, padding: '0 12px', flex: 'none' }} aria-expanded={why} onClick={() => setWhy(!why)}>Why?</button>
        </div>
        {why && <p className="s" style={{ color: '#D9CCF0' }}>Forecast cloud: high {high}%, mid {mid}%, low {low}%. Moon {moon.alt > 0 ? `up, ${Math.round(moon.lit * 100)}% lit` : 'down'}. The score uses cloud and moonlight; haze is shown but not counted yet.</p>}
      </div>
    </div>
  )
}
