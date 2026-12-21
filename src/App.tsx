import { useEffect, useMemo, useState } from 'react'
import { useQuery } from 'convex/react'
import { makeFunctionReference } from 'convex/server'
import { fetchForecast, sundogChance, type Forecast } from './forecast'
import { PLACES, type Place } from './places'
import PixelSky, { skyText, type SkyInput } from './sky/PixelSky'
import { sunPosition } from './sky/sun'
import ErrorBoundary from './ErrorBoundary'

const TABS = ['Sky', 'Night', 'Rain', 'Together', 'Log'] as const
type Tab = (typeof TABS)[number]

const HAS_CONVEX = Boolean(import.meta.env.VITE_CONVEX_URL)

type Row = {
  at: number
  cloud: { low: number; mid: number; high: number }
  temp: number
  rainChance: number
  uv: number
  windKmh: number
  sunset?: string
}
const latestBySlug = makeFunctionReference<'query', { slug: string }, Row | null>('sky:latestBySlug')

function useNow(everyMs = 60_000) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), everyMs)
    return () => clearInterval(id)
  }, [everyMs])
  return now
}

function SkyView({ place, f, source }: { place: Place; f: Forecast; source: string }) {
  const now = useNow()
  const sun = useMemo(() => sunPosition(place.lat, place.lon, now), [place, now])
  const sundog = sundogChance(f) && sun.alt > 0 && sun.alt < 40
  const sky: SkyInput = { sunAlt: sun.alt, sunAz: sun.az, high: f.cloudHigh, mid: f.cloudMid, low: f.cloudLow, rainChance: f.rainChance, sundog }
  return (
    <>
      <PixelSky sky={sky} />
      <div aria-live="polite">
        <p style={{ font: '700 17px/1.3 Nunito', color: 'var(--plum)', margin: '10px 0 8px' }}>
          {sundog ? 'Thin high cloud and a low sun: sundog weather.' : `${skyText(sky)}.`}
        </p>
        <div className="chips">
          <span className="chip">High {f.cloudHigh}%</span>
          <span className="chip">Mid {f.cloudMid}%</span>
          <span className="chip">Low {f.cloudLow}%</span>
          <span className="chip dark">Forecast layers</span>
        </div>
        <div className="card">
          <div className="stats">
            <div><b>{f.temp}°</b>wind {f.windKmh}</div>
            <div><b>{f.rainChance}%</b>rain</div>
            <div><b>UV {f.uv}</b>now</div>
            <div><b>{f.sunset}</b>sunset</div>
          </div>
        </div>
        <p className="small">Sun {Math.round(sun.alt)}° up. {source}. Cloud types from satellite arrive in a later step.</p>
      </div>
    </>
  )
}

function DirectSky({ place }: { place: Place }) {
  const [data, setData] = useState<Forecast | null>(null)
  const [error, setError] = useState(false)
  useEffect(() => {
    const ac = new AbortController()
    fetchForecast(place, ac.signal).then(setData).catch((e) => e.name !== 'AbortError' && setError(true))
    return () => ac.abort()
  }, [place])
  if (error) return <div className="card"><b>Couldn’t reach the forecast.</b><p>Showing nothing rather than guessing.</p></div>
  if (!data) return <div className="card">Loading the sky…</div>
  return <SkyView place={place} f={data} source="Forecast straight from Open-Meteo" />
}

function ConvexSky({ place }: { place: Place }) {
  const row = useQuery(latestBySlug, { slug: place.id })
  const now = useNow()
  if (row === undefined) return <div className="card">Loading the sky…</div>
  if (row === null) return <DirectSky place={place} /> // nothing stored yet
  const f: Forecast = {
    temp: Math.round(row.temp),
    feelsLike: Math.round(row.temp),
    rainChance: row.rainChance,
    uv: Math.round(row.uv),
    windKmh: Math.round(row.windKmh),
    cloudLow: row.cloud.low,
    cloudMid: row.cloud.mid,
    cloudHigh: row.cloud.high,
    sunset: row.sunset ?? '',
    updated: new Date(row.at).toISOString(),
  }
  const mins = Math.max(0, Math.round((now.getTime() - row.at) / 60000))
  return <SkyView place={place} f={f} source={`Updated ${mins} min ago`} />
}

function Sky() {
  const [place, setPlace] = useState(PLACES[0])
  return (
    <>
      <h1>Sundog</h1>
      <div className="pills" role="group" aria-label="Place">
        {PLACES.map((p) => (
          <button key={p.id} className="pill" aria-pressed={p === place} onClick={() => setPlace(p)}>{p.name}</button>
        ))}
      </div>
      {HAS_CONVEX ? (
        // If Convex errors (say a function isn't deployed yet), fall back to the plain forecast.
        <ErrorBoundary key={place.id} fallback={<DirectSky place={place} />}>
          <ConvexSky place={place} />
        </ErrorBoundary>
      ) : (
        <DirectSky key={place.id} place={place} />
      )}
      <p className="small">Weather data by Open-Meteo.com (CC BY 4.0).</p>
    </>
  )
}

const LATER: Record<Exclude<Tab, 'Sky'>, string> = {
  Night: 'Star map, constellations, Moon and planets. Build step 4.',
  Rain: 'Radar loop, hourly strip and sunset quality. Build step 5.',
  Together: 'Pairing, Look up ping, postcards and ratings. Build step 6.',
  Log: 'A pixel calendar of the year in sky. Build step 8.',
}

export default function App() {
  const [tab, setTab] = useState<Tab>('Sky')
  return (
    <div className="app">
      <main className="screen">
        {tab === 'Sky' ? (
          <ErrorBoundary fallback={<><h1>Sundog</h1><p>Something went wrong drawing the sky. Try reloading.</p></>}>
            <Sky />
          </ErrorBoundary>
        ) : (
          <>
            <h1>{tab}</h1>
            <p>{LATER[tab]}</p>
          </>
        )}
      </main>
      <nav className="tabs" aria-label="Main">
        {TABS.map((t) => (
          <button key={t} aria-current={t === tab ? 'page' : undefined} onClick={() => setTab(t)}>{t}</button>
        ))}
      </nav>
    </div>
  )
}
