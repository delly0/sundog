import { httpRouter } from 'convex/server'
import { internal } from './_generated/api'
import { httpAction } from './_generated/server'

const http = httpRouter()

// The satellite worker (worker/himawari.py, run by GitHub Actions) posts per-place cloud summaries here.
http.route({
  path: '/worker/sky',
  method: 'POST',
  handler: httpAction(async (ctx, req) => {
    const token = process.env.WORKER_TOKEN
    if (!token || req.headers.get('authorization') !== `Bearer ${token}`) return new Response('no', { status: 401 })
    const body = await req.json()
    const at = Date.parse(body.slot)
    if (!Number.isFinite(at) || !Array.isArray(body.places)) return new Response('bad request', { status: 400 })
    await ctx.runMutation(internal.sky.recordSatellite, { source: String(body.source), at, places: body.places })
    return new Response('ok', { status: 200 })
  }),
})

// Optional read-only JSON for Shortcuts or Scriptable. Off until WIDGET_TOKEN is set.
http.route({
  path: '/widget',
  method: 'GET',
  handler: httpAction(async (ctx, req) => {
    const token = process.env.WIDGET_TOKEN
    if (!token || new URL(req.url).searchParams.get('token') !== token) return new Response('no', { status: 401 })
    return Response.json({ places: await ctx.runQuery(internal.widget.latest, {}), credit: 'Weather data by Open-Meteo.com' })
  }),
})

export default http
