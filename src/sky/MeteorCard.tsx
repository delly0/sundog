import { moonInfo } from './sun'
import type { Place } from '../places'

// Showers visible from Queensland: [month, peak day, name]. Peak dates shift by about a day between years.
const SHOWERS: [number, number, string][] = [[5, 6, 'Eta Aquariids'], [7, 30, 'Southern Delta Aquariids'], [10, 21, 'Orionids'], [11, 17, 'Leonids'], [12, 14, 'Geminids']]

export default function MeteorCard({ place }: { place: Place }) {
  const now = Date.now()
  const y = new Date(now).getFullYear()
  // 2 am Queensland time on the morning after the peak date.
  const [at, name] = [y, y + 1].flatMap((yr) => SHOWERS.map(([m, d, n]) => [Date.UTC(yr, m - 1, d, 16), n] as const)).find(([t]) => t > now - 86_400_000)!
  const moon = moonInfo(place.lat, place.lon, new Date(at))
  const glare = moon.alt > 0 && moon.lit > 0.4
  return (
    <div className="c">
      <div className="t">Meteors: {name}</div>
      <p className="s">Best around {new Date(at).toLocaleDateString('en-AU', { day: 'numeric', month: 'long', timeZone: 'Australia/Brisbane' })}, after midnight. {glare ? 'The Moon will wash out the faint ones.' : 'Little moonlight, so a good year to look.'}</p>
    </div>
  )
}
