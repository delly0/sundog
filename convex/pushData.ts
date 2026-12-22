import { v } from 'convex/values'
import { internalMutation, internalQuery, mutation, query } from './_generated/server'

export const publicKey = query({ args: {}, handler: async () => process.env.VAPID_PUBLIC_KEY ?? null })

export const subscribe = mutation({
  args: { member: v.string(), endpoint: v.string(), keys: v.object({ p256dh: v.string(), auth: v.string() }), quiet: v.boolean() },
  handler: async (ctx, { quiet, ...sub }) => {
    const old = await ctx.db.query('pushSubscriptions').withIndex('by_endpoint', (q) => q.eq('endpoint', sub.endpoint)).first()
    const row = { ...sub, alerts: ['lookup'], quietFrom: quiet ? '22:00' : undefined, quietTo: quiet ? '07:00' : undefined }
    if (old) await ctx.db.patch(old._id, row)
    else await ctx.db.insert('pushSubscriptions', row)
  },
})

export const forMember = internalQuery({
  args: { member: v.string() },
  handler: async (ctx, { member }) => (await ctx.db.query('pushSubscriptions').collect()).filter((s) => s.member === member),
})

export const remove = internalMutation({ args: { id: v.id('pushSubscriptions') }, handler: async (ctx, { id }) => ctx.db.delete(id) })
