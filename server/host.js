import { isBuiltin } from 'node:module'
import { rankings } from './rankings.js'
import { privateMatches } from './private-matches.js'
import { execSync } from 'node:child_process'
import { once } from 'node:events'
import { createServer, get } from 'node:http'
import { isIPv4 } from 'node:net'
import { networkInterfaces, tmpdir } from 'node:os'
import { mkdtempSync, rmSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import express from 'express'
import { NeonRoom } from './neon-room.js'
import { resolve } from 'node:path'
import { json } from 'node:stream/consumers'
import { fileURLToPath } from 'node:url'
import { WebSocket, WebSocketServer } from 'ws'
import { GolfTable } from './golf-table.js'
import { validCourse } from '../src/golf/course.js'
import { DriftTable } from './drift-table.js'
import { createCabinet } from './cabinet.js'
import { levels } from '../src/levels.js'
import { STEP } from '../src/game.js'
import { INPUT_TIMEOUT_MS, PROTOCOL_VERSION } from '../src/protocol.js'

const root = fileURLToPath(new URL('../dist/', import.meta.url))
function configuredPort() {
  return Number(process.env.BARREL_PORT || 3000)
}

// The same host is used by npm start and real-socket regression tests.
export function createArcadeHost({
  port = configuredPort(),
  hostname = '0.0.0.0',
  reconnectMs = 120000,
  inputTimeoutMs = INPUT_TIMEOUT_MS,
  dataDir,
  golfLan = process.env.ASTRALINKS_LAN !== '0',
  publicOrigin = process.env.ASTRALINKS_PUBLIC_ORIGIN,
  inviteMs,
  maxRooms,
} = {}) {
  let closing = false
  const addresses = Object.entries(networkInterfaces()).flatMap(([name, items]) =>
    items.filter((a) => a.family === 'IPv4' && !a.internal).map((a) => ({ name, ip: a.address })),
  )
  const lanAddress =
    addresses.find((a) => /^(en0|wlan0|eth0)$/.test(a.name))?.ip ?? addresses[0]?.ip ?? '127.0.0.1'
  function info() {
    const base = 'http://' + lanAddress + ':' + (server.address()?.port ?? port) + '/'
    return {
      invite: base + '?lan=1',
      coopInvite: base + '?lan=coop',
      lumenInvite: base + 'lumen.html?lan=coop',
      golfInvite: golfLan ? base + 'golf.html?lan=1' : null,
      neonInvite: base + 'neon.html?lan=1',
    }
  }
  const configuredOrigin = publicOrigin && new URL(publicOrigin).origin
  if (configuredOrigin && !/^https?:/.test(configuredOrigin)) throw Error('Invalid golf origin')
  function inviteUrl(request, key) {
    const url = new URL('/golf.html', configuredOrigin || request.headers.origin || 'http://' + request.headers.host)
    if (!configuredOrigin && hostname === '0.0.0.0' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
      url.hostname = lanAddress
    url.hash = new URLSearchParams({ invite: key }).toString()
    return url.href
  }
  // CLI launches pass a persistent directory. Embedded test hosts get isolated state.
  const golfDir = dataDir ?? mkdtempSync(resolve(tmpdir(), 'canopy-golf-'))
  const matches = golfLan && privateMatches(golfDir, { reconnectMs, inviteMs, maxRooms, inviteUrl })
  const board = isBuiltin('node:sqlite') && rankings(golfDir)
  const app = express()
  app.disable('x-powered-by')
  if (board) app.use('/api/rankings', board)
  app.get('/arcade/info', (_req, res) => res.set('Cache-Control', 'no-store').json(info()))
  app.use(express.static(root, { setHeaders(res, path) {
    res.set('Cache-Control', path.startsWith(resolve(root, 'assets') + '/') ? 'public, max-age=31536000, immutable' : 'no-cache')
  } }))
  app.use((req, res) => res.status(['GET', 'HEAD'].includes(req.method) ? 404 : 405).end())
  const server = createServer(app)
  const neon = new NeonRoom()
  const sockets = new WebSocketServer({ server, path: '/arcade/socket', maxPayload: 256 * 1024 })
  const cabinets = {
    golf: createCabinet('golf', new GolfTable()),
    turns: createCabinet('turns'),
    coop: createCabinet('coop'),
    lumen: createCabinet('lumen', new DriftTable()),
  }
  sockets.on('connection', (socket, request) => {
    socket.on('error', () => socket.terminate())
    const mode = new URL(request.url, 'http://localhost').searchParams.get('mode') || 'turns'
    if (mode === 'golf' && !golfLan) return socket.close(1008, 'Golf LAN disabled')
    // A browser on another site cannot silently take a seat at the cabinet.
    if (request.headers.origin) {
      try {
        const origin = new URL(request.headers.origin)
        const host = new URL('http://' + request.headers.host)
        const allowed = mode === 'golf'
          ? ['http:', 'https:'].includes(origin.protocol) &&
            (origin.host === host.host || origin.origin === configuredOrigin)
          : origin.hostname === host.hostname
        if (!allowed) {
          socket.close(1008, 'Open the game to join')
          return
        }
      } catch {
        socket.close(1008)
        return
      }
    }
    if (mode === 'neon') {
      socket.alive = true
      socket.on('pong', () => { socket.alive = true })
      neon.join(socket)
      return
    }
    if (!Object.hasOwn(cabinets, mode)) {
      socket.close(1008, 'Unknown cabinet')
      return
    }
    const { table, seats, online, broadcast, end } = cabinets[mode]
    let seatId = -1
    let privateSeat
    socket.alive = true
    socket.on('pong', () => {
      socket.alive = true
    })
    const joinDeadline = setTimeout(() => {
      if (seatId < 0) socket.close(1008, 'Join timed out')
    }, 10000)
    socket.on('message', (buffer) => {
      if (buffer.length > 1024 && (mode !== 'golf' || seatId >= 0 || privateSeat)) return socket.close(1009)
      let msg
      try {
        msg = JSON.parse(buffer)
      } catch {
        return
      }
      if (!msg || typeof msg !== 'object') return
      if (privateSeat) return privateSeat.command(msg)
      if (seatId === -1) {
        if (msg.type !== 'join') return
        if (msg.protocol !== PROTOCOL_VERSION || (mode === 'lumen') !== (msg.game === 'lumen') || (mode === 'golf') !== (msg.game === 'golf')) {
          socket.send(JSON.stringify({ type: 'ended', reason: 'updated' }))
          socket.close(1000, 'Reload the game')
          return
        }
        if (mode === 'golf' && Object.hasOwn(msg, 'private')) {
          if (!matches) return socket.close(1008, 'Private rounds unavailable')
          privateSeat = matches.open(socket, request, msg)
          clearTimeout(joinDeadline)
          return
        }
        let old = seats.findIndex((s) => s && s.token === msg.token)
        // An explicit new game is different from reloading or reconnecting a run.
        if (old >= 0 && msg.fresh === true) {
          end('left')
          old = -1
        }
        if (msg.token && old < 0 && msg.fresh !== true) {
          socket.send(JSON.stringify({ type: 'ended', reason: 'expired' }))
          socket.close(1000, 'Previous match ended')
          return
        }
        // Offline seats stay reserved, even if both computers temporarily disconnect.
        const i = old >= 0 ? old : seats.findIndex((s) => s === null)
        if (i < 0) {
          socket.send(JSON.stringify({ type: 'full' }))
          socket.close(1000)
          return
        }
        if (seats.every((s) => s === null)) {
          table.reset(Number.isInteger(msg.stage) && levels[msg.stage] ? msg.stage : 0)
          if (mode === 'golf' && msg.course) {
            if (!validCourse(msg.course)) return socket.close(1008, 'Invalid course')
            table.course = msg.course
          }
        }
        const seat = seats[i] ?? { token: randomUUID() }
        if (seat.socket) {
          table.pause()
          seat.socket.send(JSON.stringify({ type: 'replaced' }))
          seat.socket.close(1000)
        }
        clearTimeout(seat.expiry)
        seat.socket = socket
        seat.lastInputAt = performance.now()
        seats[i] = seat
        seatId = i
        clearTimeout(joinDeadline)
        socket.send(
          JSON.stringify({
            type: 'seat',
            seat: i,
            token: seat.token,
            match: table.match,
            mode,
            course: mode === 'golf' ? table.course : undefined,
            invite: info()[{ turns: 'invite', coop: 'coopInvite', lumen: 'lumenInvite', golf: 'golfInvite' }[mode]],
          }),
        )
        if (online().every(Boolean) && table.phase === 'waiting') table.start()
        broadcast()
        return
      }
      if (seats[seatId]?.socket !== socket) return
      if (msg.type === 'leave') {
        if (!msg.match || msg.match === table.match) end('left')
        return
      }
      if (!online().every(Boolean)) return
      if (table.command(seatId, msg)) {
        if (msg.type === 'play') for (const seat of seats) seat.lastInputAt = performance.now()
        else if (msg.type === 'keys') seats[seatId].lastInputAt = performance.now()
        if (msg.type !== 'keys') broadcast()
      }
    })
    socket.on('close', () => {
      clearTimeout(joinDeadline)
      if (closing) return
      if (privateSeat) return privateSeat.disconnect()
      if (seatId < 0 || seats[seatId]?.socket !== socket) return
      const seat = seats[seatId]
      seat.socket = null
      table.pause()
      seat.expiry = setTimeout(() => {
        if (seats[seatId] === seat && !seat.socket) end('expired')
      }, reconnectMs)
      broadcast()
    })
  })
  const heartbeat = setInterval(() => {
    for (const socket of sockets.clients) {
      if (!socket.alive) {
        socket.terminate()
        continue
      }
      socket.alive = false
      socket.ping()
    }
  }, 10000)
  heartbeat.unref()
  let previous = performance.now()
  const timer = setInterval(() => {
    const now = performance.now(),
      elapsed = Math.min(0.12, (now - previous) / 1000)
    previous = now
    neon.tick(elapsed)
    if (matches) matches.tick()
    for (const cabinet of Object.values(cabinets)) {
      const { table, seats } = cabinet
      if (table.mode === 'golf') {
        if (table.settle(now)) cabinet.broadcast()
        continue
      }
      if (table.phase === 'playing') {
        const needed = table.mode === 'turns' ? [table.active] : [0, 1]
        if (needed.some((i) => now - seats[i].lastInputAt > inputTimeoutMs)) {
          table.pause()
          table.notice = 'Controls disconnected. Check both computers before resuming.'
          cabinet.broadcast()
        }
      }
      if (table.phase !== 'playing') {
        cabinet.accumulator = 0
        continue
      }
      cabinet.accumulator += elapsed
      while (cabinet.accumulator >= STEP && table.phase === 'playing') {
        table.step()
        cabinet.accumulator -= STEP
      }
      if (now >= cabinet.sendAt || table.phase !== 'playing') {
        cabinet.sendAt = now + 32
        cabinet.broadcast()
      }
    }
  }, 10)
  async function listen() {
    server.listen(port, hostname)
    // ws forwards HTTP listen and error events to the WebSocket server.
    await once(sockets, 'listening')
    return 'http://127.0.0.1:' + server.address().port
  }
  async function close() {
    if (closing) return
    closing = true
    if (matches) matches.close()
    clearInterval(timer)
    clearInterval(heartbeat)
    for (const cabinet of Object.values(cabinets))
      for (const seat of cabinet.seats) clearTimeout(seat?.expiry)
    for (const socket of sockets.clients) socket.terminate()
    sockets.close()
    if (server.listening) {
      await new Promise((done) => {
        server.close(done)
        server.closeAllConnections()
      })
    }
    if (board) board.close()
    if (dataDir == null) rmSync(golfDir, { recursive: true, force: true })
  }
  return { server, sockets, cabinets, listen, close, info }
}

async function probePort(port) {
  try {
    const response = await new Promise((resolve, reject) => {
      const url = `http://127.0.0.1:${port}/arcade/info`
      get(url, { signal: AbortSignal.timeout(5000) }, resolve).once('error', reject)
    })
    if (response.statusCode === 200) {
      const { invite, coopInvite, lumenInvite, golfInvite, neonInvite } = await json(response)
      const ip = new URL(invite).hostname
      const base = `http://${ip}:${port}/`
      if (isIPv4(ip) && invite === base + '?lan=1' && coopInvite === base + '?lan=coop') {
        return {
          occupied: true,
          links: {
            invite,
            coopInvite,
            neonInvite: neonInvite === base + 'neon.html?lan=1' ? neonInvite : null,
            golfInvite: golfInvite === base + 'golf.html?lan=1' ? golfInvite : null,
            lumenInvite: lumenInvite === base + 'lumen.html?lan=coop' ? lumenInvite : null,
          },
        }
      }
    } else {
      response.destroy()
    }
  } catch (error) {
    if (error.code === 'ECONNREFUSED') return { occupied: false }
  }
  return { occupied: true }
}

function printLinks(url, { invite, coopInvite, lumenInvite, golfInvite, neonInvite }) {
  console.log('Canopy Arcade  ' + url + '/')
  console.log('Arcade on your network  ' + new URL('/', invite).href)
  if (neonInvite) console.log('NEON EXCITE LAN grid  ' + neonInvite)
  console.log('Two computers: climb together  ' + coopInvite)
  console.log('Two computers: take turns  ' + invite)
  if (golfInvite) console.log('AstraLinks LAN round  ' + golfInvite)
  if (!isBuiltin('node:sqlite')) console.log('Use Node 24 for AstraLinks rankings and Daily Hole.')
  if (lumenInvite) console.log('Lumen Drift: fly together  ' + lumenInvite)
  else console.log('Restart the running host to enable Lumen Drift co-op.')
}

function printOccupiedPort(port, { links }) {
  if (links) {
    console.log('Canopy Arcade is already running.')
    printLinks('http://127.0.0.1:' + port, links)
    return
  }
  console.error(
    `Port ${port} is already in use. Start on a free port with BARREL_PORT=0 npm start.`,
  )
  process.exitCode = 1
}

export async function start(port = configuredPort()) {
  // A listener bound to loopback can coexist with a wildcard bind on macOS.
  if (Number.isInteger(port) && port > 0 && port <= 65535) {
    const running = await probePort(port)
    if (running.occupied) {
      printOccupiedPort(port, running)
      return
    }
  }

  const dataDir = process.env.ASTRALINKS_DATA || fileURLToPath(new URL('../data/golf/', import.meta.url))
  const host = createArcadeHost({ port, dataDir })
  try {
    const url = await host.listen()
    // Claim the port first and serve queued requests after the build finishes.
    if (process.argv.includes('--build')) execSync('npm run build', { stdio: 'inherit' })
    printLinks(url, host.info())
    for (const signal of ['SIGINT', 'SIGTERM'])
      process.once(signal, async () => {
        await host.close()
        process.exit(0)
      })
  } catch (error) {
    await host.close()
    if (error.code === 'EADDRINUSE') {
      printOccupiedPort(error.port, await probePort(error.port))
    } else {
      console.error('Cannot open the arcade host. ' + error.message)
      process.exitCode = 1
    }
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await start(configuredPort())
}
