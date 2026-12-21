import { useEffect, useRef, useState } from 'react'
import { PLACES, type Place } from '../places'

export type RadarFrame = { time: number; tiles: Record<string, string> }
const Z = 7
const S = 96 // canvas pixels across one tile width

function tileXY(p: Place) {
  const n = 2 ** Z
  const r = (p.lat * Math.PI) / 180
  return { x: ((p.lon + 180) / 360) * n, y: ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n }
}

const load = (src: string) =>
  new Promise<HTMLImageElement | null>((done) => {
    const i = new Image()
    i.crossOrigin = 'anonymous'
    i.onload = () => done(i)
    i.onerror = () => done(null)
    i.src = src
  })

// Stitch the tiles around a place onto a tiny canvas, then repaint every pixel in Sundog colours.
async function layer(x: number, y: number, url: (tx: number, ty: number) => string | undefined, paint: (r: number, g: number, b: number, a: number) => string | null) {
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  for (let tx = Math.floor(x - 0.5); tx <= Math.floor(x + 0.5); tx++) for (let ty = Math.floor(y - 0.5); ty <= Math.floor(y + 0.5); ty++) {
    const src = url(tx, ty)
    const img = src ? await load(src) : null
    if (img) ctx.drawImage(img, Math.round((tx - x + 0.5) * S), Math.round((ty - y + 0.5) * S), S, S)
  }
  const d = ctx.getImageData(0, 0, S, S).data
  ctx.clearRect(0, 0, S, S)
  for (let i = 0; i < d.length; i += 4) {
    const col = paint(d[i], d[i + 1], d[i + 2], d[i + 3])
    if (col) {
      ctx.fillStyle = col
      ctx.fillRect((i / 4) % S, Math.floor(i / 4 / S), 1, 1)
    }
  }
  return c
}

export default function RadarPixels({ frame, place }: { frame: RadarFrame; place: Place }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const { x, y } = tileXY(place)
  const [land, setLand] = useState<{ id: string; c: HTMLCanvasElement }>()
  useEffect(() => {
    layer(x, y, (tx, ty) => `https://tile.openstreetmap.org/${Z}/${tx}/${ty}.png`, (r, _g, b, a) => (a && b > r + 25 ? '#C9BCE6' : '#FBEBDD')).then((c) => setLand({ id: place.id, c }))
  }, [place])
  useEffect(() => {
    let live = true
    layer(x, y, (tx, ty) => frame.tiles[`${tx}/${ty}`], (r, g, b, a) => (a <= 90 ? null : r > b || r + g + b < 330 ? '#5E8FD0' : r + g + b < 450 ? '#8DB8E8' : '#BDD7F2')).then((rain) => {
      const ctx = ref.current?.getContext('2d')
      if (!live || !ctx || land?.id !== place.id) return
      ctx.drawImage(land.c, 0, 0)
      ctx.drawImage(rain, 0, 0)
      for (const p of PLACES) {
        const t = tileXY(p)
        const px = Math.round((t.x - x + 0.5) * S)
        const py = Math.round((t.y - y + 0.5) * S)
        ctx.fillStyle = '#3B2F5B'
        ctx.fillRect(px - 2, py - 2, 5, 5)
        ctx.fillStyle = p.id === place.id ? '#FFE29A' : '#FFF6E9'
        ctx.fillRect(px - 1, py - 1, 3, 3)
      }
    })
    return () => { live = false }
  }, [frame, land, place])
  return <canvas ref={ref} width={S} height={S} role="img" aria-label={`Pixel rain radar around ${place.name}`} style={{ display: 'block', width: '100%', marginTop: 8, borderRadius: 12, imageRendering: 'pixelated' }} />
}
