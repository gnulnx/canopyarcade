import test from 'node:test'
import assert from 'node:assert/strict'
import { blankHole, coastalNine, distance, bearing, stormbreak, tideline, lie } from '../src/golf/course.js'
import { clubs, range, playingDistance, newRound, sampleShot, takeShot } from '../src/golf/round.js'
import { createTerrain } from '../src/golf/terrain.js'
import { traceRoll, puttYards } from '../src/golf/roll.js'

const h = blankHole(1)
const flat = { height: () => 0 }
const forward = { x: 0, z: -1 }
const center = { x: 0, z: -100 }
function roll(hole, point, peak, height = flat.height) {
  return traceRoll(hole, { height }, hole.tee, point, forward, 100, { travel: 1, peak })
}
test('equal carries bury a steep shot, release a shallow one and slow on entering sand', () => {
  const sand = { ...h, bunkers: [{ ...center, rx: 10, rz: 10 }] }
  const steep = distance(center, roll(sand, center, 42).to)
  const shallow = distance(center, roll(sand, center, 18).to)
  const fair = distance(center, roll(h, center, 18).to)
  const entry = { x: 0, z: -87 }
  const through = distance(entry, roll(sand, entry, 18).to)
  assert.ok(steep < 0.15)
  assert.ok(shallow > 1 && shallow < fair * 0.4)
  assert.ok(through > 3 && through < 5)
  assert.ok(fair > 8)
})
test('rough grabs a landing ball and penalizes woods more than wedges', () => {
  const rough = { x: -32, z: -100 }
  assert.equal(lie(h, rough), 'Rough')
  assert.ok(distance(rough, roll(h, rough, 18).to) < distance(center, roll(h, center, 18).to) * 0.35)
  assert.ok(range(h, rough, clubs[0]) < 0.8 * range(h, center, clubs[0]))
  assert.ok(range(h, rough, clubs[4]) > 0.8 * range(h, center, clubs[4]))
})
test('a ball can slow on a rise, reverse and settle below the crest', () => {
  const result = roll(h, center, 18, (_x, z) => Math.max(0, -z - 94) * 0.4)
  assert.ok(Math.min(...result.path.map((p) => p.z)) < -102)
  assert.ok(result.to.z > -94)
})
test('a sidehill green breaks a straight putt and replays the same curve over LAN', () => {
  const hole = stormbreak.holes[0],
    r = newRound(stormbreak)
  r.wind = { heading: Math.PI / 2, mph: 10 }
  takeShot(stormbreak, r, { club: 2, aim: (-6 * Math.PI) / 180, power: 0.86 })
  const from = r.players[0].ball
  const shot = takeShot(stormbreak, r, { club: 5, aim: bearing(from, hole.pin), power: 0.27 })
  assert.equal(r.stage, 'play')
  const wire = JSON.parse(JSON.stringify(shot))
  const mid = sampleShot(wire, 0.5)
  const { x, z } = shot.to
  const offset =
    Math.abs((x - from.x) * (mid.z - from.z) - (z - from.z) * (mid.x - from.x)) / distance(from, shot.to)
  assert.ok(offset > 0.1)
  assert.deepEqual(mid, sampleShot(shot, 0.5))
  assert.deepEqual(sampleShot(wire, 1), r.players[0].ball)
})
test('pace matters even on a perfectly straight putt', () => {
  const from = { x: 0, z: -290 }
  const hit = (yards) => traceRoll(h, flat, from, from, forward, yards, null)
  assert.ok(hit(10.4).sunk)
  assert.ok(!hit(9).sunk)
  assert.ok(!hit(14).sunk)
})
test('Hayfield gives a running drive a long downslope ride', () => {
  const c = { holes: [tideline.holes[5]] },
    r = newRound(c)
  r.wind = { heading: Math.PI / 2, mph: 8 }
  const s = takeShot(c, r, {
    club: 0,
    aim: bearing(c.holes[0].tee, c.holes[0].pin) - (7 * Math.PI) / 180,
    power: 1,
  })
  assert.ok(distance(s.air.end, s.to) > 45)
  assert.ok(distance(s.air.end, s.to) < 95)
})

test('a steep rough bank checks downhill rolls while the fairway stays fast', () => {
  const slope = { height: (_, z) => 0.5 * z }
  const run = (x, terrain) => {
    const p = { x, z: -100 }
    return distance(p, traceRoll(h, terrain, p, p, forward, 6, null).to)
  }
  const rough = run(-32, slope)
  assert.ok(rough > run(-32, flat) && rough < 5)
  assert.ok(run(0, slope) > 20)
})

test('Harbour Mouth holds five-yard putts at suggested pace and accepts an uphill wedge', () => {
  const hole = coastalNine.holes[4]
  const course = { holes: [hole] }
  const { height } = createTerrain(hole)
  const at = (p) => height(p.x, p.z)
  for (let i = 0; i < 32; i++) {
    const a = i * Math.PI / 16
    const from = { x: hole.pin.x + 5 * Math.cos(a), z: hole.pin.z + 5 * Math.sin(a) }
    const round = newRound(course)
    round.players[0].ball = from
    const power = puttYards(5, at(hole.pin) - at(from)) / clubs[5].yards
    const shot = takeShot(course, round, { club: 5, power, aim: bearing(from, hole.pin) })
    assert.equal(lie(hole, shot.to), 'Green')
    assert.ok(distance(from, shot.to) < 9, 'runaway putt at angle ' + a)
  }
  const from = { x: hole.pin.x, z: hole.pin.z + 35 }
  const rise = at(hole.pin) - at(from)
  assert.ok(rise > 5)
  const power = playingDistance(35, rise, clubs[4]) / range(hole, from, clubs[4])
  for (const factor of [0.95, 1, 1.05]) {
    const round = newRound(course)
    round.wind = { heading: 0, mph: 0 }
    round.players[0].ball = from
    const shot = takeShot(course, round, { club: 4, power: power * factor, aim: 0 })
    assert.equal(lie(hole, shot.to), 'Green')
  }
})
