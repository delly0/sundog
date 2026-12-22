import { internal } from './_generated/api'
import { v } from 'convex/values'
import { internalMutation, mutation, query } from './_generated/server'

const RAD = Math.PI / 180
// Rough sun height in degrees: plenty for "is it low?".
function sunAlt(lat: number, lon: number, ms: number) {
  const d = ms / 86_400_000 - 10957.5
  const g = (357.529 + 0.98560028 * d) * RAD
  const L = (280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD
  const e = 23.439 * RAD
  const dec = Math.asin(Math.sin(e) * Math.sin(L))
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L))
  const h = (280.46061837 + 360.98564736629 * d + lon) * RAD - ra
  return Math.asin(Math.sin(lat * RAD) * Math.sin(dec) + Math.cos(lat * RAD) * Math.cos(dec) * Math.cos(h)) / RAD
}

// Every 20 minutes: note what the day has had, and nudge once a day for each chance.
export const watch = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now()
    const day = new Date(now + 10 * 3_600_000).toISOString().slice(0, 10) // Queensland date
    const radar = (await ctx.db.query('radar').first())?.state
    const members = new Set((await ctx.db.query('pushSubscriptions').collect()).map((s) => s.member))
    for (const place of await ctx.db.query('places').collect()) {
      const s = await ctx.db.query('skyStates').withIndex('by_place_time', (q) => q.eq('placeId', place._id)).order('desc').first()
      if (!s || now - s.at > 3_600_000) continue
      const alt = sunAlt(place.lat, place.lon, now)
      const { high, mid, low } = s.cloud
      const wet = radar?.places[place.slug]?.wet === true
      const seen = {
        clear: alt < -12 && Math.max(high, mid, low) < 25,
        rain: wet,
        sundog: alt > 3 && alt < 40 && high >= 40 && high <= 90 && mid < 30 && low < 30,
        rainbow: alt > 3 && alt < 42 && wet && low < 70,
      }
      const row = await ctx.db.query('days').withIndex('by_day', (q) => q.eq('day', day).eq('slug', place.slug)).first()
      const next = { day, slug: place.slug, clear: seen.clear || !!row?.clear, rain: seen.rain || !!row?.rain, sundog: seen.sundog || !!row?.sundog, rainbow: seen.rainbow || !!row?.rainbow }
      if (row) await ctx.db.patch(row._id, next)
      else await ctx.db.insert('days', next)
      for (const kind of ['sundog', 'rainbow'] as const) {
        if (!seen[kind] || row?.[kind]) continue
        const body = kind === 'sundog' ? `Thin high cloud, low sun over ${place.name}. A chance of sundogs. Look up.` : `Rain and low sun at ${place.name}. A chance of a rainbow, opposite the sun.`
        for (const member of members) await ctx.scheduler.runAfter(0, internal.push.send, { member, title: 'Sundog', body })
      }
    }
  },
})

export const year = query({
  args: {},
  handler: async (ctx) => ctx.db.query('days').withIndex('by_day').order('desc').take(732),
})

export const saw = mutation({
  args: { day: v.string(), slug: v.string(), kind: v.union(v.literal('sundog'), v.literal('rainbow')) },
  handler: async (ctx, { day, slug, kind }) => {
    const row = await ctx.db.query('days').withIndex('by_day', (q) => q.eq('day', day).eq('slug', slug)).first()
    if (row) await ctx.db.patch(row._id, { saw: [...new Set([...(row.saw ?? []), kind])] })
  },
})

// Sunset ratings from this device's pair.
export const ratings = query({
  args: { me: v.string() },
  handler: async (ctx, { me }) => {
    const pair = (await ctx.db.query('pairs').collect()).find((p) => p.members.includes(me))
    if (!pair) return []
    const rows = await ctx.db.query('ratings').withIndex('by_pair_time', (q) => q.eq('pairId', pair._id)).order('desc').take(30)
    return rows.filter((r) => r.kind === 'sunset').map((r) => ({ at: r.at, value: r.value, mine: r.member === me }))
  },
})

// 2. A push five minutes before a chosen ISS pass. Returns false if this device has no push set up.
export const issNudge = mutation({
  args: { me: v.string(), at: v.number(), body: v.string() },
  handler: async (ctx, { me, at, body }) => {
    const subs = await ctx.db.query('pushSubscriptions').collect()
    if (!subs.some((s) => s.member === me)) return false
    const detail = `${me}:${body}`
    const had = await ctx.db.query('events').withIndex('by_time', (q) => q.eq('at', at)).collect()
    if (!had.some((e) => e.detail === detail)) {
      await ctx.db.insert('events', { kind: 'iss', at, detail })
      await ctx.scheduler.runAt(Math.max(Date.now(), at - 5 * 60_000), internal.push.send, { member: me, title: 'ISS pass soon', body })
    }
    return true
  },
})

// Cloud types the satellite has seen over a place since midnight, Queensland time.
export const cloudsToday = query({
  args: { slug: v.string() },
  handler: async (ctx, { slug }) => {
    const place = await ctx.db.query('places').withIndex('by_slug', (q) => q.eq('slug', slug)).unique()
    if (!place) return []
    const midnight = Math.floor((Date.now() + 10 * 3_600_000) / 86_400_000) * 86_400_000 - 10 * 3_600_000
    const rows = await ctx.db.query('satelliteStates').withIndex('by_place_time', (q) => q.eq('placeId', place._id).gte('at', midnight)).collect()
    return [...new Set(rows.flatMap((r) => r.types.filter((t) => t.share >= 5).map((t) => t.type)))]
  },
})
