import { defineSchema, defineTable } from 'convex/server'
import { v } from 'convex/values'

// Tables from plan v3, "Architecture". Only saved places are stored; phone location never reaches the server.
export default defineSchema({
  days: defineTable({ day: v.string(), slug: v.string(), clear: v.boolean(), rain: v.boolean(), sundog: v.boolean(), rainbow: v.boolean(), saw: v.optional(v.array(v.string())) }).index('by_day', ['day', 'slug']),
  radar: defineTable({ state: v.any() }), // one row: past-hour tiles, estimates and the backtest
  places: defineTable({
    slug: v.string(), // 'gympie' | 'cashmere'
    name: v.string(),
    lat: v.number(),
    lon: v.number(),
    bortle: v.number(), // darkness of the spot, set by hand once
  }).index('by_slug', ['slug']),

  // Latest and history. Platform-neutral JSON so a native shell with widgets stays possible later.
  skyStates: defineTable({
    placeId: v.id('places'),
    at: v.number(), // ms since epoch
    source: v.union(v.literal('forecast'), v.literal('satellite')),
    cloud: v.object({ low: v.number(), mid: v.number(), high: v.number() }),
    cloudTypes: v.optional(v.array(v.object({ type: v.string(), share: v.number() }))), // worker, daytime only
    temp: v.number(),
    rainChance: v.number(),
    uv: v.number(),
    windKmh: v.number(),
    sunset: v.optional(v.string()),
  }).index('by_place_time', ['placeId', 'at']),

  // What the satellite sees over a place (worker, every 10 minutes). Types are seen from above.
  satelliteStates: defineTable({
    placeId: v.id('places'),
    at: v.number(), // satellite slot time, ms since epoch
    source: v.string(),
    cloudShare: v.number(),
    types: v.array(v.object({ type: v.string(), share: v.number() })),
    layers: v.object({ high: v.number(), mid: v.number(), low: v.number() }),
    pixels: v.number(),
    soon: v.optional(v.object({ now: v.number(), later: v.number(), from: v.string() })),
  }).index('by_place_time', ['placeId', 'at']),

  radarFrames: defineTable({
    at: v.number(),
    path: v.string(),
    storageId: v.optional(v.id('_storage')),
  }).index('by_time', ['at']),

  // Two accounts joined by a code.
  pairs: defineTable({
    code: v.string(),
    members: v.array(v.string()),
    createdAt: v.number(),
  }).index('by_code', ['code']),

  ratings: defineTable({
    pairId: v.id('pairs'),
    member: v.string(),
    kind: v.union(v.literal('sunset'), v.literal('lookup'), v.literal('stars')),
    value: v.number(),
    at: v.number(),
  }).index('by_pair_time', ['pairId', 'at']),

  pings: defineTable({ pairId: v.id('pairs'), from: v.string(), at: v.number() }).index('by_pair_time', ['pairId', 'at']),

  postcards: defineTable({
    pairId: v.id('pairs'),
    from: v.string(),
    storageId: v.id('_storage'),
    note: v.optional(v.string()),
    at: v.number(),
  }).index('by_pair_time', ['pairId', 'at']),

  pushSubscriptions: defineTable({
    member: v.string(),
    endpoint: v.string(),
    keys: v.object({ p256dh: v.string(), auth: v.string() }),
    alerts: v.array(v.string()), // per-place alerts, e.g. 'gympie:lookup'
    quietFrom: v.optional(v.string()),
    quietTo: v.optional(v.string()),
  }).index('by_endpoint', ['endpoint']),

  events: defineTable({
    kind: v.string(), // 'lookup' | 'rain-soon' | 'clear-tonight' ...
    placeId: v.optional(v.id('places')),
    at: v.number(),
    detail: v.optional(v.string()),
  }).index('by_time', ['at']),
})
