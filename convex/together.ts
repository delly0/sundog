import { v } from 'convex/values'
import { internal } from './_generated/api'
import { internalMutation, mutation, query, type QueryCtx } from './_generated/server'

// No accounts: each phone keeps a random secret id, and only the pair's two ids can read or write.
async function mine(ctx: QueryCtx, me: string) {
  const all = await ctx.db.query('pairs').collect()
  return all.find((p) => p.members.includes(me)) ?? null
}

export const create = mutation({
  args: { me: v.string() },
  handler: async (ctx, { me }) => {
    if (await mine(ctx, me)) return
    const code = Math.random().toString(36).slice(2, 8).toUpperCase()
    await ctx.db.insert('pairs', { code, members: [me], createdAt: Date.now() })
  },
})

export const join = mutation({
  args: { me: v.string(), code: v.string() },
  handler: async (ctx, { me, code }) => {
    const pair = await ctx.db.query('pairs').withIndex('by_code', (q) => q.eq('code', code.trim().toUpperCase())).first()
    if (!pair || pair.members.length !== 1 || pair.members[0] === me) return false
    const old = await mine(ctx, me)
    if (old) {
      if (old.members.length > 1) return false
      await ctx.db.delete(old._id) // drop my unused code
    }
    await ctx.db.patch(pair._id, { members: [...pair.members, me] })
    return true
  },
})

export const state = query({
  args: { me: v.string() },
  handler: async (ctx, { me }) => {
    const pair = await mine(ctx, me)
    if (!pair) return null
    const pings = await ctx.db.query('pings').withIndex('by_pair_time', (q) => q.eq('pairId', pair._id)).order('desc').take(5)
    const ratings = await ctx.db.query('ratings').withIndex('by_pair_time', (q) => q.eq('pairId', pair._id)).order('desc').take(6)
    const cards = await ctx.db.query('postcards').withIndex('by_pair_time', (q) => q.eq('pairId', pair._id)).order('desc').take(30)
    return {
      postcards: await Promise.all(cards.map(async (c) => ({ id: c._id, at: c.at, mine: c.from === me, place: c.note, url: await ctx.storage.getUrl(c.storageId) }))),
      code: pair.code,
      paired: pair.members.length === 2,
      pings: pings.map((p) => ({ id: p._id, at: p.at, mine: p.from === me })),
      ratings: ratings.map((r) => ({ id: r._id, at: r.at, value: r.value, mine: r.member === me })),
    }
  },
})

export const ping = mutation({
  args: { me: v.string(), place: v.string() },
  handler: async (ctx, { me, place }) => {
    const pair = await mine(ctx, me)
    if (pair?.members.length !== 2) return
    const last = await ctx.db.query('pings').withIndex('by_pair_time', (q) => q.eq('pairId', pair._id)).order('desc').first()
    if (last?.from === me && Date.now() - last.at < 60_000) return
    await ctx.db.insert('pings', { pairId: pair._id, from: me, at: Date.now() })
    const member = pair.members.find((m) => m !== me)!
    await ctx.scheduler.runAfter(0, internal.push.send, { member, title: 'Look up!', body: `Come see the sky with me. Sent from ${place}.` })
  },
})

export const rate = mutation({
  args: { me: v.string(), value: v.number() },
  handler: async (ctx, { me, value }) => {
    const pair = await mine(ctx, me)
    if (!pair || ![1, 2, 3, 4, 5].includes(value)) return
    // Tapping again the same evening changes your rating.
    const recent = await ctx.db.query('ratings').withIndex('by_pair_time', (q) => q.eq('pairId', pair._id).gt('at', Date.now() - 2 * 3600_000)).collect()
    const old = recent.find((r) => r.member === me)
    if (old) await ctx.db.patch(old._id, { value })
    else await ctx.db.insert('ratings', { pairId: pair._id, member: me, kind: 'sunset', value, at: Date.now() })
  },
})

export const uploadUrl = mutation({
  args: { me: v.string() },
  handler: async (ctx, { me }) => ((await mine(ctx, me))?.members.length === 2 ? ctx.storage.generateUploadUrl() : null),
})

export const postcard = mutation({
  args: { me: v.string(), storageId: v.id('_storage'), note: v.string() },
  handler: async (ctx, { me, storageId, note }) => {
    const pair = await mine(ctx, me)
    if (pair?.members.length === 2) await ctx.db.insert('postcards', { pairId: pair._id, from: me, storageId, note, at: Date.now() })
  },
})

// Postcards last a week, then the row and its picture are deleted.
export const expire = internalMutation({
  args: {},
  handler: async (ctx) => {
    const cutoff = Date.now() - 7 * 24 * 3600_000
    const old = (await ctx.db.query('postcards').collect()).filter((c) => c.at < cutoff)
    for (const c of old) {
      await ctx.storage.delete(c.storageId)
      await ctx.db.delete(c._id)
    }
  },
})
