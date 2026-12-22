'use node'
import webpush from 'web-push'
import { v } from 'convex/values'
import { internal } from './_generated/api'
import { internalAction } from './_generated/server'

export const send = internalAction({
  args: { member: v.string(), title: v.string(), body: v.string() },
  handler: async (ctx, { member, title, body }) => {
    const { VAPID_PUBLIC_KEY: pub, VAPID_PRIVATE_KEY: key, VAPID_SUBJECT: subject } = process.env
    if (!pub || !key || !subject) return console.warn('Push is off: VAPID keys are not set')
    webpush.setVapidDetails(subject, pub, key)
    const hour = Number(new Date().toLocaleString('en-AU', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Australia/Brisbane' }))
    for (const s of await ctx.runQuery(internal.pushData.forMember, { member })) {
      if (s.quietFrom && (hour >= 22 || hour < 7)) continue
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, JSON.stringify({ title, body }))
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode
        if (code === 404 || code === 410) await ctx.runMutation(internal.pushData.remove, { id: s._id })
        else console.error('Push failed', code)
      }
    }
  },
})
