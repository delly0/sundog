import { useEffect, useRef, useState } from 'react'
import { Body, Equator, Observer, RotateVector, Rotation_EQJ_HOR, Vector, MakeTime } from 'astronomy-engine'
import type { Place } from '../places'

type Data = { stars: [number, number, number][]; lines: [number, number][][]; names: [string, number, number][] }
const PLANETS: [Body, string][] = [[Body.Mercury, '#D9C2D9'], [Body.Venus, '#FFFFFF'], [Body.Mars, '#E8828C'], [Body.Jupiter, '#F7C7A4'], [Body.Saturn, '#FFE29A'], [Body.Moon, '#FFF3C4']]
// Southern Cross and the two pointers: right ascension and declination in degrees.
const MARKS: [string, number, number][] = [['Southern Cross', 187.5, -60], ['Alpha Centauri', 219.9, -60.83], ['Hadar', 210.96, -60.37]]
const SIZE = 720
const C = SIZE / 2
const R = C - 28
const RAD = Math.PI / 180

export default function StarMap({ place, when, names }: { place: Place; when: Date; names: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState(false)
  useEffect(() => {
    fetch('/stars.json').then((r) => (r.ok ? r.json() : Promise.reject())).then(setData).catch(() => setError(true))
  }, [])

  useEffect(() => {
    const ctx = ref.current?.getContext('2d')
    if (!ctx || !data) return
    const time = MakeTime(when)
    const obs = new Observer(place.lat, place.lon, 0)
    const rot = Rotation_EQJ_HOR(time, obs)
    // Horizon-centred view looking up: north at the top, east on the left.
    const project = (ra: number, dec: number) => {
      const c = Math.cos(dec * RAD)
      const h = RotateVector(rot, new Vector(c * Math.cos(ra * RAD), c * Math.sin(ra * RAD), Math.sin(dec * RAD), time))
      const alt = Math.asin(h.z) / RAD
      const az = Math.atan2(-h.y, h.x)
      const d = ((90 - alt) / 90) * R
      return { x: C - d * Math.sin(az), y: C - d * Math.cos(az), up: alt > 0 }
    }
    const limit = 6.7 - 0.3 * place.bortle // brighter skies hide fainter stars
    const stars = data.stars.filter((s) => s[2] <= limit).map((s) => ({ ...project(s[0], s[1]), mag: s[2] })).filter((s) => s.up)
    const lines = data.lines.map((l) => l.map((p) => project(...p))).filter((l) => l.some((p) => p.up))
    const planets = PLANETS.map(([body, color]) => {
      const eq = Equator(body, time, obs, false, true)
      return { ...project(eq.ra * 15, eq.dec), name: String(body), color }
    }).filter((p) => p.up)

    const label = (text: string, x: number, y: number, color: string) => {
      ctx.font = '700 19px Nunito, sans-serif'
      const w = ctx.measureText(text).width
      ctx.fillStyle = color
      ctx.fillText(text, Math.max(4, Math.min(SIZE - w - 4, x + 10)), y - 8)
    }
    const draw = (tick: number) => {
      ctx.clearRect(0, 0, SIZE, SIZE)
      ctx.save()
      ctx.beginPath()
      ctx.arc(C, C, R, 0, 2 * Math.PI)
      ctx.fillStyle = '#2E2449'
      ctx.fill()
      ctx.clip()
      ctx.strokeStyle = '#8F7DBB'
      ctx.lineWidth = 2
      ctx.setLineDash([2, 6])
      ctx.lineDashOffset = -(tick % 8)
      for (const l of lines) {
        ctx.beginPath()
        l.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)))
        ctx.stroke()
      }
      stars.forEach((s, i) => {
        const z = s.mag < 1 ? 7 : s.mag < 2.5 ? 5 : s.mag < 4 ? 3 : 2
        ctx.globalAlpha = (i * 7 + tick) % 41 === 0 ? 0.35 : 1
        ctx.fillStyle = s.mag < 2.5 ? '#FFE29A' : '#FFF6E9'
        ctx.fillRect(s.x - z / 2, s.y - z / 2, z, z)
      })
      ctx.globalAlpha = 1
      ctx.restore()
      if (names) for (const [n, ra, dec] of data.names) {
        const p = project(ra, dec)
        if (p.up) label(n, p.x, p.y, '#B9A8DB')
      }
      for (const p of planets) {
        ctx.fillStyle = p.color
        const z = p.name === 'Moon' ? 18 : 10
        ctx.fillRect(p.x - z / 2, p.y - z / 2, z, z)
        label(p.name, p.x, p.y, p.color)
      }
      for (const [n, ra, dec] of MARKS) {
        const p = project(ra, dec)
        if (p.up) label(n, p.x, n === 'Hadar' ? p.y + 28 : p.y, '#FFE29A')
      }
      ctx.font = '700 22px "Pixelify Sans", monospace'
      ctx.fillStyle = '#3B2F5B'
      ctx.textAlign = 'center'
      ;[['N', C, 20], ['S', C, SIZE - 6], ['E', 12, C + 7], ['W', SIZE - 12, C + 7]].forEach(([t, x, y]) => ctx.fillText(String(t), Number(x), Number(y)))
      ctx.textAlign = 'left'
    }
    let tick = 0
    draw(0)
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const id = setInterval(() => !document.hidden && draw(++tick), 125)
    return () => clearInterval(id)
  }, [data, place, when, names])

  if (error) return <div className="c"><b>Couldn’t load the stars.</b><p className="s">Reload once you’re online.</p></div>
  const cross = 'Star map with constellations, planets, the Moon and, when they are up, the Southern Cross and its pointers'
  return <canvas ref={ref} width={SIZE} height={SIZE} role="img" aria-label={cross} style={{ display: 'block', width: '100%' }} />
}
