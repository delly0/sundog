import { internalQuery } from './_generated/server'

// The latest forecast for each place, for the Shortcuts app or a widget app.
export const latest = internalQuery({
  args: {},
  handler: async (ctx) =>
    Promise.all(
      (await ctx.db.query('places').collect()).map(async (p) => {
        const s = await ctx.db.query('skyStates').withIndex('by_place_time', (q) => q.eq('placeId', p._id)).order('desc').first()
        return { place: p.name, updated: s ? new Date(s.at).toISOString() : null, temp: s?.temp ?? null, cloud: s?.cloud ?? null }
      }),
    ),
})
