import { useEffect, useMemo, useState } from 'react'
import { Body, MoonPhase, NextLunarEclipse, Observer, SearchAltitude, SearchLocalSolarEclipse, SearchLunarEclipse, SearchMoonPhase, SearchRiseSet } from 'astronomy-engine'
import { PLACES, type Place } from '../places'
import { IssCard, PixelMoon, StarsCard } from '../sky/NightCards'
import MeteorCard from '../sky/MeteorCard'
import StarMap from '../sky/StarMap'
import { moonInfo } from '../sky/sun'
import { starClarity } from '../sky/stars'
import { Hd } from '../ui'

const DAY = 86_400_000
const HOUR = 3_600_000
const TZ = 'Australia/Brisbane'
const clock = (d: Date) => d.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit', timeZone: TZ })
const date = (d: Date, year = false) => d.toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', year: year ? 'numeric' : undefined, timeZone: TZ })
const PHASES = ['New moon', 'Waxing crescent', 'First quarter', 'Waxing gibbous', 'Full moon', 'Waning gibbous', 'Last quarter', 'Waning crescent']

type Cloud = Map<number, [number, number, number]> // hour start (ms) -> high, mid, low

function useCloud(place: Place) {
  const [state, setState] = useState<{ id: string; cloud: Cloud | null }>()
  useEffect(() => {
    let ac = new AbortController()
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${place.lat}&longitude=${place.lon}&hourly=cloud_cover_high,cloud_cover_mid,cloud_cover_low&forecast_days=8&past_days=1&timeformat=unixtime`
    const run = () => fetch(url, { signal: (ac = new AbortController()).signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error())))
      .then(({ hourly: h }) => setState({ id: place.id, cloud: new Map(h.time.map((t: number, i: number) => [t * 1000, [h.cloud_cover_high[i], h.cloud_cover_mid[i], h.cloud_cover_low[i]]])) }))
      .catch((e) => e.name !== 'AbortError' && setState((s) => (s?.id === place.id && s.cloud ? s : { id: place.id, cloud: null })))
    run()
    const id = setInterval(run, 15 * 60_000) // pick up new forecasts
    return () => {
      clearInterval(id)
      ac.abort()
    }
  }, [place])
  return state?.id === place.id ? state.cloud : undefined
}

// A "night" runs from one evening's sunset to the next sunrise. Before 6 am it is still last night.
function nightOf(place: Place, offset: number) {
  const obs = new Observer(place.lat, place.lon, 0)
  const day = Math.floor((Date.now() + 4 * HOUR) / DAY) + offset
  const noon = new Date(day * DAY + 2 * HOUR) // midday in Queensland
  const set = SearchRiseSet(Body.Sun, obs, -1, noon, 1)!.date
  const rise = SearchRiseSet(Body.Sun, obs, +1, set, 1)!.date
  const dark = SearchAltitude(Body.Sun, obs, -1, set, 1, -18)!.date
  const dawn = SearchAltitude(Body.Sun, obs, +1, dark, 1, -18)!.date
  return { set, rise, dark, dawn }
}

// Clarity for each whole hour of full darkness.
function hours(place: Place, cloud: Cloud, dark: Date, dawn: Date) {
  const out: { t: number; score: number }[] = []
  for (let t = Math.ceil(dark.getTime() / HOUR) * HOUR; t < dawn.getTime(); t += HOUR) {
    const c = cloud.get(t)
    if (!c) continue
    const m = moonInfo(place.lat, place.lon, new Date(t))
    out.push({ t, score: starClarity(...c, m.lit, m.alt) })
  }
  return out
}

// Longest run of hours scoring 7 or better.
function bestWindow(list: { t: number; score: number }[]) {
  let best: number[] = []
  let run: number[] = []
  for (const h of list) {
    run = h.score >= 7 ? [...run, h.t] : []
    if (run.length > best.length) best = run
  }
  return best.length ? [best[0], best[best.length - 1] + HOUR] : null
}

function MoonCard({ place, when }: { place: Place; when: Date }) {
  const day = date(when)
  const info = useMemo(() => {
    const obs = new Observer(place.lat, place.lon, 0)
    let lunar = SearchLunarEclipse(when)
    for (let i = 0; i < 12 && moonInfo(place.lat, place.lon, lunar.peak.date).alt <= 0; i++) lunar = NextLunarEclipse(lunar.peak)
    const solar = SearchLocalSolarEclipse(when, obs)
    return {
      rise: SearchRiseSet(Body.Moon, obs, +1, when, 1)?.date,
      set: SearchRiseSet(Body.Moon, obs, -1, when, 1)?.date,
      full: SearchMoonPhase(180, when, 40)!.date,
      fresh: SearchMoonPhase(0, when, 40)!.date,
      lunar,
      solar,
    }
    // Recalculated once per day shown, not on every scrub.
  }, [place, day])
  const days = (d: Date) => Math.max(0, Math.round((d.getTime() - when.getTime()) / DAY))
  return (
    <div className="c">
      <div className="row" style={{ justifyContent: 'flex-start', gap: 14 }}>
        <PixelMoon when={when} />
        <div>
          <div className="t">{PHASES[Math.round(MoonPhase(when) / 45) % 8]}</div>
          <p className="s">{info.rise ? `Rises ${clock(info.rise)}` : 'No rise today'} · {info.set ? `sets ${clock(info.set)}` : 'no set today'} · full in {days(info.full)} days</p>
        </div>
      </div>
      <p className="s">Next lunar eclipse seen from here: {info.lunar.kind}, {date(info.lunar.peak.date, true)}. Next solar: {info.solar.kind}, {date(info.solar.peak.time.date, true)}.</p>
    </div>
  )
}

export default function Night() {
  const [place, setPlace] = useState(PLACES[0])
  const [offset, setOffset] = useState(0)
  const [scrub, setScrub] = useState<number | null>(null)
  const [names, setNames] = useState(false)
  // Re-render each minute so the time, score and stars keep up with the clock.
  const [, setTick] = useState(0)
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 60_000)
    return () => clearInterval(id)
  }, [])
  const today = Math.floor((Date.now() + 4 * HOUR) / DAY)
  const night = useMemo(() => nightOf(place, offset), [place, offset, today])
  const week = useMemo(() => Array.from({ length: 7 }, (_, i) => nightOf(place, i)), [place, today])
  const cloud = useCloud(place)

  const start = night.set.getTime()
  const end = night.rise.getTime()
  const fallback = offset === 0 && Date.now() > start ? Math.min(Date.now(), end) : night.dark.getTime() + HOUR
  const at = Math.min(end, Math.max(start, scrub ?? fallback))
  const when = useMemo(() => new Date(at), [at])
  const window_ = cloud ? bestWindow(hours(place, cloud, night.dark, night.dawn)) : null
  const c = cloud?.get(Math.floor(at / HOUR) * HOUR)
  const moon = moonInfo(place.lat, place.lon, when)
  const pct = (t: number) => ((t - start) / (end - start)) * 100
  const pick = (i: number) => { setOffset(i); setScrub(null) }

  return (
    <>
      <Hd title="Night sky" sub={`${place.name} · ${offset === 0 ? 'tonight' : date(night.set)} · darkness ${place.bortle}`} />
      <div className="m20 places" role="group" aria-label="Place">
        {PLACES.map((p) => <button key={p.id} className={`pill ${p === place ? 'on' : ''}`} aria-pressed={p === place} onClick={() => { setPlace(p); setScrub(null) }}>{p.name}</button>)}
        <button className="tg" style={{ marginLeft: 'auto' }} aria-pressed={names} onClick={() => setNames(!names)}>Names</button>
      </div>
      <div className="m20"><StarMap place={place} when={when} names={names} /></div>

      <div className="c">
        <div className="row" style={{ font: '700 13px Nunito' }}><span>{clock(when)}</span><span>Dark from {clock(night.dark)}</span></div>
        <div style={{ position: 'relative', height: 8, margin: '8px 8px 0', borderRadius: 4, background: 'var(--peach)' }}>
          {window_ && <div style={{ position: 'absolute', top: 0, bottom: 0, left: `${pct(window_[0])}%`, width: `${pct(Math.min(end, window_[1])) - pct(window_[0])}%`, background: 'var(--butter)', border: '1px solid var(--plum)', borderRadius: 4 }} />}
        </div>
        <input type="range" aria-label="Time of night" aria-valuetext={clock(when)} min={start} max={end} step={600_000} value={at} onChange={(e) => setScrub(Number(e.target.value))} style={{ width: '100%', minHeight: 32, accentColor: 'var(--plum)' }} />
        <p className="s">{window_ ? `Gold bar, the best window: ${clock(new Date(window_[0]))} to ${clock(new Date(window_[1]))}.` : cloud ? 'No clear window in the forecast.' : cloud === null ? 'Couldn’t reach the cloud forecast. The map still works.' : 'Checking the cloud…'}</p>
      </div>

      {cloud && (
        <div className="c">
          <div className="t">Next 7 nights, star clarity</div>
          <div style={{ display: 'flex', gap: 4, alignItems: 'flex-end', marginTop: 8 }}>
            {week.map((n, i) => {
              const h = hours(place, cloud, n.dark, n.dawn)
              const v = h.length ? Math.round(h.reduce((a, x) => a + x.score, 0) / h.length) : null
              return (
                <button key={i} aria-pressed={i === offset} aria-label={`${date(n.set)}: ${v ?? 'no forecast'} out of 10`} onClick={() => pick(i)} style={{ flex: 1, border: 0, background: 'none', padding: 0, color: 'var(--plum)', font: '700 12px Nunito', cursor: 'pointer' }}>
                  {v ?? '?'}
                  <span style={{ display: 'block', height: 4 + (v ?? 0) * 7, borderRadius: 6, background: i === offset ? 'var(--plum)' : (v ?? 0) >= 6 ? 'var(--butter)' : 'var(--peach)' }} />
                  {n.set.toLocaleDateString('en-AU', { weekday: 'short', timeZone: TZ })}
                </button>
              )
            })}
          </div>
          <p className="s">Average over the dark hours. Tap a night to see its sky.</p>
        </div>
      )}
      <MoonCard place={place} when={when} />
      <IssCard place={place} />
      <MeteorCard place={place} />
      {c && <StarsCard place={place} when={when} cloud={c} moon={moon} />}
      <p className="s m20">Cloud from Open-Meteo.com (CC BY 4.0). Star data from d3-celestial (BSD 3-Clause, Olaf Frohn). Orbit data from CelesTrak.</p>
    </>
  )
}
