import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { WebSocket } from 'ws'
import { createArcadeHost } from '../server/host.js'
import { tideline } from '../src/golf/course.js'
import { PROTOCOL_VERSION } from '../src/protocol.js'

test('two players join an arcade Tideline round and see the same shot', { timeout: 5000 }, async t => {
  const host = createArcadeHost({ port: 0, hostname: '127.0.0.1' })
  t.after(() => host.close())
  const url = await host.listen()
  const join = async () => {
    const socket = new WebSocket(url.replace('http:', 'ws:') + '/arcade/socket?mode=golf', { origin: url })
    await once(socket, 'open')
    const next = (type, phase) => new Promise(resolve => {
      function receive(data) {
        const msg = JSON.parse(data)
        if (msg.type !== type || (phase && msg.phase !== phase)) return
        socket.off('message', receive)
        resolve(msg)
      }
      socket.on('message', receive)
    })
    const seat = next('seat')
    const ready = next('golf', 'ready')
    socket.send(JSON.stringify({ type: 'join', protocol: PROTOCOL_VERSION, game: 'golf', course: tideline }))
    return { socket, seat: await seat, ready, next }
  }
  const a = await join()
  const b = await join()
  assert.equal(new URL(a.seat.invite).pathname, '/golf.html')
  assert.equal(b.seat.course.name, 'Tideline Links')
  assert.deepEqual(await a.ready, await b.ready)
  const shots = [a, b].map(p => p.next('golf'))
  a.socket.send(JSON.stringify({ type: 'swing', match: a.seat.match, turn: 0, club: 2, aim: 0, power: 0.8 }))
  const [first, second] = await Promise.all(shots)
  assert.ok(first.shot)
  assert.deepEqual(first.shot, second.shot)
})
