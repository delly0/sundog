import { useEffect, useState } from 'react'
import { PLACES, type Place } from '../places'
import { fetchSunsetQuality, type SunsetQuality } from '../sky/sunset'
import { Hd, RowCard } from '../ui'

const Z = 7 // the most RainViewer's free tier serves
type Frame = { time: number; path: string }
type Radar = { host: string; frames: Frame[] }
type Hour = { t: number; temp: number; chance: number; mm: number; uv: number; wind: number; humidity: number }

const clock = (t: number) => new Date(t * 1000).toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit', timeZone: 'Australia/Brisbane' })

// Fractional web-map tile position of a place.
function tileXY(p: Place) {
  const n = 2 ** Z
  const r = (p.lat * Math.PI) / 180
  return { x: ((p.lon + 180) / 360) * n, y: ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n }
}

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

const getRadar = async (): Promise<Radar> => {
  const j = await json('https://api.rainviewer.com/public/weather-maps.json')
  return { host: j.host, frames: j.radar.past.slice(-7) } // the past hour
}

async function getHours(p: Place): Promise<Hour[]> {
  const { hourly: h } = await json(`https://api.open-meteo.com/v1/forecast?latitude=${p.lat}&longitude=${p.lon}&hourly=temperature_2m,precipitation_probability,precipitation,uv_index,wind_speed_10m,relative_humidity_2m&forecast_hours=6&timeformat=unixtime`)
  return h.time.map((t: number, i: number) => ({ t, temp: h.temperature_2m[i], chance: h.precipitation_probability[i], mm: h.precipitation[i], uv: h.uv_index[i], wind: h.wind_speed_10m[i], humidity: h.relative_humidity_2m[i] }))
}

const tileUrl = (radar: Radar, f: Frame, x: number, y: number) => `${radar.host}${f.path}/256/${Z}/${x}/${y}/2/1_1.png`

// Is there rain on the newest radar frame within a few km of the place?
function useRadarHere(radar: Radar | undefined, place: Place) {
  const [res, setRes] = useState<{ key: string; wet: boolean }>()
  const f = radar?.frames.at(-1)
  const key = `${place.id}:${f?.time}`
  useEffect(() => {
    if (!radar || !f) return
    let live = true
    const { x, y } = tileXY(place)
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      const ctx = document.createElement('canvas').getContext('2d')
      if (!ctx) return
      ctx.drawImage(img, (x % 1) * 256 - 2, (y % 1) * 256 - 2, 5, 5, 0, 0, 5, 5)
      const px = ctx.getImageData(0, 0, 5, 5).data
      if (live) setRes({ key, wet: px.some((v, i) => i % 4 === 3 && v > 100) })
    }
    img.src = tileUrl(radar, f, Math.floor(x), Math.floor(y))
    return () => { live = false }
  }, [key])
  return res?.key === key ? res.wet : null
}

type Level = 'dry' | 'soon' | 'light' | 'heavy'
const SCENE: Record<Level, { sky: string[]; cloud: string; drops: number }> = {
  dry: { sky: ['#8FB8E8', '#B7D3F0', '#F7D9B5'], cloud: '#FFFFFF', drops: 0 },
  soon: { sky: ['#8A7FB8', '#A998D0', '#D9C2D9'], cloud: '#B9A8DB', drops: 0 },
  light: { sky: ['#6F639E', '#8A7FB8', '#B9A8DB'], cloud: '#8A7FB8', drops: 14 },
  heavy: { sky: ['#3B2F5B', '#4B3D75', '#6F639E'], cloud: '#5E4D8C', drops: 46 },
}

// Sunny as a rain cloud, with a tiny umbrella when it is falling.
function Scene({ level }: { level: Level }) {
  const s = SCENE[level]
  const r = (x: number, y: number, w: number, h: number, fill: string) => <rect key={`${x},${y}`} x={x} y={y} width={w} height={h} fill={fill} />
  return (
    <svg className="px" viewBox="0 0 70 46" shapeRendering="crispEdges" aria-hidden="true">
      <style>{'@keyframes fall{to{transform:translateY(30px)}}'}</style>
      {s.sky.map((c, i) => r(0, i * 14, 70, 18, c))}
      {r(0, 40, 70, 6, level === 'dry' ? '#CDE7C4' : '#9C92C9')}
      {[r(28, 4, 12, 1, s.cloud), r(26, 5, 16, 1, s.cloud), r(24, 6, 20, 4, s.cloud), r(26, 10, 16, 1, s.cloud), r(30, 7, 1, 1, '#3B2F5B'), r(37, 7, 1, 1, '#3B2F5B'), r(27, 8, 2, 1, '#E8828C'), r(39, 8, 2, 1, '#E8828C'), r(33, 9, 2, 1, '#3B2F5B')]}
      {Array.from({ length: s.drops }, (_, i) => <rect key={i} x={6 + ((i * 37) % 58)} y="12" width="1" height="3" fill="#DCEBFF" style={{ animation: `fall ${level === 'heavy' ? 0.7 : 1.8}s linear -${((i * 53) % 100) / 100}s infinite` }} />)}
      {s.drops > 0 && [r(32, 32, 7, 1, '#E8828C'), r(30, 33, 11, 1, '#E8828C'), r(29, 34, 13, 1, '#F6E3D0'), r(35, 35, 1, 6, '#3B2F5B')]}
    </svg>
  )
}

function RadarMap({ radar, place }: { radar: Radar; place: Place }) {
  const [i, setI] = useState(radar.frames.length - 1)
  const [playing, setPlaying] = useState(false)
  useEffect(() => {
    if (!playing) return
    const id = setInterval(() => setI((n) => (n + 1) % radar.frames.length), 700)
    return () => clearInterval(id)
  }, [playing, radar])
  const n = Math.min(i, radar.frames.length - 1)
  const { x, y } = tileXY(place)
  const tiles: [number, number][] = []
  for (let tx = Math.floor(x - 0.5); tx <= Math.floor(x + 0.5); tx++) for (let ty = Math.floor(y - 0.5); ty <= Math.floor(y + 0.5); ty++) tiles.push([tx, ty])
  const at = (tx: number, ty: number) => ({ position: 'absolute' as const, left: `${(tx - x + 0.5) * 100}%`, top: `${(ty - y + 0.5) * 100}%`, width: '100%', height: '100%' })
  return (
    <div className="c">
      <div className="row">
        <div className="t">Radar, past hour</div>
        <button className="tg" onClick={() => setPlaying(!playing)}>{playing ? 'Pause' : 'Play'}</button>
      </div>
      <div role="img" aria-label={`Rain radar around ${place.name} at ${clock(radar.frames[n].time)}`} style={{ position: 'relative', aspectRatio: '1', marginTop: 8, borderRadius: 12, overflow: 'hidden', background: '#E9E2F5' }}>
        {tiles.map(([tx, ty]) => <img key={`m${tx},${ty}`} alt="" src={`https://tile.openstreetmap.org/${Z}/${tx}/${ty}.png`} style={{ ...at(tx, ty), filter: 'saturate(0.35) sepia(0.2)' }} />)}
        {radar.frames.map((f, k) => tiles.map(([tx, ty]) => <img key={`${f.path}${tx},${ty}`} alt="" crossOrigin="anonymous" src={tileUrl(radar, f, tx, ty)} style={{ ...at(tx, ty), opacity: k === n ? 0.85 : 0 }} />))}
        <span style={{ position: 'absolute', left: '50%', top: '50%', width: 10, height: 10, margin: -5, background: '#3B2F5B', border: '2px solid #FFE29A' }} />
      </div>
      <p className="s">{clock(radar.frames[n].time)}. You are the square ({place.name}). Darker blue is heavier rain.</p>
      <p className="s">Radar: <a href="https://www.rainviewer.com/">RainViewer</a>. Map © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors.</p>
    </div>
  )
}

export default function Rain() {
  const [place, setPlace] = useState(PLACES.find((p) => p.id === 'cashmere') ?? PLACES[0])
  const radar = usePolled('radar', getRadar)
  const hours = usePolled(place.id, () => getHours(place))
  const sunset = usePolled<SunsetQuality | null>(`sunset-${place.id}`, () => fetchSunsetQuality(place.lat, place.lon, new Date(), new AbortController().signal))
  const wet = useRadarHere(radar?.data, place)
  const h = hours?.data
  const now = h?.[0]
  const next = h?.slice(0, 3).find((x) => x.mm >= 0.2)
  const heavy = now !== undefined && now.mm >= 4
  const level: Level = heavy ? 'heavy' : wet || (now && now.mm >= 0.2) ? 'light' : next ? 'soon' : 'dry'
  const title = wet ? `Radar shows rain over ${place.name}` : wet === false ? `No rain on radar over ${place.name}` : 'Checking the radar…'
  const forecast = !h ? (hours?.error ? 'Couldn’t reach the forecast.' : 'Loading the forecast…') : heavy ? 'The forecast says heavy rain this hour.' : next ? `The forecast has about ${next.mm} mm in the hour from ${clock(next.t)}.` : 'The forecast has no real rain in the next 3 hours.'
  const stamp = radar?.data?.frames.at(-1)?.time

  return (
    <>
      <Hd title="Rain" sub={`${place.name} · next few hours`} />
      <div className="m20 places" role="group" aria-label="Place">
        {PLACES.map((p) => <button key={p.id} className={`pill ${p === place ? 'on' : ''}`} aria-pressed={p === place} onClick={() => setPlace(p)}>{p.name}</button>)}
      </div>
      <div className="m20" style={{ marginBottom: 10 }}><Scene level={level} /></div>
      <div className="c y" aria-live="polite">
        <div className="t">{radar?.error ? 'Radar unavailable' : title}</div>
        <p className="s">{forecast}{stamp ? ` Radar as of ${clock(stamp)}.` : ''}</p>
      </div>
      {radar?.data ? <RadarMap key={place.id} radar={radar.data} place={place} /> : <div className="c">{radar?.error ? 'Couldn’t load the radar. It will try again in a few minutes.' : 'Loading the radar…'}</div>}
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
      {sunset?.data && <RowCard title={`Sunset quality · ${sunset.data.label}${sunset.data.isTomorrow ? ' tomorrow' : ''}`} sub={`${sunset.data.note}. ${sunset.data.score}/100, a rough guide.`} chip={`Golden hour ${clock(sunset.data.goldenHour.getTime() / 1000)}`} />}
      <p className="s m20">Forecast from Open-Meteo.com (CC BY 4.0).</p>
    </>
  )
}
