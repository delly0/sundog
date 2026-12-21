import { useEffect, useState } from 'react'
import { fetchForecast, sundogChance, type Forecast } from './forecast'
import { PLACES, type Place } from './places'

const TABS = ['Sky', 'Night', 'Rain', 'Together', 'Log'] as const
type Tab = (typeof TABS)[number]

function useForecast(place: Place) {
  const [data, setData] = useState<Forecast | null>(null)
  const [error, setError] = useState(false)
  useEffect(() => {
    const ac = new AbortController()
    fetchForecast(place, ac.signal).then(setData).catch((e) => e.name !== 'AbortError' && setError(true))
    return () => ac.abort()
  }, [place])
  return { data, error }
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
      <PlaceSky key={place.id} place={place} />
      <p>Weather data by Open-Meteo.com (CC BY 4.0).</p>
    </>
  )
}

function PlaceSky({ place }: { place: Place }) {
  const { data, error } = useForecast(place)
  return (
    <>
      <div aria-live="polite">
        {error && <div className="card"><b>Couldn’t reach the forecast.</b><p>Showing nothing rather than guessing.</p></div>}
        {!data && !error && <div className="card">Loading the sky…</div>}
        {data && (
          <>
            <div className={`card ${sundogChance(data) ? 'sun' : ''}`}>
              <b className="num">{sundogChance(data) ? 'Thin high cloud, low cloud below. Sundog chance.' : 'No sundog chance right now.'}</b>
              <p>Forecast only. Cloud types from satellite arrive in a later step.</p>
            </div>
            <div className="card">
              <div className="stats">
                <div><b>{data.temp}°</b>feels {data.feelsLike}°</div>
                <div><b>{data.rainChance}%</b>rain</div>
                <div><b>UV {data.uv}</b>now</div>
                <div><b>{data.sunset}</b>sunset</div>
              </div>
            </div>
            <div className="card">Cloud cover: high {data.cloudHigh}%, mid {data.cloudMid}%, low {data.cloudLow}%</div>
          </>
        )}
      </div>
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
        {tab === 'Sky' ? <Sky /> : (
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
