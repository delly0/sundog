import { v } from 'convex/values'
import { mutation, query, type QueryCtx } from './_generated/server'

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
    return {
      code: pair.code,
      paired: pair.members.length === 2,
      pings: pings.map((p) => ({ id: p._id, at: p.at, mine: p.from === me })),
      ratings: ratings.map((r) => ({ id: r._id, at: r.at, value: r.value, mine: r.member === me })),
    }
  },
})

export const ping = mutation({
  args: { me: v.string() },
  handler: async (ctx, { me }) => {
    const pair = await mine(ctx, me)
    if (pair?.members.length === 2) await ctx.db.insert('pings', { pairId: pair._id, from: me, at: Date.now() })
  },
})

export const rate = mutation({
  args: { me: v.string(), value: v.number() },
  handler: async (ctx, { me, value }) => {
    const pair = await mine(ctx, me)
    if (pair && [1, 2, 3, 4, 5].includes(value)) await ctx.db.insert('ratings', { pairId: pair._id, member: me, kind: 'sunset', value, at: Date.now() })
  },
})
