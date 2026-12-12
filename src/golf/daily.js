import { tideline } from './course.js'

const day = 86400000
const epoch = Date.UTC(2026, 11, 12)

// The same UTC date selects the same hole and breeze on every device.
export function dailyHole(now = Date.now()) {
  const n = Math.floor((now - epoch) / day)
  const index = ((n % 9) + 9) % 9
  const date = new Date(now).toISOString().slice(0, 10)
  const seed = Math.imul(n + 31, 2654435761) >>> 0
  const wind = { mph: 5 + ((seed >>> 16) % 14), heading: ((seed % 360) * Math.PI) / 180 }
  const hole = tideline.holes[index]
  return { date, index, wind, hole, course: { name: 'Daily Hole', holes: [hole] } }
}
