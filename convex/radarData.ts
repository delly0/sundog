import { v } from 'convex/values'
import { internalMutation, internalQuery, query } from './_generated/server'

export const state = internalQuery({ args: {}, handler: async (ctx) => (await ctx.db.query('radar').first())?.state ?? null })

export const save = internalMutation({
  args: { state: v.any() },
  handler: async (ctx, { state }) => {
    const row = await ctx.db.query('radar').first()
    // Delete tiles that have dropped out of the past hour.
    const keep = new Set(state.frames.flatMap((f: { tiles: object }) => Object.values(f.tiles)))
    for (const f of row?.state.frames ?? []) for (const id of Object.values(f.tiles)) if (!keep.has(id)) await ctx.storage.delete(id as never)
    if (row) await ctx.db.patch(row._id, { state })
    else await ctx.db.insert('radar', { state })
  },
})

export const latest = query({
  args: {},
  handler: async (ctx) => {
    const s = (await ctx.db.query('radar').first())?.state
    if (!s) return null
    const frames = await Promise.all(
      s.frames.map(async (f: { time: number; tiles: Record<string, never> }) => ({
        time: f.time,
        tiles: Object.fromEntries(await Promise.all(Object.entries(f.tiles).map(async ([k, id]) => [k, await ctx.storage.getUrl(id)]))),
      })),
    )
    return { frames, places: s.places, score: s.score }
  },
})
