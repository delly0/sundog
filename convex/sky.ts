import { v } from 'convex/values'
import { internal } from './_generated/api'
import { internalAction, internalMutation, internalQuery, query } from './_generated/server'

export const listPlaces = query({ args: {}, handler: (ctx) => ctx.db.query('places').collect() })

export const latest = query({
  args: { placeId: v.id('places') },
  handler: (ctx, { placeId }) =>
    ctx.db.query('skyStates').withIndex('by_place_time', (q) => q.eq('placeId', placeId)).order('desc').first(),
})

export const seedPlaces = internalMutation({
  args: {},
  handler: async (ctx) => {
    const seed = [
      { slug: 'gympie', name: 'Gympie', lat: -26.19, lon: 152.67, bortle: 3 },
      { slug: 'cashmere', name: 'Cashmere', lat: -27.29, lon: 152.9, bortle: 5 },
    ]
    // Cashmere replaces the old Brisbane row, so the cron stops polling the city.
    const old = await ctx.db.query('places').withIndex('by_slug', (q) => q.eq('slug', 'brisbane')).unique()
    if (old) await ctx.db.patch(old._id, seed[1])
    for (const p of seed) {
      const hit = await ctx.db.query('places').withIndex('by_slug', (q) => q.eq('slug', p.slug)).unique()
      if (!hit) await ctx.db.insert('places', p)
    }
  },
})

export const record = internalMutation({
  args: {
    placeId: v.id('places'),
    cloud: v.object({ low: v.number(), mid: v.number(), high: v.number() }),
    temp: v.number(),
    rainChance: v.number(),
    uv: v.number(),
    windKmh: v.number(),
    sunset: v.optional(v.string()),
  },
  handler: (ctx, a) => ctx.db.insert('skyStates', { ...a, at: Date.now(), source: 'forecast' }),
})

// Cron: every 15 minutes (plan v3). Two places is a few hundred Open-Meteo calls a day.
export const pullForecast = internalAction({
  args: {},
  handler: async (ctx) => {
    const places = await ctx.runQuery(internal.sky.allPlaces)
    for (const p of places) {
      const q = new URLSearchParams({
        latitude: String(p.lat),
        longitude: String(p.lon),
        timezone: 'Australia/Brisbane',
        current: 'temperature_2m,wind_speed_10m,cloud_cover_low,cloud_cover_mid,cloud_cover_high,uv_index',
        hourly: 'precipitation_probability',
        daily: 'sunset',
        forecast_days: '1',
      })
      const r = await fetch(`https://api.open-meteo.com/v1/forecast?${q}`)
      if (!r.ok) continue
      const j = await r.json()
      const hour = Number(String(j.current.time).slice(11, 13))
      await ctx.runMutation(internal.sky.record, {
        placeId: p._id,
        cloud: { low: j.current.cloud_cover_low, mid: j.current.cloud_cover_mid, high: j.current.cloud_cover_high },
        temp: j.current.temperature_2m,
        rainChance: j.hourly.precipitation_probability[hour] ?? 0,
        uv: j.current.uv_index,
        windKmh: j.current.wind_speed_10m,
        sunset: String(j.daily.sunset[0]).slice(11, 16),
      })
    }
  },
})

export const allPlaces = internalQuery({ args: {}, handler: (ctx) => ctx.db.query('places').collect() })

export const latestBySlug = query({
  args: { slug: v.string() },
  handler: async (ctx, { slug }) => {
    const place = await ctx.db.query('places').withIndex('by_slug', (q) => q.eq('slug', slug)).unique()
    if (!place) return null
    return ctx.db.query('skyStates').withIndex('by_place_time', (q) => q.eq('placeId', place._id)).order('desc').first()
  },
})

export const recordSatellite = internalMutation({
  args: {
    source: v.string(),
    at: v.number(),
    places: v.array(
      v.object({
        slug: v.string(),
        cloudShare: v.number(),
        types: v.array(v.object({ type: v.string(), share: v.number() })),
        layers: v.object({ high: v.number(), mid: v.number(), low: v.number() }),
        pixels: v.number(),
        soon: v.optional(v.object({ now: v.number(), later: v.number(), from: v.string() })),
        locateErrorKm: v.optional(v.number()),
      }),
    ),
  },
  handler: async (ctx, { source, at, places }) => {
    for (const p of places) {
      const place = await ctx.db.query('places').withIndex('by_slug', (q) => q.eq('slug', p.slug)).unique()
      if (!place) continue
      const same = await ctx.db.query('satelliteStates').withIndex('by_place_time', (q) => q.eq('placeId', place._id).eq('at', at)).first()
      if (same) continue // the worker can run twice for one slot
      await ctx.db.insert('satelliteStates', { placeId: place._id, at, source, cloudShare: p.cloudShare, types: p.types, layers: p.layers, pixels: p.pixels, soon: p.soon })
    }
  },
})

export const latestSatelliteBySlug = query({
  args: { slug: v.string() },
  handler: async (ctx, { slug }) => {
    const place = await ctx.db.query('places').withIndex('by_slug', (q) => q.eq('slug', slug)).unique()
    if (!place) return null
    return ctx.db.query('satelliteStates').withIndex('by_place_time', (q) => q.eq('placeId', place._id)).order('desc').first()
  },
})
