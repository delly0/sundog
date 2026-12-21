import { useEffect, useState } from 'react'
import type { Place } from '../places'
import { RowCard } from '../ui'
import { fetchSunsetQuality, type SunsetQuality } from './sunset'

export default function SunsetCard({ place }: { place: Place }) {
  const [res, setRes] = useState<{ id: string; q: SunsetQuality }>()
  useEffect(() => {
    const ac = new AbortController()
    const run = () => fetchSunsetQuality(place.lat, place.lon, new Date(), ac.signal).then((q) => q && setRes({ id: place.id, q })).catch(() => {})
    run()
    const id = setInterval(run, 30 * 60_000)
    return () => {
      ac.abort()
      clearInterval(id)
    }
  }, [place])
  if (res?.id !== place.id) return null
  const q = res.q
  const at = q.goldenHour.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit', timeZone: 'Australia/Brisbane' }).replace(' ', '')
  return <RowCard title={`Sunset quality · ${q.label}${q.isTomorrow ? ' tomorrow' : ''}`} sub={`${q.note}. ${q.score}/100: cloud ${q.parts.canvas}, clear gap ${q.parts.gap}, low cloud ${q.parts.lowFar}${q.parts.haze === null ? '' : `, haze ${q.parts.haze}`}. A rough guide.`} chip={`Golden hour ${at}`} />
}
