import { internalAction } from './_generated/server'

// GitHub delays and drops scheduled runs, so Convex starts the satellite worker instead.
// Needs GITHUB_TOKEN (fine-grained, this repo only, Actions: read and write) on the live deployment.
export const start = internalAction({
  args: {},
  handler: async () => {
    const token = process.env.GITHUB_TOKEN
    if (!token) return // not set on test deployments
    const r = await fetch('https://api.github.com/repos/delly0/sundog/actions/workflows/satellite.yml/dispatches', {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'user-agent': 'sundog' },
      body: JSON.stringify({ ref: 'main' }),
    })
    if (!r.ok) throw new Error(`GitHub refused to start the worker: ${r.status}. Check GITHUB_TOKEN.`)
  },
})
