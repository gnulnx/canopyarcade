import { COLORS, TRACKS, GENERATED, SEED_LIMIT, generateTrack } from './tracks.js'
import { aiInput, changeLane, drive, newBike, rivals, STEP } from './physics.js'

function randomSeed() {
  return crypto.getRandomValues(new Uint32Array(1))[0].toString(16).padStart(8, '0')
}

const bots = ['Vector', 'Pulse', 'Flux', 'Sparks']
export class RaceRoom {
  constructor() {
    this.seats = Array(4).fill(null)
    this.host = -1
    this.track = 0
    this.seed = randomSeed()
    this.round = 1
    this.reset()
  }
  reset() {
    this.phase = 'lobby'
    this.time = 0
    this.bikes = []
    this.resetRaceState()
    for (const seat of this.seats) if (seat) seat.ready = false
  }
  resetRaceState() {
    this.acc = 0
    this.ticks = 0
    this.deadline = null
    for (const seat of this.seats) if (seat) seat.keys = {}
  }
  startRace() {
    this.resetRaceState()
    this.course = this.track === GENERATED ? generateTrack(this.seed, this.round) : TRACKS[this.track]
    this.phase = 'countdown'
    this.time = -3
    this.bikes = this.roster().map((r) => newBike(r.id, r.color))
  }
  roster() {
    const colors = COLORS.filter((c) => !this.seats.some((s) => s?.color === c))
    return this.seats.map((s, id) => ({
      id,
      name: s?.name ?? bots[id],
      color: s?.color ?? this.bikes[id]?.color ?? colors.shift(),
      bot: !s,
      ready: !!s?.ready,
    }))
  }
  broadcast() {
    const msg = {
      type: 'state',
      phase: this.phase,
      track: this.track,
      seed: this.seed,
      round: this.round,
      host: this.host,
      time: this.time,
      deadline: this.deadline,
      riders: this.roster(),
      bikes: this.bikes,
    }
    for (const seat of this.seats) seat?.deliver(msg)
  }
  enter(deliver) {
    const id = this.seats.indexOf(null)
    if (this.phase !== 'lobby' || id < 0) return null
    if (this.host < 0) this.host = id
    const color = this.roster()[id].color
    const seat = { deliver, name: 'Rider ' + (id + 1), color, keys: {}, ready: false }
    this.seats[id] = seat
    deliver({ type: 'seat', id })
    this.broadcast()
    const command = (m) => {
      if (this.seats[id] !== seat) return
      if (!m || typeof m !== 'object') return
      if (this.phase === 'lobby') {
        if (
          m.type === 'track' &&
          id === this.host &&
          Number.isInteger(m.track) &&
          (TRACKS[m.track] || m.track === GENERATED)
        )
          this.track = m.track
        else if (m.type === 'seed' && id === this.host && typeof m.seed === 'string') {
          const seed = m.seed.trim().slice(0, SEED_LIMIT)
          if (!seed || seed === this.seed) return
          this.seed = seed
          this.round = 1
        } else if (m.type === 'profile' && !seat.ready) {
          if (typeof m.name === 'string')
            seat.name = m.name.trim().slice(0, 16) || 'Rider ' + (id + 1)
          if (
            COLORS.includes(m.color) &&
            !this.seats.some((s) => s !== seat && s?.color === m.color)
          )
            seat.color = m.color
        } else if (m.type === 'ready') seat.ready = !!m.ready
        else if (m.type === 'start' && id === this.host && this.seats.every((s) => !s || s.ready)) {
          this.startRace()
        } else return
      } else if (this.phase === 'results' && id === this.host && m.type === 'again') {
        this.reset()
      } else if (['race', 'countdown'].includes(this.phase) && m.type === 'keys') {
        seat.keys = { gas: !!m.gas, nose: !!m.nose, back: !!m.back, turbo: !!m.turbo }
        seat.lastKeys = performance.now()
        if (this.phase === 'race' && (m.lane === 1 || m.lane === -1))
          changeLane(this.bikes[id], m.lane)
        return
      } else return
      this.broadcast()
    }
    const leave = () => {
      if (this.seats[id] !== seat) return
      this.seats[id] = null
      if (this.host === id) this.host = this.seats.findIndex(Boolean)
      if (this.host < 0) {
        this.track = 0
        this.seed = randomSeed()
        this.round = 1
        this.reset()
      }
      this.broadcast()
    }
    return { command, leave }
  }
  tick(dt) {
    if (this.phase === 'lobby' || this.phase === 'results') return
    this.acc += dt
    while (this.acc >= STEP) {
      this.acc -= STEP
      this.time += STEP
      if (this.time >= 0) {
        this.phase = 'race'
        const track = this.course
        const previous = this.bikes.map((b) => ({ x: b.x, lane: b.lane }))
        for (const b of this.bikes) {
          const seat = this.seats[b.id]
          const keys = seat
            ? performance.now() - seat.lastKeys < 1500
              ? seat.keys
              : {}
            : aiInput(b, track, this.time)
          drive(b, keys, track, this.time)
        }
        rivals(this.bikes, previous)
        if (!this.deadline && this.bikes.some((b) => b.finish !== null))
          this.deadline = this.time + 45
        if (
          this.bikes.every((b) => b.finish !== null) ||
          (this.deadline && this.time >= this.deadline)
        ) {
          this.phase = 'results'
          this.broadcast()
          if (this.track === GENERATED) {
            this.round++
            this.startRace()
            this.broadcast()
          }
          break
        }
      }
      if (++this.ticks % 3 === 0) this.broadcast()
    }
  }
}
