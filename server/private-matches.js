import { createHash, randomBytes } from 'node:crypto'
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { validCourse } from '../src/golf/course.js'
import { GolfTable } from './golf-table.js'
import { createCabinet } from './cabinet.js'

const secret = () => randomBytes(32).toString('hex')
const isSecret = (s) => typeof s === 'string' && /^[a-f0-9]{64}$/.test(s)
const digest = (token) => createHash('sha256').update(token).digest('hex')
const recordName = /^[a-f0-9-]{36}\.json$/
const hour = 60 * 60 * 1000

// Private matches belong to one host process. Persist the accepted round after
// each move. A shot interrupted by a host restart resumes at its landing spot.
export function privateMatches(dataDir, {
  reconnectMs,
  inviteMs = 30 * 60 * 1000,
  maxRooms = 128,
  inviteUrl,
}) {
  const directory = join(dataDir, 'matches')
  const rooms = new Map()
  const invites = new Map()
  const owners = new Map()

  function record(match) {
    return join(directory, match + '.json')
  }

  function add(saved) {
    const table = new GolfTable()
    Object.assign(table, saved.table)
    const match = table.match
    const room = createCabinet('golf', table, () => {
      rooms.delete(match)
      invites.delete(saved.invite)
      owners.delete(saved.seats[0].key)
      try {
        rmSync(record(match), { force: true })
      } catch (error) {
        console.error('Could not remove private match:', error.code)
      }
    })
    room.invite = saved.invite
    room.inviteExpiresAt = saved.inviteExpiresAt
    room.expiresAt = saved.expiresAt
    room.seats.splice(0, 2, ...saved.seats)
    rooms.set(match, room)
    invites.set(room.invite, room)
    owners.set(room.seats[0].key, room)
    return room
  }

  function persist(room) {
    const { table, seats, invite, inviteExpiresAt, expiresAt } = room
    try {
      mkdirSync(directory, { recursive: true, mode: 0o700 })
      const path = record(table.match)
      const saved = {
        version: 1,
        invite,
        inviteExpiresAt,
        expiresAt,
        seats: seats.map((seat) => seat && { key: seat.key, offlineUntil: seat.offlineUntil }),
        table: { match: table.match, phase: table.phase, course: table.course, round: table.round },
      }
      writeFileSync(path + '.tmp', JSON.stringify(saved), { mode: 0o600 })
      renameSync(path + '.tmp', path)
      return true
    } catch (error) {
      console.error('Could not save private match:', error.code)
      room.end('unavailable')
      return false
    }
  }

  function expired(room, now) {
    return now >= room.expiresAt ||
      (!room.seats[1] && now >= room.inviteExpiresAt) ||
      room.seats.some((seat) => seat && seat.offlineUntil !== null && seat.offlineUntil <= now)
  }

  function restore() {
    let files
    try {
      files = readdirSync(directory)
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
      return
    }
    const now = Date.now()
    for (const file of files) {
      if (!recordName.test(file)) {
        if (file.endsWith('.json.tmp') && recordName.test(file.slice(0, -4)))
          rmSync(join(directory, file), { force: true })
        continue
      }
      const path = join(directory, file)
      try {
        const saved = JSON.parse(readFileSync(path, 'utf8'))
        if (saved?.version !== 1 || file !== saved.table?.match + '.json' || !isSecret(saved.invite) ||
          !Number.isFinite(saved.expiresAt) || !Number.isFinite(saved.inviteExpiresAt) ||
          !['waiting', 'ready'].includes(saved.table.phase) || !validCourse(saved.table.course) ||
          !Array.isArray(saved.seats) || saved.seats.length !== 2 || !saved.seats[0] ||
          !saved.seats.every((seat) => seat === null || (isSecret(seat.key) &&
            (seat.offlineUntil === null || Number.isFinite(seat.offlineUntil))))) {
          rmSync(path, { force: true })
          continue
        }
        for (const seat of saved.seats) {
          if (seat) seat.offlineUntil ??= saved.seats[1] ? now + reconnectMs : saved.inviteExpiresAt
        }
        if (expired(saved, now) || rooms.size >= maxRooms ||
          invites.has(saved.invite) || owners.has(saved.seats[0].key)) {
          rmSync(path, { force: true })
          continue
        }
        add(saved)
      } catch (error) {
        if (!(error instanceof SyntaxError)) throw error
        rmSync(path, { force: true })
      }
    }
  }
  restore()

  function open(socket, request, msg) {
    function reject(type, reason) {
      socket.send(JSON.stringify({ type, reason }))
      socket.close(1000)
      return null
    }

    if (!isSecret(msg.token)) return reject('ended', 'invalid')
    const key = digest(msg.token)
    const now = Date.now()
    let room
    let seatId
    if (msg.private === 'create') {
      seatId = 0
      room = owners.get(key)
      if (room && expired(room, now)) return reject('ended', 'expired')
      if (!room) {
        if (!validCourse(msg.course)) return reject('ended', 'invalid')
        if (rooms.size >= maxRooms) return reject('ended', 'busy')
        const table = new GolfTable()
        table.course = msg.course
        room = add({
          table,
          seats: [{ key, offlineUntil: null }, null],
          invite: secret(),
          inviteExpiresAt: now + inviteMs,
          expiresAt: now + 12 * hour,
        })
      }
    } else if (msg.private === 'accept') {
      seatId = 1
      if (isSecret(msg.invite)) room = invites.get(msg.invite)
      if (!room || expired(room, now)) return reject('ended', 'invite')
      if (room.seats[1]?.key !== key) {
        if (now >= room.inviteExpiresAt) return reject('ended', 'invite')
        if (room.seats[1]) return reject('full')
        if (room.seats[0].key === key) return reject('ended', 'invalid')
        room.seats[1] = { key, offlineUntil: null }
        const owner = room.seats[0]
        if (owner.offlineUntil !== null) owner.offlineUntil = Math.min(owner.offlineUntil, now + reconnectMs)
      }
    } else if (msg.private === 'resume') {
      room = rooms.get(msg.match)
      if (!room || expired(room, now)) return reject('ended', 'expired')
      seatId = room.seats.findIndex((seat) => seat?.key === key)
      if (seatId < 0) return reject('ended', 'expired')
    } else {
      return reject('ended', 'invalid')
    }

    const { table, seats, online, broadcast, end } = room
    const seat = seats[seatId]
    if (seat.socket?.readyState === 1) {
      seat.socket.send(JSON.stringify({ type: 'replaced' }))
      seat.socket.close(1000)
    }
    seat.socket = socket
    seat.offlineUntil = null
    if (online().every(Boolean) && table.phase === 'waiting') table.start()
    if (!persist(room)) return null
    socket.send(JSON.stringify({
      type: 'seat',
      match: table.match,
      seat: seatId,
      token: msg.token,
      course: table.course,
      invite: seatId === 0 && !seats[1] ? inviteUrl(request, room.invite) : undefined,
      inviteExpiresAt: room.inviteExpiresAt,
    }))
    broadcast()

    return {
      command(command) {
        if (seat.socket !== socket) return
        if (command.type === 'leave' && command.match === table.match) {
          end('left')
          return
        }
        if (online().every(Boolean) && table.command(seatId, command)) {
          if (table.phase === 'finished' || persist(room)) broadcast()
        }
      },
      disconnect() {
        if (seat.socket !== socket || rooms.get(table.match) !== room) return
        seat.socket = null
        seat.offlineUntil = room.seats[1] ? Date.now() + reconnectMs : room.inviteExpiresAt
        if (persist(room)) broadcast()
      },
    }
  }

  let sweepAt = 0
  function tick() {
    const now = Date.now()
    const sweep = now >= sweepAt
    const clock = performance.now()
    if (sweep) sweepAt = now + 1000
    for (const room of rooms.values()) {
      if (sweep && expired(room, now)) room.end('expired')
      else if (room.table.settle(clock)) room.broadcast()
    }
  }

  function close() {
    const reconnectUntil = Date.now() + reconnectMs
    for (const room of rooms.values()) {
      for (const seat of room.seats) {
        if (seat) seat.offlineUntil ??= room.seats[1] ? reconnectUntil : room.inviteExpiresAt
      }
      persist(room)
    }
  }

  return { open, tick, close }
}
