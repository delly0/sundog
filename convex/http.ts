import { httpRouter } from 'convex/server'
import { httpAction } from './_generated/server'

const http = httpRouter()

// Satellite worker (plan v3, "The worker") posts per-place cloud summaries here. Build step 7; stub for now.
http.route({
  path: '/worker/sky',
  method: 'POST',
  handler: httpAction(async (_ctx, req) => {
    if (req.headers.get('authorization') !== `Bearer ${process.env.WORKER_TOKEN}`) return new Response('no', { status: 401 })
    return new Response('not implemented yet', { status: 501 })
  }),
})

export default http
