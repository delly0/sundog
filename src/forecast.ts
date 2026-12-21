import type { Place } from './places'

// Forecast-only data (plan v3, build step 2): Open-Meteo, free for non-commercial use, credit under CC BY 4.0.
export type Forecast = {
  temp: number
  feelsLike: number
  rainChance: number
  uv: number
  windKmh: number
  cloudLow: number
  cloudMid: number
  cloudHigh: number
  sunset: string
  updated: string
}

export async function fetchForecast(p: Place, signal?: AbortSignal): Promise<Forecast> {
  const q = new URLSearchParams({
    latitude: String(p.lat),
    longitude: String(p.lon),
    timezone: 'Australia/Brisbane',
    current: 'temperature_2m,apparent_temperature,wind_speed_10m,cloud_cover_low,cloud_cover_mid,cloud_cover_high,uv_index',
    hourly: 'precipitation_probability',
    daily: 'sunset',
    forecast_days: '1',
  })
  const r = await fetch(`https://api.open-meteo.com/v1/forecast?${q}`, { signal })
  if (!r.ok) throw new Error(`Open-Meteo ${r.status}`)
  const j = await r.json()
  const hour = new Date().getHours()
  return {
    temp: Math.round(j.current.temperature_2m),
    feelsLike: Math.round(j.current.apparent_temperature),
    rainChance: j.hourly.precipitation_probability[hour] ?? 0,
    uv: Math.round(j.current.uv_index),
    windKmh: Math.round(j.current.wind_speed_10m),
    cloudLow: j.current.cloud_cover_low,
    cloudMid: j.current.cloud_cover_mid,
    cloudHigh: j.current.cloud_cover_high,
    sunset: String(j.daily.sunset[0]).slice(11, 16),
    updated: j.current.time,
  }
}

// Plan v3 "Look up" rule of thumb: high cloud 40-90%, mid and low under 30%. A chance, never a promise.
export const sundogChance = (f: Forecast) => f.cloudHigh >= 40 && f.cloudHigh <= 90 && f.cloudMid < 30 && f.cloudLow < 30
