// Star clarity, plan v3 starting model: cloud transparency, less a little for moon glare. Rough guide, to be tuned from ratings.
export function starClarity(high: number, mid: number, low: number, moonLit: number, moonAlt: number) {
  const transparency = (1 - 0.8 * (high / 100)) * (1 - 0.9 * (mid / 100)) * (1 - low / 100)
  const glare = moonAlt > 0 ? moonLit * Math.sin((moonAlt * Math.PI) / 180) : 0
  return Math.max(0, Math.min(10, Math.round(10 * transparency * (1 - 0.4 * glare))))
}
