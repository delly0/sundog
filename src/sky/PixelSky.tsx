import { useEffect, useRef } from 'react'

export type Moon = { alt: number; az: number; elong: number }
export type SkyInput = { sunAlt: number; sunAz: number; high: number; mid: number; low: number; rainChance: number; sundog: boolean; moon?: Moon; types?: { type: string; share: number }[] }

const W = 192
const H = 108
const HORIZON = 82 // ground starts here
const FOV = 250 // degrees of sky across the picture, facing north, so sunrise and sunset sit inside the frame

type RGB = [number, number, number]
const hex = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]
// Three-stop sky columns (top, middle, horizon) for night, dusk and day. All from the brand palette.
const NIGHT = ['#2E2449', '#3B2F5B', '#4B3D75'].map(hex)
const DUSK = ['#8F86C9', '#C9A2C8', '#F7C7A4'].map(hex)
const DAY = ['#8FB8E8', '#B7D3F0', '#F7D9B5'].map(hex)
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]

function palette(alt: number): { stops: RGB[]; ground: RGB; cloud: RGB; shade: RGB } {
  const k = Math.max(0, Math.min(1, (alt + 6) / 12)) // night -> dusk
  const d = Math.max(0, Math.min(1, (alt - 4) / 12)) // dusk -> day
  const stops = [0, 1, 2].map((i) => mix(mix(NIGHT[i], DUSK[i], k), DAY[i], d))
  return {
    stops,
    ground: mix(mix(hex('#2E2449'), hex('#7C6F9E'), k), hex('#CDE7C4'), d),
    cloud: mix(mix(hex('#5E4D8C'), hex('#FFF6E9'), k), hex('#FFFFFF'), d),
    shade: mix(mix(hex('#4B3D75'), hex('#E7C9D6'), k), hex('#E6EEF8'), d),
  }
}

// Tiny seeded random so clouds keep their shape between frames.
const rng = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647

export type CloudKind = 'cirro' | 'alto' | 'cumulo' | 'strato' | 'nimbo' | 'cumulonimbus'
type Puff = { x: number; y: number; w: number; speed: number; kind: CloudKind }

// Without satellite types, draw clouds by layer cover: wisps high, patches in the middle, puffs low.
// With them, draw each type the satellite saw, in proportion to its share of the sky.
function makePuffs(s: SkyInput): Puff[] {
  const r = rng(7)
  const out: Puff[] = []
  const add = (n: number, kind: CloudKind, y0: number, y1: number, w0: number, w1: number, speed: number) => {
    for (let i = 0; i < n; i++) out.push({ x: r() * W, y: y0 + r() * (y1 - y0), w: w0 + r() * (w1 - w0), speed, kind })
  }
  if (!s.types) {
    add(Math.round(s.high / 8), 'cirro', 6, 30, 16, 34, 0.35)
    add(Math.round(s.mid / 10), 'alto', 20, 48, 12, 24, 0.6)
    add(Math.round(s.low / 9), 'cumulo', 50, 74, 10, 22, 0.9)
    return out
  }
  for (const t of s.types) {
    const n = t.share / 100
    switch (t.type) {
      case 'cirro': add(Math.round(n * 13) + 1, 'cirro', 6, 30, 16, 34, 0.35); break
      case 'alto': add(Math.round(n * 12) + 1, 'alto', 20, 46, 18, 30, 0.6); break
      case 'cumulo': add(Math.round(n * 11) + 1, 'cumulo', 52, 74, 10, 22, 0.9); break
      case 'strato': add(Math.max(2, Math.round(n * 4)), 'strato', 56, 70, 70, 110, 0.5); break
      case 'nimbo': add(Math.max(2, Math.round(n * 4)), 'nimbo', 24, 40, 70, 120, 0.4); break
      case 'cumulonimbus': add(Math.max(1, Math.round(n * 3)), 'cumulonimbus', 40, 50, 30, 36, 0.2); break
    }
  }
  return out
}

const KIND_NAME: Record<string, string> = { cirro: 'Thin high cloud', alto: 'Middle cloud', cumulo: 'Puffy low cloud', strato: 'A flat low sheet of cloud', nimbo: 'Thick rain cloud', cumulonimbus: 'Storm cloud' }

export function skyText(s: SkyInput): string {
  const light = s.sunAlt < -6 ? 'night' : s.sunAlt < 12 ? 'low sun' : 'sun high'
  const top = s.types?.[0]
  const cloud = top && top.share >= 25
    ? KIND_NAME[top.type] ?? 'Some cloud'
    : s.high >= 40 && s.mid < 30 ? 'Thin high cloud' : s.low + s.mid > 60 ? 'Mostly cloudy' : s.low + s.mid + s.high < 25 ? 'Clear sky' : 'Some cloud'
  return `${cloud}, ${light}, ${s.rainChance >= 60 ? 'rain likely' : 'no rain'}`
}

export default function PixelSky({ sky }: { sky: SkyInput }) {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const cv = ref.current!
    const ctx = cv.getContext('2d')!
    const img = ctx.createImageData(W, H)
    const pal = palette(sky.sunAlt)
    const puffs = makePuffs(sky)
    const px = (x: number, y: number, c: RGB) => {
      x = Math.floor(x)
      y = Math.floor(y)
      if (x < 0 || y < 0 || x >= W || y >= H) return
      const i = (y * W + x) * 4
      img.data[i] = c[0]
      img.data[i + 1] = c[1]
      img.data[i + 2] = c[2]
      img.data[i + 3] = 255
    }
    const rect = (x: number, y: number, w: number, h: number, c: RGB) => {
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) px(x + i, y + j, c)
    }

    // Sun position: facing north, 250 degrees across the view, east on the right.
    const xy = (az: number, alt: number): [number, number] => [W / 2 + ((((az + 540) % 360) - 180) / FOV) * W, HORIZON * (1 - Math.max(-0.05, alt) / 75)]
    const [sx, sy] = xy(sky.sunAz, sky.sunAlt)
    const sunUp = sky.sunAlt > -2
    const butter = hex('#FFE29A')
    const dark = sky.high + sky.mid + sky.low > 150 || sky.rainChance >= 70

    const draw = (t: number) => {
      // dithered sky
      for (let y = 0; y < HORIZON; y++) {
        const v = (y / HORIZON) * 2
        const i0 = Math.min(1, Math.floor(v))
        const f = v - i0
        for (let x = 0; x < W; x++) {
          const th = (BAYER[(y % 4) * 4 + (x % 4)] + 0.5) / 16
          px(x, y, f > th ? pal.stops[i0 + 1] : pal.stops[i0])
        }
      }
      // stars once the sky is dark
      if (sky.sunAlt < -4) {
        const r = rng(99)
        const clear = 1 - Math.min(1, (sky.high * 0.8 + sky.mid * 0.9 + sky.low) / 150)
        for (let i = 0; i < 70 * clear; i++) px(r() * W, r() * (HORIZON - 4), hex(i % 5 === 0 ? '#FFE29A' : '#CFC6EE'))
      }
      // sun
      if (sunUp && sy < HORIZON) {
        const g = mix(butter, pal.stops[1], 0.55)
        rect(sx - 6, sy - 4, 13, 9, g)
        rect(sx - 4, sy - 6, 9, 13, g)
        rect(sx - 5, sy - 3, 11, 7, butter)
        rect(sx - 3, sy - 5, 7, 11, butter)
        if (sky.sundog) {
          const off = (22 / FOV) * W // a halo sits about 22 degrees away
          for (const sgn of [-1, 1]) {
            rect(sx + sgn * off - 2, sy - 2, 5, 5, mix(butter, hex("#FFFFFF"), 0.5))
            rect(sx + sgn * off - 1, sy - 1, 3, 3, butter)
          }
        }
      }
      // moon: real position and phase, lit side turned toward the Sun
      if (sky.moon && sky.moon.alt > 0) {
        const [mx, my0] = xy(sky.moon.az, sky.moon.alt)
        const my = Math.max(8, my0)
        const dx = sx - mx
        const dy = sy - my
        const len = Math.hypot(dx, dy) || 1
        const e = (sky.moon.elong * Math.PI) / 180
        const L = [Math.sin(e) * (dx / len), Math.sin(e) * (dy / len), -Math.cos(e)]
        const lit = hex('#FFF6E9')
        const dim = mix(pal.stops[1], hex('#3B2F5B'), 0.3)
        for (let j = -5; j <= 5; j++) {
          for (let i = -5; i <= 5; i++) {
            if (Math.hypot(i, j) > 5.2) continue
            const nx = i / 5
            const ny = j / 5
            const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny))
            px(mx + i, my + j, nx * L[0] + ny * L[1] + nz * L[2] > 0 ? lit : dim)
          }
        }
      }
      // ground goes over the sun and moon, so they rise from behind it
      rect(0, HORIZON, W, H - HORIZON, pal.ground)
      // clouds drift slowly
      for (const p of puffs) {
        const span = W + p.w * 2
        const x = ((((p.x + t * p.speed * 0.4) % span) + span) % span) - p.w
        const thick = p.kind === 'nimbo' || p.kind === 'cumulonimbus' || (dark && p.kind !== 'cirro')
        const body = thick ? mix(pal.cloud, hex('#5E4D8C'), 0.55) : pal.cloud
        const under = thick ? mix(pal.shade, hex('#4B3D75'), 0.55) : pal.shade
        const y = Math.floor(p.y)
        const w = Math.floor(p.w)
        switch (p.kind) {
          case 'cirro': // thin wisps high up
            rect(x + 2, y, w - 4, 1, body)
            rect(x, y + 1, w, 1, body)
            rect(x + 4, y + 2, Math.max(0, w - 10), 1, under)
            break
          case 'alto': // rows of small patches
            for (let k = 0; k < 3; k++) {
              rect(x + k * Math.floor(w / 3) + 1, y + (k % 2), Math.floor(w / 3) - 2, 2, body)
              rect(x + k * Math.floor(w / 3) + 2, y + (k % 2) + 2, Math.max(0, Math.floor(w / 3) - 4), 1, under)
            }
            break
          case 'cumulo': // flat-based puffs
            rect(x + 3, y, w - 6, 1, body)
            rect(x + 1, y + 1, w - 2, 1, body)
            rect(x, y + 2, w, 2, body)
            rect(x, y + 4, w, 1, under)
            break
          case 'strato': // a flat band
            rect(x, y, w, 3, body)
            rect(x, y + 3, w, 1, under)
            break
          case 'nimbo': { // a dark slab with rain under it
            rect(x, y, w, 5, body)
            rect(x, y + 5, w, 1, under)
            for (let k = 0; k < Math.floor(w / 5); k++) {
              const dx = x + 2 + k * 5
              const dy = y + 7 + ((Math.floor(t * 20) + k * 7) % 22)
              rect(dx, dy, 1, 3, hex('#DCEBFF'))
            }
            break
          }
          case 'cumulonimbus': { // a tall tower with an anvil
            const cx = x + Math.floor(w / 2)
            rect(cx - 9, y + 20, 18, 3, body)
            rect(cx - 6, y + 10, 12, 10, body)
            rect(cx - 4, y, 8, 10, body)
            rect(cx - 15, y - 4, 30, 3, body) // anvil
            rect(cx - 11, y - 1, 22, 1, under)
            break
          }
        }
      }
      // rain
      if (sky.rainChance >= 60) {
        const drops = Math.round(sky.rainChance / 4)
        const r = rng(21)
        for (let i = 0; i < drops; i++) {
          const x = Math.floor(r() * W)
          const y0 = (r() * HORIZON + t * 2) % HORIZON
          for (let k = 0; k < 3; k++) px(x, y0 + k, hex('#DCEBFF'))
        }
      }
      ctx.putImageData(img, 0, 0)
    }

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    draw(0)
    if (reduce) return
    // Drift at about 12 frames a second, and stop while the tab is hidden.
    let raf = 0
    let last = 0
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      if (document.hidden || now - last < 1000 / 12) return
      last = now
      draw(now / 1000)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [sky])

  return (
    <canvas
      ref={ref}
      width={W}
      height={H}
      role="img"
      aria-label={`Pixel sky: ${skyText(sky)}`}
      style={{ width: '100%', height: 'auto', imageRendering: 'pixelated', borderRadius: 24, display: 'block' }}
    />
  )
}
