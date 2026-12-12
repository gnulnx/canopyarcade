import { newRound, nextHole, takeShot } from './round.js'

export function replay(course, winds, shots) {
  if (!Array.isArray(shots) || shots.length > 12 * course.holes.length) return
  const round = newRound(course)
  for (const shot of shots) {
    round.wind = winds[round.hole]
    if (!shot || !Number.isFinite(shot.timing) || !takeShot(course, round, shot)) return
    if (round.stage === 'card') nextHole(course, round)
  }
  if (round.stage === 'finished') return round.players[0].scores.reduce((a, b) => a + b, 0)
}

export function handleError(name) {
  if (typeof name !== 'string' || !/^[A-Za-z0-9_]{3,16}$/.test(name))
    return 'Use 3–16 letters, numbers or underscores.'
  if (
    /^(admin|moderator|system|astralinks|support)$|fuck|shit|nigg|cunt|fagg/i.test(
      name.replaceAll('_', ''),
    )
  )
    return 'Choose a different public name.'
}
