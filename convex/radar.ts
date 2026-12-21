'use node'
import { PNG } from 'pngjs'
import { internal } from './_generated/api'
import { internalAction } from './_generated/server'

const Z = 7
const KM_PER_PX = 1.09 // at zoom 7, about 27 degrees south
type Place = { slug: string; lat: number; lon: number }
type Grid = (x: number, y: number) => boolean // wet at this world pixel?

const pixel = (p: Place) => {
  const n = 2 ** Z * 256
  const r = (p.lat * Math.PI) / 180
  return { x: Math.round(((p.lon + 180) / 360) * n), y: Math.round(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n) }
}

// How far the rain moved between two frames (pixels per frame), by trying shifts around the place.
function motion(a: Grid, b: Grid, cx: number, cy: number) {
  let best = { dx: 0, dy: 0, score: 0 }
  for (let dx = -14; dx <= 14; dx++) for (let dy = -14; dy <= 14; dy++) {
    let both = 0
    let either = 0
    for (let x = cx - 90; x <= cx + 90; x += 3) for (let y = cy - 90; y <= cy + 90; y += 3) {
      const p = a(x - dx, y - dy)
      const q = b(x, y)
      if (p && q) both++
      if (p || q) either++
    }
    const score = either > 20 ? both / either : 0
    if (score > best.score) best = { dx, dy, score }
  }
  return best
}

const near = (g: Grid, x: number, y: number) => {
  let n = 0
  for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) if (g(Math.round(x) + i, Math.round(y) + j)) n++
  return n >= 3
}

export const refresh = internalAction({
  args: {},
  handler: async (ctx) => {
    const places: Place[] = await ctx.runQuery(internal.sky.allPlaces)
    const old = await ctx.runQuery(internal.radarData.state)
    const index = await (await fetch('https://api.rainviewer.com/public/weather-maps.json')).json()
    const past: { time: number; path: string }[] = index.radar.past.slice(-7)
    const latest = past[past.length - 1]
    if (!places.length || !latest || old?.frames.at(-1)?.time === latest.time) return

    // The tiles that cover half a tile either side of each place.
    const keys = new Set<string>()
    for (const p of places) {
      const { x, y } = pixel(p)
      for (const dx of [-128, 128]) for (const dy of [-128, 128]) keys.add(`${Math.floor((x + dx) / 256)}/${Math.floor((y + dy) / 256)}`)
    }

    const frames = []
    const grids: Grid[] = []
    for (const f of past) {
      const kept = old?.frames.find((o: { time: number }) => o.time === f.time)
      const tiles: Record<string, string> = {}
      const images = new Map<string, PNG>()
      for (const key of keys) {
        let blob = kept?.tiles[key] ? await ctx.storage.get(kept.tiles[key]) : null
        if (blob) tiles[key] = kept.tiles[key]
        else {
          const r = await fetch(`${index.host}${f.path}/256/${Z}/${key}/2/1_1.png`)
          if (!r.ok) throw new Error(`RainViewer ${r.status}`)
          blob = await r.blob()
          tiles[key] = await ctx.storage.store(blob)
        }
        images.set(key, PNG.sync.read(Buffer.from(await blob.arrayBuffer())))
      }
      frames.push({ time: f.time, tiles })
      grids.push((x, y) => (images.get(`${Math.floor(x / 256)}/${Math.floor(y / 256)}`)?.data[(((y & 255) << 8) + (x & 255)) * 4 + 3] ?? 0) > 90)
    }

    // Live backtest: mark earlier guesses against what the radar now shows, beside "nothing changes".
    const score = old?.score ?? { wet: 0, model: [0, 0], same: [0, 0] } // [hits, wrong]
    const pending = []
    const now = grids[grids.length - 1]
    const out: Record<string, { wet: boolean; minutes: number | null; match: number }> = {}
    for (const p of places) {
      const { x, y } = pixel(p)
      const wet = near(now, x, y)
      for (const g of old?.pending ?? []) {
        if (g.slug !== p.slug || g.target !== latest.time) continue
        if (!wet && !g.model && !g.same) continue // dry and nobody said rain: proves nothing
        score.wet++
        for (const k of ['model', 'same'] as const) {
          if (g[k] && wet) score[k][0]++
          else if (g[k] !== wet) score[k][1]++
        }
      }
      // Average the movement over the last three steps, weighted by how well each matched.
      const steps = [1, 2, 3].filter((i) => grids.length > i).map((i) => motion(grids[grids.length - 1 - i], grids[grids.length - i], x, y))
      const total = steps.reduce((s, m) => s + m.score, 0)
      const dx = total ? steps.reduce((s, m) => s + m.dx * m.score, 0) / total : 0
      const dy = total ? steps.reduce((s, m) => s + m.dy * m.score, 0) / total : 0
      const ahead = (mins: number) => near(now, x - (dx * mins) / 10, y - (dy * mins) / 10)
      let minutes: number | null = null
      for (let m = 1; m <= 60 && minutes === null && total && Math.hypot(dx, dy) * KM_PER_PX > 0.5; m++) if (ahead(m)) minutes = m
      out[p.slug] = { wet, minutes: wet ? 0 : minutes, match: steps.length ? total / steps.length : 0 }
      for (let m = 10; m <= 60; m += 10) pending.push({ slug: p.slug, target: latest.time + m * 60, model: ahead(m), same: wet })
    }
    const waiting = (old?.pending ?? []).filter((g: { target: number }) => g.target > latest.time)
    await ctx.runMutation(internal.radarData.save, { state: { frames, places: out, score, pending: [...waiting, ...pending] } })
  },
})
