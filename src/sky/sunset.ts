import { Body, Observer, SearchRiseSet } from 'astronomy-engine'
import { sunPosition } from './sun'

// Sunset quality, plan v3: the colour comes from cloud toward the Sun, so sample Open-Meteo at three points
// along the Sun's direction (50, 100 and 150 km out) at sunset time. A rule of thumb, shown with its parts.
export type SunsetQuality = {
  score: number // 0 to 100
  label: 'Great' | 'Good' | 'Fair' | 'Poor'
  parts: { canvas: number; gap: number; lowFar: number; haze: number | null } // each 0 to 100
  sunset: Date
  goldenHour: Date
  isTomorrow: boolean
  note: string
}

function destination(lat: number, lon: number, bearingDeg: number, km: number): [number, number] {
  const R = 6371
  const d = km / R
  const b = (bearingDeg * Math.PI) / 180
  const p1 = (lat * Math.PI) / 180
  const l1 = (lon * Math.PI) / 180
  const p2 = Math.asin(Math.sin(p1) * Math.cos(d) + Math.cos(p1) * Math.sin(d) * Math.cos(b))
  const l2 = l1 + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(p1), Math.cos(d) - Math.sin(p1) * Math.sin(p2))
  return [(p2 * 180) / Math.PI, (((l2 * 180) / Math.PI + 540) % 360) - 180]
}

// "2026-12-21T18:00" for a Date, in Brisbane time (the hour key Open-Meteo returns).
function hourKey(d: Date) {
  const rounded = new Date(Math.round(d.getTime() / 3_600_000) * 3_600_000)
  return rounded.toLocaleString('sv-SE', { timeZone: 'Australia/Brisbane', hour12: false }).replace(' ', 'T').slice(0, 13) + ':00'
}

const clamp = (n: number) => Math.max(0, Math.min(1, n))

export async function fetchSunsetQuality(lat: number, lon: number, now: Date, signal?: AbortSignal): Promise<SunsetQuality> {
  const obs = new Observer(lat, lon, 0)
  const set = SearchRiseSet(Body.Sun, obs, -1, now, 2)
  if (!set) throw new Error('no sunset')
  const sunset = set.date
  const az = sunPosition(lat, lon, sunset).az
  const pts = [50, 100, 150].map((km) => destination(lat, lon, az, km))
  const key = hourKey(sunset)
  const q = new URLSearchParams({
    latitude: pts.map((p) => p[0].toFixed(3)).join(','),
    longitude: pts.map((p) => p[1].toFixed(3)).join(','),
    hourly: 'cloud_cover_low,cloud_cover_mid,cloud_cover_high',
    timezone: 'Australia/Brisbane',
    forecast_days: '3',
  })
  const res = await fetch(`https://api.open-meteo.com/v1/forecast?${q}`, { signal })
  if (!res.ok) throw new Error(`Open-Meteo ${res.status}`)
  const json = await res.json()
  const arr = Array.isArray(json) ? json : [json]
  const at = arr.map((j) => {
    const i = j.hourly.time.indexOf(key)
    if (i < 0) throw new Error('sunset hour not in forecast')
    return { low: j.hourly.cloud_cover_low[i] as number, mid: j.hourly.cloud_cover_mid[i] as number, high: j.hourly.cloud_cover_high[i] as number }
  })
  const [near, mid, far] = at

  // Haze: some aerosol helps colour, a lot dulls it. Optional.
  let haze: number | null = null
  try {
    const aq = new URLSearchParams({ latitude: String(lat), longitude: String(lon), hourly: 'aerosol_optical_depth', timezone: 'Australia/Brisbane', forecast_days: '3' })
    const r = await fetch(`https://air-quality-api.open-meteo.com/v1/air-quality?${aq}`, { signal })
    if (r.ok) {
      const j = await r.json()
      const i = j.hourly.time.indexOf(key)
      const aod = i >= 0 ? j.hourly.aerosol_optical_depth[i] : null
      if (typeof aod === 'number') haze = clamp(1 - Math.abs(aod - 0.2) / 0.5)
    }
  } catch {
    /* haze is a small part of the score; skip it if the air-quality call fails */
  }

  // Cloud to catch the light: high or middle cloud, best around half the sky, 100 to 150 km toward the Sun.
  const canopy = (Math.max(mid.high, mid.mid) + Math.max(far.high, far.mid)) / 2
  const canvas = clamp(1 - Math.abs(canopy - 55) / 55)
  // A clear gap near the horizon lets the low Sun light them from underneath.
  const gap = clamp(1 - (near.low * 0.7 + Math.max(near.mid, near.high) * 0.3) / 100)
  // Low cloud far out hides the horizon.
  const lowFar = clamp(1 - (mid.low + far.low) / 2 / 100)
  const base = 0.45 * canvas + 0.3 * gap + 0.15 * lowFar
  const score = Math.round(100 * (haze === null ? base / 0.9 : base + 0.1 * haze))
  const label = score >= 75 ? 'Great' : score >= 55 ? 'Good' : score >= 35 ? 'Fair' : 'Poor'
  const pct = (n: number) => Math.round(n * 100)
  const note = canvas < 0.3 ? (canopy < 20 ? 'Little cloud to catch the colour' : 'Heavy cloud toward the Sun') : gap < 0.4 ? 'Cloud near the horizon may block the light' : 'Cloud to catch colour, clearer near the horizon'
  const sameDay = (a: Date, b: Date) => a.toLocaleDateString('en-AU', { timeZone: 'Australia/Brisbane' }) === b.toLocaleDateString('en-AU', { timeZone: 'Australia/Brisbane' })
  return {
    score,
    label,
    parts: { canvas: pct(canvas), gap: pct(gap), lowFar: pct(lowFar), haze: haze === null ? null : pct(haze) },
    sunset,
    goldenHour: new Date(sunset.getTime() - 50 * 60_000),
    isTomorrow: !sameDay(sunset, now),
    note,
  }
}
