import assert from 'node:assert/strict'
import test from 'node:test'
import { EventEmitter } from 'node:events'
import { RaceRoom } from '../src/neon/room.js'
import { NeonRoom } from '../server/neon-room.js'
import { TRACKS, GENERATED, generateTrack } from '../src/neon/tracks.js'
import { drive, STEP, newBike, changeLane, landing, rivals, aiInput } from '../src/neon/physics.js'

test('fixed step lanes, heat cutoff, cooldown chevrons and wheelie through slicks', () => {
  const b = newBike(0, 'cyan')
  const flat = { length: 5000, segments: [] }
  changeLane(b, 1)
  for (let i = 0; i < 9; i++) drive(b, { gas: true }, flat, i * STEP)
  assert.ok(Math.abs(b.lane - 1) < 1e-9)
  for (let i = 0; i < 450 && !b.lock; i++) drive(b, { turbo: true }, flat, i * STEP)
  assert.ok(b.lock > 2.45 && !b.turbo)
  for (let i = 0; i < 149; i++) drive(b, { turbo: true }, flat, i * STEP)
  assert.equal(b.speed, 0)
  assert.ok(b.heat < 1)
  const cool = TRACKS[0].segments.find((s) => s.type === 'cool')
  Object.assign(b, { x: cool.x - 0.01, heat: 75, speed: 20, lane: 1, target: 1, lock: 0 })
  drive(b, {}, TRACKS[0], 1)
  assert.ok(b.heat < 31 && b.heat > 29)
  drive(b, {}, TRACKS[0], 2)
  assert.ok(b.heat > 29)
  for (const back of [true, false]) {
    Object.assign(b, { x: 74.9, speed: 20, zone: '' })
    drive(b, { back }, TRACKS[0], 3)
    assert.equal(b.speed > 15, back)
  }
})

test('landing thresholds wrap angles relative to the terrain, and a wipeout recovers in lane', () => {
  for (const [angle, event] of [
    [22, 'clean'],
    [-22, 'clean'],
    [23, 'hard'],
    [-45, 'hard'],
    [46, 'wipeout'],
    [360, 'clean'],
  ]) {
    const b = newBike(2, 'lime')
    b.pitch = 0.23 + (angle * Math.PI) / 180
    b.speed = 20
    landing(b, 0.23)
    assert.equal(b.event, event)
    if (event === 'wipeout') {
      for (let i = 0; i < 91; i++) drive(b, {}, TRACKS[0], i * STEP)
      assert.equal(b.crashed, 0)
      assert.equal(b.lane, 2)
      assert.equal(b.pitch, 0)
    }
  }
})
test('rear wheel clips affect the leading bike on contact', () => {
  const bikes = [newBike(0, 'cyan'), newBike(1, 'orange')]
  Object.assign(bikes[0], { x: 20, lane: 0.75 })
  bikes[1].x = 21.2
  rivals(bikes, [
    { x: 19.8, lane: 0.6 },
    { x: 21, lane: 1 },
  ])
  assert.equal(bikes[1].crashed, 1.5)
  assert.equal(bikes[0].crashed, 0)
})
test('AI can launch, land and finish two laps on every circuit', () => {
  for (const track of TRACKS) {
    const b = newBike(2, 'lime'),
      events = new Set()
    for (let i = 1; i < 15000 && b.finish === null; i++) {
      drive(b, aiInput(b, track, i * STEP), track, i * STEP)
      events.add(b.event)
    }
    assert.ok(events.has('launch') && events.has('clean'))
    assert.equal(b.laps.length, 2)
    assert.equal(b.lap, 2)
    assert.ok(b.laps.every((t) => t > 10))
    assert.ok(Math.abs(b.laps[0] + b.laps[1] - b.finish) < 1e-9)
  }
})
test('solo can finish and replay without a socket or a shared grid', () => {
  const room = new RaceRoom()
  let state
  const rider = room.enter((message) => { state = message })
  assert.equal(state.riders.filter((r) => r.bot).length, 3)
  rider.command({ type: 'track', track: 1 })
  rider.command({ type: 'ready', ready: true })
  rider.command({ type: 'start' })
  assert.equal(state.phase, 'countdown')
  for (let i = 0; i < 6000 && state.phase !== 'results'; i++) {
    rider.command({ type: 'keys', gas: true })
    room.tick(0.05)
  }
  assert.equal(state.phase, 'results')
  assert.ok(state.bikes[0].finish > 0)
  rider.command({ type: 'again' })
  assert.equal(state.phase, 'lobby')
  assert.equal(state.track, 1)
  assert.equal(state.riders[0].ready, false)
})

class Peer extends EventEmitter {
  readyState = 1
  bufferedAmount = 0
  send(raw) {
    this.previous = this.last
    this.last = JSON.parse(raw)
  }
  message(m) {
    this.emit('message', Buffer.from(JSON.stringify(m)))
  }
}
test('host selection, readiness, disconnect backfill, results, host transfer and replay', () => {
  const room = new NeonRoom(),
    host = new Peer(),
    guest = new Peer()
  room.join(host)
  room.join(guest)
  guest.message({ type: 'track', track: 2 })
  assert.equal(room.track, 0)
  host.message({ type: 'track', track: 1 })
  guest.message({ type: 'ready', ready: true })
  host.message({ type: 'start' })
  assert.equal(room.phase, 'lobby')
  host.message({ type: 'ready', ready: true })
  host.message({ type: 'start' })
  assert.equal(room.phase, 'countdown')
  assert.equal(new Set(room.bikes.map((b) => b.color)).size, 4)
  host.emit('close')
  assert.equal(room.host, 1)
  for (let i = 0; i < 6000 && room.phase !== 'results'; i++) room.tick(0.05)
  assert.equal(room.phase, 'results')
  assert.ok(room.bikes[0].finish > 0)
  assert.equal(room.bikes[1].finish, null)
  assert.ok(guest.last.riders[0].bot)
  guest.message({ type: 'again' })
  assert.equal(room.phase, 'lobby')
  assert.ok(!room.seats[1].ready)
  guest.emit('close')
  assert.equal(room.host, -1)
})

// Run a real approach using the same combined throttle / nose-down control as
// the keyboard. Release it when the requested pitch is reached.
function firstLanding(track, feature, pitch, turbo = false, offset = 0.79, lap = 0) {
  const start = feature.x + lap * track.length
  const b = Object.assign(newBike(feature.lanes[0], 'cyan'), {
    x: start - offset,
    speed: 24 * (turbo ? 1.4 : 1),
  })
  for (let i = 0; i < 300; i++) {
    const airborne = !b.grounded
    const gas = !airborne || b.pitch > pitch + 0.018
    drive(b, { gas, nose: gas, back: airborne && b.pitch < pitch - 0.018, turbo }, track, i * STEP)
    if (airborne && b.grounded)
      return { at: b.x - start, grade: b.event, angle: (b.pitch * 180) / Math.PI }
  }
  assert.fail('The approach never produced a landing')
}

test('the opening tabletop releases at the crest for every tick alignment on both laps', () => {
  const track = TRACKS[0],
    tabletop = track.segments[0]
  for (const lap of [0, 1])
    for (let i = 0; i < 48; i++) {
      const hit = firstLanding(track, tabletop, -0.19, false, 0.4 + i / 120, lap)
      assert.ok(hit.at > 23 && hit.at < 32)
      assert.equal(hit.grade, 'clean')
    }
})

test('nose-down, level and nose-high approaches earn different grades on the same landing face', () => {
  const track = TRACKS[0],
    jump = track.segments.find((s) => s.x === 119)
  for (const [pitch, grade] of [
    [-0.48, 'clean'],
    [0, 'hard'],
    [0.44, 'wipeout'],
  ]) {
    const hit = firstLanding(track, jump, pitch)
    assert.ok(hit.at > 29 && hit.at < 37)
    assert.ok(hit.angle < -26 && hit.angle > -27)
    assert.equal(hit.grade, grade)
  }
})

test('the short and turbo lines catch two different downhill faces of the same obstacle', () => {
  const track = TRACKS[1],
    jump = track.segments.find((s) => s.x === 425)
  const short = firstLanding(track, jump, -0.3)
  const long = firstLanding(track, jump, -0.32, true)
  assert.ok(short.at > 25 && short.at < 36 && short.angle < -15)
  assert.ok(long.at > 46 && long.at < 58 && long.angle < -18)
  assert.equal(short.grade, 'clean')
  assert.equal(long.grade, 'clean')
})

test('a seed reproduces a series that advances every rider automatically', () => {
  const room = new NeonRoom(),
    host = new Peer(),
    guest = new Peer()
  room.join(host)
  room.join(guest)
  host.message({ type: 'track', track: GENERATED })
  host.message({ type: 'seed', seed: 'midnight' })
  guest.message({ type: 'seed', seed: 'guest' })
  guest.message({ type: 'ready', ready: true })
  host.message({ type: 'ready', ready: true })
  host.message({ type: 'start' })
  for (let round = 1; round <= 3; round++) {
    assert.deepEqual(room.course, generateTrack('midnight', round))
    assert.equal(guest.last.seed, 'midnight')
    assert.equal(guest.last.round, round)
    assert.equal(guest.last.phase, 'countdown')
    assert.equal(guest.last.time, -3)
    assert.equal(guest.last.deadline, null)
    assert.ok(guest.last.bikes.every((bike) => bike.lap === 1 && bike.finish === null))
    const finished = room.course
    for (let i = 0; i < 6000 && room.round === round; i++) room.tick(0.05)
    for (const peer of [host, guest]) {
      assert.equal(peer.previous.phase, 'results')
      assert.equal(peer.previous.round, round)
      assert.ok(peer.previous.bikes.some((bike) => bike.finish !== null))
      assert.equal(peer.last.phase, 'countdown')
      assert.equal(peer.last.round, round + 1)
    }
    assert.notDeepEqual(finished.segments, room.course.segments)
  }
})

test('generated obstacle blocks leave room to land and stay inside the lap', () => {
  for (const seed of ['midnight', '2026', '雪', '0000'])
    for (let round = 1; round <= 30; round++) {
      const course = generateTrack(seed, round)
      let end = 0
      for (const obstacle of course.segments) {
        assert.ok(obstacle.x >= end + 6)
        end = obstacle.x + obstacle.length
        assert.ok(obstacle.lanes.every((lane) => lane >= 0 && lane <= 3))
      }
      assert.ok(course.length >= end + 45)
    }
})
