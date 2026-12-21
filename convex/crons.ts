import { cronJobs } from 'convex/server'
import { internal } from './_generated/api'

const crons = cronJobs()

crons.interval('forecast pull', { minutes: 15 }, internal.sky.pullForecast)
// Later build steps: radar index every 10 min, space weather every 30, satellite orbit data a few times a day, daily "tonight" precompute.

export default crons
