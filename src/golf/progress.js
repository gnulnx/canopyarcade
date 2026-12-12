import { validCourse } from './course.js'
const key = 'astralinks.solo.v1'

// One local solo slot, separate from online seats, daily and ranked attempts.
export function savedSolo() {
  try {
    const saved = JSON.parse(localStorage.getItem(key))
    if (!saved || !validCourse(saved.course) || !Array.isArray(saved.round?.winds)) return
    const { round, course } = saved
    const p = round.players[0]
    if (
      round.players.length !== 1 ||
      !course.holes[round.hole] ||
      !['card', 'play'].includes(round.stage) ||
      !Array.isArray(p.scores) ||
      ![p.ball.x, p.ball.z, round.wind.heading, round.wind.mph].every(Number.isFinite)
    )
      return
    return saved
  } catch {}
}
export function saveSolo(course, round) {
  try {
    if (round.stage === 'finished') localStorage.removeItem(key)
    else localStorage.setItem(key, JSON.stringify({ course, round }))
    return true
  } catch {
    return false
  }
}
