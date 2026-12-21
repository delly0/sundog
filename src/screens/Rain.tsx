import { useEffect, useState } from 'react'
import { useQuery } from 'convex/react'
import { makeFunctionReference } from 'convex/server'
import RadarPixels, { type RadarFrame } from '../sky/RadarPixels'
import SunsetCard from '../sky/SunsetCard'
import { PLACES, type Place } from '../places'
import { Hd, load, save } from '../ui'

type Radar = { frames: RadarFrame[]; places: Record<string, { wet: boolean; minutes: number | null; match: number }>; score: { wet: number; model: number[]; same: number[] } }
type Hour = { t: number; temp: number; chance: number; mm: number; uv: number; wind: number; humidity: number }
const latestRadar = makeFunctionReference<'query', Record<string, never>, Radar | null>('radarData:latest')
// Plan v3: the minutes line only ships once it beats "nothing changes".
const NEEDED = 100
const skill = ([hit, wrong]: number[]) => (hit + wrong ? hit / (hit + wrong) : 0)

const clock = (t: number) => new Date(t * 1000).toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit', timeZone: 'Australia/Brisbane' })

// Fetches now and then every few minutes; keeps the last good answer if a refresh fails.
function usePolled<T>(key: string, get: () => Promise<T>) {
  const [res, setRes] = useState<{ key: string; data?: T; error?: boolean }>()
  useEffect(() => {
    let live = true
    const run = () =>
      get()
        .then((data) => live && setRes({ key, data }))
        .catch(() => live && setRes((o) => (o?.key === key && o.data ? o : { key, error: true })))
    run()
    const id = setInterval(run, 5 * 60_000)
    return () => {
      live = false
      clearInterval(id)
    }
    // get is fully described by key
  }, [key])
  return res?.key === key ? res : undefined
}

const json = async (url: string) => {
  const r = await fetch(url)
  if (!r.ok) throw new Error(String(r.status))
  return r.json()
}

async function getHours(p: Place): Promise<Hour[]> {
  const { hourly: h } = await json(`https://api.open-meteo.com/v1/forecast?latitude=${p.lat}&longitude=${p.lon}&hourly=temperature_2m,precipitation_probability,precipitation,uv_index,wind_speed_10m,relative_humidity_2m&forecast_hours=6&timeformat=unixtime`)
  return h.time.map((t: number, i: number) => ({ t, temp: h.temperature_2m[i], chance: h.precipitation_probability[i], mm: h.precipitation[i], uv: h.uv_index[i], wind: h.wind_speed_10m[i], humidity: h.relative_humidity_2m[i] }))
}

type Level = 'dry' | 'soon' | 'light' | 'heavy'
const SKY: Record<Level, string[]> = { dry: ['#8FB8E8', '#B7D3F0', '#F7D9B5'], soon: ['#8A7FB8', '#A998D0', '#D9C2D9'], light: ['#6F639E', '#8A7FB8', '#B9A8DB'], heavy: ['#3B2F5B', '#4B3D75', '#6F639E'] }

// Plain pixel weather like the Sky page. Dry days get a sun, birds and flowers.
function Scene({ level }: { level: Level }) {
  const r = (x: number, y: number, w: number, h: number, fill: string, k = `${x},${y},${fill}`) => <rect key={k} x={x} y={y} width={w} height={h} fill={fill} />
  const cloud = (x: number, y: number) => {
    const c = level === 'dry' ? '#FFFFFF' : level === 'soon' ? '#B9A8DB' : level === 'light' ? '#A998D0' : '#5E4D8C'
    return [r(x + 6, y, 8, 2, c), r(x + 3, y + 2, 15, 2, c), r(x, y + 4, 22, 3, c), r(x + 2, y + 7, 18, 1, level === 'dry' ? '#E6EEF8' : '#8A7FB8')]
  }
  const drops = level === 'heavy' ? 46 : level === 'light' ? 16 : 0
  return (
    <svg className="px" viewBox="0 0 70 46" shapeRendering="crispEdges" aria-hidden="true">
      <style>{'@keyframes fall{to{transform:translateY(30px)}}'}</style>
      {SKY[level].map((c, i) => r(0, i * 14, 70, 18, c))}
      {r(0, 40, 70, 6, level === 'dry' || level === 'soon' ? '#CDE7C4' : '#9C92C9')}
      {level === 'dry' && [r(52, 7, 6, 10, '#FFE29A'), r(50, 9, 10, 6, '#FFE29A'), ...[[14, 20], [19, 17], [45, 24]].flatMap(([x, y]) => [r(x, y, 1, 1, '#3B2F5B'), r(x + 1, y + 1, 1, 1, '#3B2F5B'), r(x + 2, y, 1, 1, '#3B2F5B')]), ...[8, 21, 47, 60].flatMap((x) => [r(x, 39, 1, 3, '#7FAE7A'), r(x - 1, 38, 3, 1, '#E8828C'), r(x, 37, 1, 3, '#E8828C'), r(x, 38, 1, 1, '#FFE29A')])]}
      {cloud(8, level === 'dry' ? 6 : 4)}
      {level !== 'dry' && [...cloud(28, 2), ...cloud(46, 6)]}
      {Array.from({ length: drops }, (_, i) => <rect key={`d${i}`} x={4 + ((i * 37) % 63)} y="10" width="1" height="3" fill="#DCEBFF" style={{ animation: `fall ${level === 'heavy' ? 0.7 : 1.8}s linear -${((i * 53) % 100) / 100}s infinite` }} />)}
      {drops > 0 && [[10, 42], [29, 44], [52, 43]].map(([x, y]) => r(x, y, 5, 1, '#DCEBFF'))}
    </svg>
  )
}

function RadarCard({ frames, place }: { frames: RadarFrame[]; place: Place }) {
  const [i, setI] = useState(frames.length - 1)
  const [playing, setPlaying] = useState(false)
  useEffect(() => {
    if (!playing) return
    const id = setInterval(() => setI((n) => (n + 1) % frames.length), 700)
    return () => clearInterval(id)
  }, [playing, frames.length])
  const frame = frames[Math.min(i, frames.length - 1)]
  return (
    <div className="c">
      <div className="row">
        <div className="t">Radar, past hour</div>
        <button className="tg" onClick={() => setPlaying(!playing)}>{playing ? 'Pause' : 'Play'}</button>
      </div>
      <RadarPixels frame={frame} place={place} />
      <p className="s">{clock(frame.time)}. The yellow dot is {place.name}. {[['Light', '#BDD7F2'], ['Steady', '#8DB8E8'], ['Heavy', '#5E8FD0']].map(([n, c]) => <span key={n} style={{ marginRight: 8, whiteSpace: 'nowrap' }}><i style={{ display: 'inline-block', width: 10, height: 10, background: c }} /> {n}</span>)}</p>
      <p className="s">Radar: <a href="https://www.rainviewer.com/">RainViewer</a>. Map © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors.</p>
    </div>
  )
}

function RainView() {
  const [place, setPlace] = useState(() => PLACES.find((p) => p.id === load('sundog.place', 'cashmere')) ?? PLACES[0])
  const radar = useQuery(latestRadar, {})
  const hours = usePolled(place.id, () => getHours(place))
  const here = radar?.places[place.id]
  const stamp = radar?.frames.at(-1)?.time
  const stale = stamp !== undefined && Date.now() / 1000 - stamp > 30 * 60
  const wet = stale ? undefined : here?.wet
  const score = radar?.score
  const passed = score !== undefined && score.wet >= NEEDED && skill(score.model) > skill(score.same)
  // Count down from the radar frame the estimate was made on.
  const mins = passed && !stale && here?.minutes && stamp ? Math.max(1, Math.round(here.minutes - (Date.now() / 1000 - stamp) / 60)) : null
  const h = hours?.data
  const now = h?.[0]
  const next = h?.slice(0, 3).find((x) => x.mm >= 0.2)
  const heavy = now !== undefined && now.mm >= 4
  const level: Level = heavy ? 'heavy' : wet || (now && now.mm >= 0.2) ? 'light' : mins || next ? 'soon' : 'dry'
  const title = stale ? 'Radar is out of date' : wet ? `Radar shows rain over ${place.name}` : mins ? `Rain in about ${mins} minutes` : wet === false ? `No rain on radar over ${place.name}` : 'Waiting for the radar…'
  const forecast = !h ? (hours?.error ? 'Couldn’t reach the forecast.' : 'Loading the forecast…') : heavy ? 'The forecast says heavy rain this hour.' : next ? `The forecast has about ${next.mm} mm in the hour from ${clock(next.t)}.` : 'The forecast has no real rain in the next 3 hours.'

  return (
    <>
      <Hd title="Rain" sub={`${place.name} · next few hours`} />
      <div className="m20 places" role="group" aria-label="Place">
        {PLACES.map((p) => <button key={p.id} className={`pill ${p === place ? 'on' : ''}`} aria-pressed={p === place} onClick={() => { setPlace(p); save('sundog.place', p.id) }}>{p.name}</button>)}
      </div>
      <div className="m20" style={{ marginBottom: 10 }}><Scene level={level} /></div>
      <div className="c y" aria-live="polite">
        <div className="t">{title}</div>
        <p className="s">{forecast}{stamp ? ` Radar as of ${clock(stamp)}.` : ''}{mins && here ? ` ${here.match > 0.5 ? 'Medium' : 'Low'} confidence.` : ''}</p>
        {score && !passed && <p className="s">{score.wet < NEEDED ? `Minutes-to-rain is still being tested: ${score.wet} of ${NEEDED} rainy checks.` : 'Minutes-to-rain is hidden: it isn’t beating “nothing changes” yet.'}</p>}
      </div>
      {radar ? <RadarCard key={place.id} frames={radar.frames} place={place} /> : <div className="c">No radar stored yet. It arrives within a few minutes of deploying.</div>}
      {h && now && (
        <>
          <div className="c">
            <div className="stat">
              {h.map((x, i) => <div key={x.t}>{i ? clock(x.t).replace(':00', '') : 'now'}<b>{Math.round(x.temp)}°</b>{x.chance}%</div>)}
            </div>
            <p className="s">Forecast temperature and chance of rain.</p>
          </div>
          <div className="c">
            <div className="stat">
              <div><b>UV {Math.round(now.uv)}</b>now</div>
              <div><b>{Math.round(now.wind)}</b>km/h wind</div>
              <div><b>{now.humidity}%</b>humidity</div>
            </div>
          </div>
        </>
      )}
      <SunsetCard place={place} />
      <p className="s m20">Forecast from Open-Meteo.com (CC BY 4.0).</p>
    </>
  )
}

export default function Rain() {
  if (!import.meta.env.VITE_CONVEX_URL) return <Hd title="Rain" sub="The radar needs Convex. Run npx convex dev, then reload." />
  return <RainView />
}
