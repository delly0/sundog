import { useQuery } from 'convex/react'
import { makeFunctionReference } from 'convex/server'
import { PLACES, type Place } from '../places'

type State = { at: number; soon?: { now: number; later: number; from: string } } | null
const latest = makeFunctionReference<'query', { slug: string }, State>('sky:latestSatelliteBySlug')

function Card({ place }: { place: Place }) {
  const s = useQuery(latest, { slug: place.id })
  if (!s?.soon || Date.now() - s.at > 2 * 3_600_000) return null
  const { now, later, from } = s.soon
  const change = later - now > 15 ? 'More cloud on the way' : now - later > 15 ? 'Clearing' : 'Not much change'
  return (
    <div className="c">
      <div className="t">{place.name}, in an hour: {change.toLowerCase()}</div>
      <p className="s">Cloud {Math.round(now)}% then about {Math.round(later)}%{from ? `, drifting from the ${from}` : ''}. From the satellite, so a guess.</p>
    </div>
  )
}

export default function CloudSoon({ place }: { place?: Place }) {
  if (!import.meta.env.VITE_CONVEX_URL) return null
  return <>{(place ? [place] : PLACES).map((p) => <Card key={p.id} place={p} />)}</>
}
