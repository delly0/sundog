import { useEffect, useRef } from 'react'

export type Moon = { alt: number; az: number; elong: number }
export type SkyInput = { sunAlt: number; sunAz: number; high: number; mid: number; low: number; rainChance: number; sundog: boolean; moon?: Moon }

const W = 192
const H = 108
const HORIZON = 82 // ground starts here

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

type Puff = { x: number; y: number; w: number; speed: number; layer: 'high' | 'mid' | 'low' }
function makePuffs(s: SkyInput): Puff[] {
  const r = rng(7)
  const out: Puff[] = []
  const add = (n: number, layer: Puff['layer'], y0: number, y1: number, w0: number, w1: number, speed: number) => {
    for (let i = 0; i < n; i++) out.push({ x: r() * W, y: y0 + r() * (y1 - y0), w: w0 + r() * (w1 - w0), speed, layer })
  }
  add(Math.round(s.high / 8), 'high', 6, 30, 16, 34, 0.35) // wispy streaks
  add(Math.round(s.mid / 10), 'mid', 20, 48, 12, 24, 0.6) // patches
  add(Math.round(s.low / 9), 'low', 50, 74, 10, 22, 0.9) // puffs
  return out
}

export function skyText(s: SkyInput): string {
  const light = s.sunAlt < -6 ? 'night' : s.sunAlt < 12 ? 'low sun' : 'sun high'
  const cloud = s.high >= 40 && s.mid < 30 ? 'Thin high cloud' : s.low + s.mid > 60 ? 'Mostly cloudy' : s.low + s.mid + s.high < 25 ? 'Clear sky' : 'Some cloud'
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

    // Sun position: facing north, 200 degrees across the view, east on the right.
    const xy = (az: number, alt: number): [number, number] => [W / 2 + ((((az + 540) % 360) - 180) / 200) * W, HORIZON * (1 - Math.max(-0.05, alt) / 75)]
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
      rect(0, HORIZON, W, H - HORIZON, pal.ground)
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
          const off = (22 / 200) * W // a halo sits about 22 degrees away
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
      // clouds drift slowly; cloudier layers are drawn later so they sit in front
      for (const p of puffs) {
        const x = (((p.x + t * p.speed * 0.4) % (W + p.w * 2)) + (W + p.w * 2)) % (W + p.w * 2) - p.w
        const body = dark && p.layer !== 'high' ? mix(pal.cloud, hex('#5E4D8C'), 0.55) : pal.cloud
        const under = dark && p.layer !== 'high' ? mix(pal.shade, hex('#4B3D75'), 0.55) : pal.shade
        const h = p.layer === 'high' ? 2 : p.layer === 'mid' ? 3 : 4
        for (let j = 0; j < h; j++) {
          rect(x + (j === 0 ? 2 : 0), p.y + j, p.w - (j === 0 ? 4 : 0), 1, body)
        }
        rect(x + 2, p.y + h, Math.max(0, p.w - 4), 1, under)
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
