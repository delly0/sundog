import { cronJobs } from 'convex/server'
import { internal } from './_generated/api'

const crons = cronJobs()

crons.interval('forecast pull', { minutes: 15 }, internal.sky.pullForecast)
crons.interval('radar pull', { minutes: 5 }, internal.radar.refresh)
// Later build steps: space weather every 30, satellite orbit data a few times a day, daily "tonight" precompute.

crons.interval('expire postcards', { hours: 1 }, internal.together.expire)

crons.interval('sky watch', { minutes: 20 }, internal.log.watch)

crons.interval('satellite worker', { minutes: 10 }, internal.worker.start)

export default crons
