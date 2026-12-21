import { useEffect, useMemo, useState } from 'react'
import { useQuery } from 'convex/react'
import { makeFunctionReference } from 'convex/server'
import ErrorBoundary from '../ErrorBoundary'
import { fetchForecast, sundogChance, type Forecast } from '../forecast'
import { PLACES, type Place } from '../places'
import PixelSky, { skyText, type SkyInput } from '../sky/PixelSky'
import { moonInfo, moonSetTime, sunPosition } from '../sky/sun'
import { starClarity } from '../sky/stars'
import { Hd, Logo, RowCard } from '../ui'

const HAS_CONVEX = Boolean(import.meta.env.VITE_CONVEX_URL)

type Row = { at: number; cloud: { low: number; mid: number; high: number }; temp: number; rainChance: number; uv: number; windKmh: number; sunset?: string }
const latestBySlug = makeFunctionReference<'query', { slug: string }, Row | null>('sky:latestBySlug')

function useNow(everyMs = 60_000) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), everyMs)
    return () => clearInterval(id)
  }, [everyMs])
  return now
}

const clock = (d: Date) => d.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit', timeZone: 'Australia/Brisbane' }).replace(' ', '')

function minus(sunset: string, mins: number, now: Date) {
  const [h, m] = sunset.split(':').map(Number)
  const d = new Date(now)
  d.setHours(h, m - mins, 0, 0)
  return d
}

function useSkyInput(place: Place, f: Forecast, now: Date) {
  return useMemo(() => {
    const sun = sunPosition(place.lat, place.lon, now)
    const moon = moonInfo(place.lat, place.lon, now)
    const sundog = sundogChance(f) && sun.alt > 0 && sun.alt < 40
    const sky: SkyInput = { sunAlt: sun.alt, sunAz: sun.az, high: f.cloudHigh, mid: f.cloudMid, low: f.cloudLow, rainChance: f.rainChance, sundog, moon: { alt: moon.alt, az: moon.az, elong: moon.elong } }
    return { sky, sun, moon }
  }, [place, f, now])
}

function SkyView({ place, f, compact }: { place: Place; f: Forecast; compact?: boolean }) {
  const now = useNow()
  const { sky, moon } = useSkyInput(place, f, now)
  const set = moonSetTime(place.lat, place.lon, now)
  const stars = starClarity(f.cloudHigh, f.cloudMid, f.cloudLow, moon.lit, moon.alt)
  const lookAt = f.sunset ? minus(f.sunset, 35, now) : null
  const lookUpSoon = sky.sundog || (sundogChance(f) && lookAt !== null && lookAt > now)
  return (
    <>
      {compact && <h3 className="m20" style={{ margin: '0 20px 6px' }}>{place.name}</h3>}
      <div className="m20"><PixelSky sky={sky} /></div>
      <div aria-live="polite">
        <p style={{ margin: '10px 20px 8px', font: '700 17px/1.3 Nunito' }}>
          {sky.sundog ? 'Thin high cloud and a low sun: sundog weather.' : `${skyText(sky)}.`}
        </p>
        {!compact && (
          <>
            <div className="chips">
              <span className="chip">High {f.cloudHigh}%</span>
              <span className="chip">Mid {f.cloudMid}%</span>
              <span className="chip">Low {f.cloudLow}%</span>
              <span className="chip d">Forecast layers</span>
            </div>
            <div className="c">
              <div className="stat">
                <div><b>{f.temp}°</b>wind {f.windKmh}</div>
                <div><b>{f.rainChance}%</b>rain</div>
                <div><b>UV {f.uv}</b>now</div>
                <div><b>{f.sunset}</b>sunset</div>
              </div>
            </div>
            <RowCard
              title={`Tonight · stars ${stars}/10`}
              sub={stars >= 7 ? 'Mostly clear. A good night to look up.' : stars >= 4 ? 'Hazy or patchy cloud. An estimate from the forecast.' : 'Mostly cloud. An estimate from the forecast.'}
              chip={set ? `Moon sets ${clock(set)}` : 'Moon down'}
            />
            <div className="c soft">
              <Logo size={20} />
              <p className="s" style={{ margin: 0, fontSize: 12 }}>
                {lookUpSoon && lookAt ? <><b>Look up around {clock(lookAt)}.</b> A chance of a sundog, not a promise.</> : <><b>No sundog chance right now.</b> Needs thin high cloud and a low sun.</>}
              </p>
            </div>
          </>
        )}
      </div>
    </>
  )
}

function DirectSky({ place, compact }: { place: Place; compact?: boolean }) {
  const [data, setData] = useState<Forecast | null>(null)
  const [error, setError] = useState(false)
  useEffect(() => {
    const ac = new AbortController()
    fetchForecast(place, ac.signal).then(setData).catch((e) => e.name !== 'AbortError' && setError(true))
    return () => ac.abort()
  }, [place])
  if (error) return <div className="c"><b>Couldn’t reach the forecast.</b><p className="s">Showing nothing rather than guessing.</p></div>
  if (!data) return <div className="c">Loading the sky…</div>
  return <SkyView place={place} f={data} compact={compact} />
}

function ConvexSky({ place, compact }: { place: Place; compact?: boolean }) {
  const row = useQuery(latestBySlug, { slug: place.id })
  if (row === undefined) return <div className="c">Loading the sky…</div>
  if (row === null) return <DirectSky place={place} compact={compact} /> // nothing stored yet
  const f: Forecast = {
    temp: Math.round(row.temp), feelsLike: Math.round(row.temp), rainChance: row.rainChance, uv: Math.round(row.uv),
    windKmh: Math.round(row.windKmh), cloudLow: row.cloud.low, cloudMid: row.cloud.mid, cloudHigh: row.cloud.high,
    sunset: row.sunset ?? '', updated: new Date(row.at).toISOString(),
  }
  return <SkyView place={place} f={f} compact={compact} />
}

function PlaceSky({ place, compact }: { place: Place; compact?: boolean }) {
  return HAS_CONVEX ? (
    // If Convex errors (say a function isn't deployed yet), fall back to the plain forecast.
    <ErrorBoundary fallback={<DirectSky place={place} compact={compact} />}>
      <ConvexSky place={place} compact={compact} />
    </ErrorBoundary>
  ) : (
    <DirectSky place={place} compact={compact} />
  )
}

export default function Sky() {
  const [which, setWhich] = useState<'gympie' | 'brisbane' | 'both'>('gympie')
  const now = useNow()
  const place = PLACES.find((p) => p.id === which) ?? PLACES[0]
  const when = now.toLocaleString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Australia/Brisbane' }).replace(',', '')
  return (
    <>
      <Hd title="Sundog" sub={`${which === 'both' ? 'Gympie and Brisbane' : place.name} · ${when}`} />
      <div className="m20 places" role="group" aria-label="Place">
        {[...PLACES.map((p) => [p.id, p.name] as const), ['both', 'Both'] as const].map(([id, name]) => (
          <button key={id} className={`pill ${which === id ? 'on' : ''}`} aria-pressed={which === id} onClick={() => setWhich(id as typeof which)}>{name}</button>
        ))}
        <span className="chip" style={{ marginLeft: 'auto' }}>Forecast only</span>
      </div>
      {which === 'both' ? PLACES.map((p) => <PlaceSky key={p.id} place={p} compact />) : <PlaceSky key={place.id} place={place} />}
      <p className="s m20">Weather data by Open-Meteo.com (CC BY 4.0). Cloud types from satellite arrive in a later step.</p>
    </>
  )
}
