import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery } from 'convex/react'
import { anyApi } from 'convex/server'
import { Card, Hd, Logo, load, save } from '../ui'
import { PLACES, type Place } from '../places'
import PixelSky from '../sky/PixelSky'
import { sunPosition } from '../sky/sun'
import { fetchSunsetQuality, type SunsetQuality } from '../sky/sunset'

const api = anyApi.together
const when = (t: number) => new Date(t).toLocaleString('en-AU', { weekday: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Australia/Brisbane' })

function myId() {
  let id = load<string>('sundog.me', '')
  if (!id) save('sundog.me', (id = crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-')))
  return id
}

type Hours = { time: number[]; cloud_cover: number[]; cloud_cover_low: number[]; cloud_cover_mid: number[]; cloud_cover_high: number[]; precipitation_probability: number[]; wind_speed_300hPa: number[]; wind_direction_300hPa: number[] }
const hourOf = (t: number) => new Date(t * 1000).toLocaleTimeString('en-AU', { hour: 'numeric', timeZone: 'Australia/Brisbane' })

function useData(place: Place) {
  const [now, setNow] = useState(() => Date.now())
  const [hours, setHours] = useState<Hours[]>()
  const [sunset, setSunset] = useState<SunsetQuality>()
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(id)
  }, [])
  const tick = Math.floor(now / 900_000) // refresh every 15 minutes
  useEffect(() => {
    Promise.all(PLACES.map(async (p) => {
      const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${p.lat}&longitude=${p.lon}&hourly=cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,precipitation_probability,wind_speed_300hPa,wind_direction_300hPa&forecast_hours=12&timeformat=unixtime`)
      if (!r.ok) throw new Error('forecast')
      return (await r.json()).hourly as Hours
    })).then(setHours).catch(() => {})
  }, [tick])
  useEffect(() => {
    // Look back an hour so tonight's sunset stays up while rating is open.
    fetchSunsetQuality(place.lat, place.lon, new Date(Date.now() - 3600_000), new AbortController().signal).then(setSunset).catch(() => {})
  }, [place, tick])
  return { now, hours, sunset }
}

// Carry high cloud from one place to the other on the wind about 9 km up.
function heading(hours: Hours[]) {
  const [g, c] = PLACES
  const north = (g.lat - c.lat) * 111
  const east = (g.lon - c.lon) * 99
  const km = Math.hypot(north, east)
  const toCashmere = (Math.atan2(-east, -north) * 180) / Math.PI
  for (const [from, to, bearing, h] of [[g, c, toCashmere, hours[0]], [c, g, toCashmere + 180, hours[1]]] as const) {
    const speed = h.wind_speed_300hPa[0] * Math.cos(((h.wind_direction_300hPa[0] + 180 - bearing) * Math.PI) / 180)
    const n = Math.max(1, Math.round(km / speed))
    if (h.cloud_cover_high[0] >= 30 && speed > 0 && n <= 6) return `${from.name}’s high cloud may reach ${to.name} in about ${n} ${n === 1 ? 'hour' : 'hours'}. A rough guess.`
  }
  return 'No high cloud looks to be drifting between you right now.'
}

function clearTonight(hours: Hours[], from: number) {
  const i = hours[0].time.findIndex((t, k) => t + 3600 > from && hours.every((h) => h.cloud_cover[k] < 30))
  if (i < 0) return 'Not looking likely in the next 12 hours.'
  return hours[0].time[i] <= from ? 'Yes, both skies look clear.' : `Not yet. Both should be clear around ${hourOf(hours[0].time[i])}.`
}

function TogetherView() {
  const [me] = useState(myId)
  const s = useQuery(api.state, { me })
  const create = useMutation(api.create)
  const join = useMutation(api.join)
  const ping = useMutation(api.ping)
  const rate = useMutation(api.rate)
  const [code, setCode] = useState('')
  const [bad, setBad] = useState(false)
  const [place, setPlace] = useState(() => PLACES.find((p) => p.id === load('sundog.place', 'cashmere')) ?? PLACES[0])
  const { now, hours, sunset } = useData(place)
  // Pick the saved place nearest this phone. The coordinates never leave it.
  const [located, setLocated] = useState(false)
  useEffect(() => {
    navigator.geolocation?.getCurrentPosition(({ coords }) => {
      const far = (p: Place) => Math.hypot(p.lat - coords.latitude, (p.lon - coords.longitude) * 0.89)
      const near = [...PLACES].sort((a, b) => far(a) - far(b))[0]
      setPlace(near)
      setLocated(true)
      save('sundog.place', near.id)
    }, () => {}, { maximumAge: 600_000, timeout: 10_000 })
  }, [])
  const uploadUrl = useMutation(api.uploadUrl)
  const postcard = useMutation(api.postcard)
  const skies = useRef<HTMLDivElement>(null)
  const [sending, setSending] = useState('')
  // A postcard is a pixel snapshot of your own sky, taken from the canvas on screen.
  const send = async () => {
    const canvas = skies.current?.children[PLACES.indexOf(place)]?.querySelector('canvas')
    if (!canvas) return setSending('Your sky is still loading.')
    setSending('Sending…')
    try {
      const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'))
      const url = await uploadUrl({ me })
      if (!blob || !url) throw new Error('postcard')
      const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'image/png' }, body: blob })
      if (!r.ok) throw new Error('upload')
      await postcard({ me, storageId: (await r.json()).storageId, note: place.name })
      setSending('Postcard sent.')
    } catch {
      setSending('That didn’t send. Try again.')
    }
  }
  const at = sunset?.sunset.getTime()
  const open = at !== undefined && now >= at && now < at + 3600_000
  const mins = at === undefined ? 0 : Math.ceil((at - now) / 60_000)

  return (
    <>
      <Hd title="Together" sub="Two skies, one evening" />
      <div ref={skies} className="m20" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 10 }}>
        {PLACES.map((p, k) => {
          const h = hours?.[k]
          const sun = sunPosition(p.lat, p.lon, new Date(now))
          return (
            <div key={p.id}>
              <div className="t" style={{ textAlign: 'center', marginBottom: 8 }}>{p.name}</div>
              {h && <PixelSky sky={{ sunAlt: sun.alt, sunAz: sun.az, high: h.cloud_cover_high[0], mid: h.cloud_cover_mid[0], low: h.cloud_cover_low[0], rainChance: h.precipitation_probability[0], sundog: false }} />}
            </div>
          )
        })}
      </div>
      <Card title="Cloud heading your way" sub={hours ? heading(hours) : 'Loading the forecast…'} />
      <Card title="Both clear tonight?" sub={hours ? clearTonight(hours, Math.max(now, at ?? now) / 1000) : 'Loading the forecast…'} />
      {s?.paired ? (
        <div className="m20" style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
          <button className="pill" style={{ flex: 1, background: '#FFE29A' }} onClick={() => ping({ me })}>Look up (ping them)</button>
          <button className="pill on" style={{ flex: 1 }} onClick={send}>Send postcard</button>
        </div>
      ) : s !== undefined && (
        <div className="c y">
          <div className="t">{s ? `Your code: ${s.code}` : 'Pair your two phones'}</div>
          <p className="s">{s ? 'Enter it on the other phone.' : 'One of you makes a code, the other types it in.'}</p>
          {!s && <button className="tg" onClick={() => create({ me })}>Make a code</button>}
          <div className="row">
            <input aria-label="Pairing code" placeholder="Their code" value={code} maxLength={6} autoCapitalize="characters" onChange={(e) => { setCode(e.target.value); setBad(false) }} style={{ width: 120, font: 'inherit', padding: 6 }} />
            <button className="tg" onClick={async () => setBad(!(await join({ me, code })))}>Join</button>
          </div>
          {bad && <p className="s" role="alert">That code didn’t work. Check it and try again.</p>}
        </div>
      )}
      {s?.paired && <p className="s m20">Sending from {place.name}{located ? ', by your location' : '. Allow location to set this automatically'}.</p>}
      {sending && <p className="s m20" role="status">{sending}</p>}
      {s?.pings[0] && <p className="s m20">{s.pings[0].mine ? 'You' : 'They'} said look up, {when(s.pings[0].at)}.</p>}
      {!!s?.postcards.length && (
        <div className="m20" style={{ display: 'flex', gap: 16, overflowX: 'auto', scrollSnapType: 'x mandatory', padding: 6, marginBottom: 6 }}>
          {s.postcards.map((c: { id: string; at: number; mine: boolean; url: string; place?: string }) => (
            <figure key={c.id} style={{ flex: '0 0 82%', scrollSnapAlign: 'center', margin: 0, padding: 8, background: '#FFF6E9', boxShadow: '0 -4px #3B2F5B, 0 4px #3B2F5B, -4px 0 #3B2F5B, 4px 0 #3B2F5B' }}>
              <img src={c.url} alt={`Postcard from ${c.mine ? 'you' : 'them'}`} style={{ display: 'block', width: '100%', imageRendering: 'pixelated', border: '3px solid #F7C7A4' }} />
              <figcaption style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginTop: 8 }}>
                <div>
                  <div className="t">Hi from {c.place ?? 'the sky'}!</div>
                  <p className="s" style={{ margin: 0 }}>♥ {c.mine ? 'you' : 'them'}, {when(c.at)}</p>
                </div>
                <span style={{ padding: 4, border: '3px dotted #E8828C', lineHeight: 0 }}><Logo size={28} /></span>
              </figcaption>
            </figure>
          ))}
        </div>
      )}
      {sunset && at !== undefined && (
        <div className="c">
          <div className="row">
            <div>
              <div className="t">Sunset at {new Date(at).toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit', timeZone: 'Australia/Brisbane' })}</div>
              <p className="s">Predicted {sunset.label}. Rating opens at sunset and stays for an hour.</p>
            </div>
            <span className="chip">{open ? 'open now' : mins > 90 ? `in ${Math.round(mins / 60)} h` : `in ${Math.max(0, mins)} min`}</span>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            {[1, 2, 3, 4, 5].map((n) => <button key={n} className="tg" disabled={!open || !s?.paired} onClick={() => rate({ me, value: n })} style={{ flex: 1, opacity: open && s?.paired ? 1 : 0.45 }}>{n}</button>)}
          </div>
          {s?.ratings.map((r: { id: string; at: number; mine: boolean; value: number }) => <p key={r.id} className="s">{r.mine ? 'You' : 'Them'}: {r.value}/5, {when(r.at)}</p>)}
        </div>
      )}
      <p className="s m20">Only the two of you can see ratings and postcards. Forecast from Open-Meteo.com.</p>
    </>
  )
}

export default function Together() {
  if (!import.meta.env.VITE_CONVEX_URL) return <Hd title="Together" sub="Pairing needs Convex. Run npx convex dev, then reload." />
  return <TogetherView />
}
