import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { WebSocket } from 'ws'
import { createArcadeHost } from '../server/host.js'
import { tideline, coastalNine } from '../src/golf/course.js'
import { PROTOCOL_VERSION } from '../src/protocol.js'

const token = () => randomBytes(32).toString('hex')

async function prepare(t, options = {}) {
  const dataDir = await mkdtemp(join(tmpdir(), 'astralinks-private-'))
  const hosts = []
  t.after(async () => {
    for (const host of hosts) await host.close()
    await rm(dataDir, { recursive: true, force: true })
  })
  async function start() {
    const host = createArcadeHost({ port: 0, hostname: '127.0.0.1', dataDir, ...options })
    hosts.push(host)
    const url = await host.listen()
    return { url, host }
  }
  return { dataDir, start, ...(await start()) }
}

async function connect(url, fields, origin = url) {
  const socket = new WebSocket(url.replace('http:', 'ws:') + '/arcade/socket?mode=golf', { origin })
  const messages = []
  socket.on('message', payload => messages.push(JSON.parse(payload)))
  await once(socket, 'open')
  function send(message) {
    socket.send(JSON.stringify(message))
  }
  send({ type: 'join', protocol: PROTOCOL_VERSION, game: 'golf', ...fields })
  async function next(type, filter = () => true) {
    for (let attempt = 0; attempt < 200; attempt++) {
      const index = messages.findIndex(message => message.type === type && filter(message))
      if (index !== -1) return messages.splice(index, 1)[0]
      await delay(10)
    }
    assert.fail(`Missing ${type} message`)
  }
  return { socket, messages, send, next }
}

const create = (url, course = tideline, origin) => connect(url, { private: 'create', token: token(), course }, origin)
const invite = (seat) => new URLSearchParams(new URL(seat.invite).hash.slice(1)).get('invite')
const accept = (url, seat) => connect(url, { private: 'accept', token: token(), invite: invite(seat) })
const resume = (url, { match, token }) => connect(url, { private: 'resume', match, token })
const ready = (client) => client.next('golf', state => state.phase === 'ready')
const swing = (match, turn) => ({ type: 'swing', match, turn, club: 2, aim: 0, power: 0.8 })

test('private rounds are isolated and the server enforces each player’s turn', { timeout: 7000 }, async t => {
  const { url } = await prepare(t)
  const [ownerA, ownerB] = await Promise.all([create(url), create(url, coastalNine)])
  const [a, b] = await Promise.all([ownerA.next('seat'), ownerB.next('seat')])
  assert.equal(a.seat, 0)
  assert.equal(b.seat, 0)
  assert.notEqual(a.match, b.match)
  assert.notEqual(invite(a), invite(b))
  assert.equal(new URL(a.invite).origin, url)
  assert.equal(new URL(a.invite).pathname, '/golf.html')
  assert.match(invite(a), /^[a-f0-9]{64}$/)

  const guestB = await accept(url, b)
  assert.equal((await guestB.next('seat')).course.name, coastalNine.name)
  assert.deepEqual(await ready(ownerB), await ready(guestB))
  assert.equal((await ownerA.next('golf')).phase, 'waiting')
  assert.equal(ownerA.messages.length, 0)

  const guestA = await accept(url, a)
  assert.equal((await guestA.next('seat')).seat, 1)
  assert.deepEqual(await ready(ownerA), await ready(guestA))
  const outsider = await accept(url, a)
  await outsider.next('full')
  const wrongRoom = await resume(url, { match: a.match, token: b.token })
  assert.equal((await wrongRoom.next('ended')).reason, 'expired')

  guestA.send(swing(a.match, 0))
  ownerA.send(swing(b.match, 0))
  ownerA.send(swing(a.match, 1))
  await delay(30)
  assert.equal(ownerA.messages.length, 0)
  assert.equal(guestA.messages.length, 0)
  ownerA.send(swing(a.match, 0))
  const shot = await ownerA.next('golf')
  assert.equal(shot.match, a.match)
  assert.equal(shot.round.turn, 1)
  assert.equal(shot.round.active, 1)
  assert.ok(shot.shot)
  assert.deepEqual(await guestA.next('golf'), shot)
  assert.equal(guestB.messages.length, 0)
  assert.equal(ownerB.messages.some(message => message.shot), false)

  guestA.send({ type: 'leave', match: a.match })
  assert.equal((await ownerA.next('ended')).reason, 'left')
  const used = await accept(url, a)
  assert.equal((await used.next('ended')).reason, 'invite')
  ownerB.send(swing(b.match, 0))
  assert.equal((await guestB.next('golf')).round.turn, 1)
})

test('private seats and accepted shots survive restarting the Node host', { timeout: 7000 }, async t => {
  const { url, host, dataDir, start } = await prepare(t)
  const owner = await create(url)
  const ownerSeat = await owner.next('seat')
  const guest = await accept(url, ownerSeat)
  const guestSeat = await guest.next('seat')
  await ready(guest)
  const record = join(dataDir, 'matches', ownerSeat.match + '.json')
  const saved = await readFile(record, 'utf8')
  assert.equal(saved.includes(ownerSeat.token), false)
  assert.equal(saved.includes(guestSeat.token), false)

  owner.send(swing(ownerSeat.match, 0))
  const shot = await guest.next('golf', state => Boolean(state.shot))
  assert.ok(shot.shot)
  await host.close()

  const restarted = await start()
  const recoveredOwner = await resume(restarted.url, ownerSeat)
  assert.equal((await recoveredOwner.next('seat')).seat, 0)
  assert.equal((await recoveredOwner.next('golf')).phase, 'offline')
  const recoveredGuest = await resume(restarted.url, guestSeat)
  assert.equal((await recoveredGuest.next('seat')).seat, 1)
  const recovered = await ready(recoveredGuest)
  assert.equal(recovered.match, ownerSeat.match)
  assert.deepEqual(recovered.round, shot.round)
  assert.equal(recovered.shot, undefined)

  const disconnected = once(recoveredGuest.socket, 'close')
  recoveredGuest.socket.close()
  await disconnected
  assert.equal((await recoveredOwner.next('golf', state => state.phase === 'offline')).round.turn, 1)
  const rejoined = await resume(restarted.url, guestSeat)
  assert.deepEqual((await ready(rejoined)).round, shot.round)
})

test('unused invites expire and the configured HTTPS origin is used for sharing', { timeout: 7000 }, async t => {
  const publicOrigin = 'https://golf.example.com'
  const { url } = await prepare(t, { publicOrigin, inviteMs: 100 })
  const owner = await create(url, tideline, publicOrigin)
  const seat = await owner.next('seat')
  assert.equal(new URL(seat.invite).origin, publicOrigin)
  await delay(Math.max(0, seat.inviteExpiresAt - Date.now() + 25))
  const late = await accept(url, seat)
  assert.equal((await late.next('ended')).reason, 'invite')
  assert.equal((await owner.next('ended')).reason, 'expired')
})
