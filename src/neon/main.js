import './poster.js'
import { RaceRoom } from './room.js'
import {
  TRACKS,
  COLORS,
  COLOR_NAMES,
  HEIGHT,
  profile,
  surfaceOffsets,
  GENERATED,
  generateTrack,
} from './tracks.js'
import { ENVIRONMENTS } from './environments.js'
import { RaceView } from './scene.js'
import { MotorAudio } from './audio.js'

const $ = (id) => document.getElementById(id)
const audio = new MotorAudio()
const bikeIcon =
  '<svg viewBox="0 0 40 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="8" cy="17" r="5"/><circle cx="32" cy="17" r="5"/><path d="m8 17 7-8 7 7 4-9 6 10M4 7l12 2 8-2m-2-3 4 1 2 5M12 17h10"/></svg>'
const ordinal = ['1st', '2nd', '3rd', '4th']
const lan = new URLSearchParams(location.search).get('lan') === '1'
const soloRoom = lan ? null : new RaceRoom()
$(lan ? 'lan-mode' : 'solo-mode').setAttribute('aria-current', 'page')
let localRider,
  ws,
  id = -1,
  state,
  view,
  frames = [],
  lastFrame = performance.now(),
  seen = -1,
  countBeat = '',
  messageUntil = 0
const held = new Set(),
  pointers = new Map()
const send = (m) => {
  if (localRider) return localRider.command(m)
  if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m))
}
document.addEventListener('pointerdown', () => audio.unlock().catch(() => {}), { once: true })
document.addEventListener('keydown', () => audio.unlock().catch(() => {}), { once: true })
function soundLabel() {
  $('sound').innerHTML =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M3 9h4l5-4v14l-5-4H3z"/>' +
    (audio.muted ? '<path d="m16 9 6 6m0-6-6 6"/>' : '<path d="M16 8q4 4 0 8m2-11q7 7 0 14"/>') +
    '</svg>'
  $('sound').setAttribute('aria-label', audio.muted ? 'Unmute audio' : 'Mute audio')
  $('sound').title = $('sound').getAttribute('aria-label')
}
soundLabel()
$('sound').onclick = () => {
  audio.mute()
  soundLabel()
}
function textNode(tag, text, cls) {
  const e = document.createElement(tag)
  e.textContent = text
  if (cls) e.className = cls
  return e
}
for (const [i, color] of COLORS.entries()) {
  const b = document.createElement('button')
  b.className = 'swatch'
  b.style.setProperty('--c', color)
  b.title = b.ariaLabel = COLOR_NAMES[i]
  b.onclick = () => send({ type: 'profile', color })
  $('colors').append(b)
}
function courseArt(canvas, tr) {
  canvas.width = 320
  canvas.height = 65
  const c = canvas.getContext('2d'),
    theme = ENVIRONMENTS[tr.theme],
    sky = theme.sky,
    accent = theme.orb
  const wash = c.createLinearGradient(0, 0, 0, 65)
  wash.addColorStop(0, sky)
  wash.addColorStop(1, theme.horizon)
  c.fillStyle = wash
  c.fillRect(0, 0, 320, 65)
  c.fillStyle = accent
  c.beginPath()
  c.arc(262, 25, 14, 0, Math.PI * 2)
  c.fill()
  c.strokeStyle = sky
  for (let j = 26; j < 39; j += 4) {
    c.beginPath()
    c.moveTo(245, j)
    c.lineTo(278, j)
    c.stroke()
  }
  for (let layer = 0; layer < 2; layer++) {
    c.fillStyle = ['#383243', '#262733'][layer]
    c.beginPath()
    c.moveTo(0, 65)
    for (let x = 0; x < 340; x += 9) {
      const y = 39 + layer * 11 + Math.sin(x * 0.046 + layer) * 7 + Math.cos(x * 0.093) * 3
      c.lineTo(x, y)
    }
    c.lineTo(330, 65)
    c.fill()
  }
  c.strokeStyle = accent
  c.lineWidth = 2
  c.beginPath()
  c.moveTo(0, 58)
  for (const s of tr.segments.filter((s) => HEIGHT[s.type] || s.type === 'whoops')) {
    for (const dx of surfaceOffsets(s)) {
      c.lineTo(((s.x + dx) / tr.length) * 320, 58 - profile(s, dx).height * 3.1)
    }
    c.lineTo(((s.x + s.length) / tr.length) * 320, 58)
  }
  c.lineTo(320, 58)
  c.stroke()
}
for (const [i, tr] of TRACKS.entries()) {
  const b = document.createElement('button'),
    canvas = document.createElement('canvas')
  b.className = 'course'
  courseArt(canvas, tr)
  b.append(
    canvas,
    textNode('strong', tr.name),
    textNode('small', tr.difficulty + ' · ' + tr.length + ' m'),
  )
  b.onclick = () => send({ type: 'track', track: i })
  $('tracks').append(b)
}
const seeded = document.createElement('button')
seeded.className = 'course seeded'
const seededArt = document.createElement('canvas')
seeded.append(
  seededArt,
  textNode('strong', 'Seeded Series'),
  textNode('small', 'NEW COURSE EACH RACE'),
)
seeded.onclick = () => send({ type: 'track', track: GENERATED })
$('tracks').append(seeded)
const seedInput = $('course-seed')
seedInput.onchange = () => {
  const seed = seedInput.value.trim()
  if (seed) send({ type: 'seed', seed })
  else seedInput.value = state?.seed ?? ''
}
$('nick').onchange = () => send({ type: 'profile', name: $('nick').value })
$('ready').onclick = () => {
  send({ type: 'profile', name: $('nick').value })
  send({ type: 'ready', ready: !state?.riders[id]?.ready })
}
$('start').onclick = () => {
  send({ type: 'profile', name: $('nick').value })
  send({ type: 'ready', ready: true })
  send({ type: 'start' })
}
$('again').onclick = () => send({ type: 'again' })
$('retry').onclick = () => connect()
const invite = $('invite')
function setInvite(base) {
  const link = new URL('/neon.html?lan=1', base)
  invite.href = link.href
  invite.textContent = link.host + link.pathname + link.search
}
if (lan) {
  document.querySelector('.network').hidden = false
  setInvite(location.href)
  fetch('/arcade/info')
    .then((r) => r.json())
    .then((info) => {
      if (info.neonInvite) setInvite(info.neonInvite)
    })
    .catch(() => {})
}
$('copy').onclick = async () => {
  try {
    if (!navigator.clipboard) throw Error()
    await navigator.clipboard.writeText(invite.href)
  } catch {
    const t = document.createElement('textarea')
    t.value = invite.href
    document.body.append(t)
    t.select()
    const ok = document.execCommand('copy')
    t.remove()
    if (!ok) {
      prompt('Copy this race link', invite.href)
      return
    }
  }
  $('copy').textContent = '✓'
  setTimeout(() => ($('copy').textContent = '⧉'), 1400)
}
function lobbyUI(s) {
  const me = s.riders[id],
    host = id === s.host
  const waiting = s.riders.some((r) => r.id !== id && !r.bot && !r.ready)
  $('role').textContent = !lan
    ? 'Race three AI riders. Pick a circuit and hit Start solo race.'
    : host
      ? 'You host this grid. Share the link and start when your friends are ready.'
      : me.ready ? 'Ready. Waiting for the host to start.' : 'Choose your bike and select Ready. The host starts the race.'
  $('count').textContent = lan ? s.riders.filter((r) => !r.bot).length + ' / 4 HUMAN' : 'YOU + 3 AI'
  $('track-hint').textContent = host ? '' : 'Host selects circuit'
  $('seed-settings').hidden = s.track !== GENERATED
  seedInput.disabled = !host
  if (document.activeElement !== seedInput) seedInput.value = s.seed
  const previewKey = s.seed + ':' + s.round
  if (seededArt.dataset.key !== previewKey) {
    seededArt.dataset.key = previewKey
    const preview = generateTrack(s.seed, s.round)
    courseArt(seededArt, preview)
    $('seed-round').textContent = 'RUN ' + s.round + ' · ' + preview.length + ' M'
  }

  $('nick').disabled = me.ready
  if (document.activeElement !== $('nick')) $('nick').value = me.name
  Array.from($('colors').children).forEach((b, i) => {
    b.setAttribute('aria-pressed', String(COLORS[i] === me.color))
    b.disabled = me.ready || s.riders.some((r) => r.id !== id && !r.bot && r.color === COLORS[i])
  })
  Array.from($('tracks').children).forEach((b, i) => {
    b.disabled = !host
    b.setAttribute('aria-pressed', String(s.track === i))
  })
  $('ready').hidden = !lan || (host && !me.ready)
  $('ready').textContent = me.ready ? '✓ Ready · Edit' : 'Ready'
  $('ready').disabled = false
  $('ready').setAttribute('aria-pressed', String(me.ready))
  $('start').hidden = !host
  $('start').textContent = !lan ? 'Start solo race ↗'
    : waiting ? 'Waiting for riders' : 'Start race ↗'
  $('start').disabled = !host || waiting
  $('roster').replaceChildren(
    ...s.riders.map((r) => {
      const row = document.createElement('div')
      row.className = 'rider'
      row.style.setProperty('--c', r.color)
      const icon = textNode('span', '', 'bike-icon')
      icon.innerHTML = bikeIcon
      const name = textNode('strong', r.name)
      if (r.id === id) name.append(textNode('span', 'YOU', 'self'))
      row.append(
        textNode('i', '0' + (r.id + 1)),
        icon,
        name,
        textNode('small', r.bot ? 'AI rider' : r.id === s.host ? (lan ? 'Host' : 'Player') : r.ready ? 'Ready' : 'In lobby'),
      )
      return row
    }),
  )
}
const keymap = {
  ArrowRight: 'gas',
  KeyD: 'gas',
  ArrowLeft: 'back',
  KeyA: 'back',
  ArrowUp: 'up',
  KeyW: 'up',
  ArrowDown: 'down',
  KeyS: 'down',
  Space: 'turbo',
  ShiftLeft: 'turbo',
  ShiftRight: 'turbo',
}
function sendKeys(lane = 0) {
  if (!['countdown', 'race'].includes(state?.phase)) return
  const active = new Set([...held].map((k) => keymap[k]).concat([...pointers.values()]))
  send({
    type: 'keys',
    gas: active.has('gas'),
    nose: active.has('gas'),
    back: active.has('back'),
    turbo: active.has('turbo'),
    lane,
  })
}
const direction = (k) => (k === 'up' ? -1 : k === 'down' ? 1 : 0)
window.addEventListener('keydown', (e) => {
  if (!keymap[e.code] || !['race', 'countdown'].includes(state?.phase)) return
  e.preventDefault()
  if (e.repeat) return
  held.add(e.code)
  sendKeys(direction(keymap[e.code]))
})
window.addEventListener('keyup', (e) => {
  if (held.delete(e.code)) sendKeys()
})
for (const b of document.querySelectorAll('[data-key]')) {
  b.onpointerdown = (e) => {
    e.preventDefault()
    b.setPointerCapture(e.pointerId)
    pointers.set(e.pointerId, b.dataset.key)
    sendKeys(direction(b.dataset.key))
  }
  b.onlostpointercapture = (e) => {
    pointers.delete(e.pointerId)
    sendKeys()
  }
}
function clearKeys() {
  held.clear()
  pointers.clear()
  sendKeys()
}
window.addEventListener('blur', clearKeys)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) clearKeys()
})
setInterval(() => sendKeys(), 450)
function releaseView() {
  view?.dispose()
  view = null
  frames = []
  seen = -1
  countBeat = ''
  messageUntil = 0
  audio.frame(null)
}
function connect() {
  $('notice').hidden = true
  $('ready').disabled = true
  $('start').disabled = true
  $('connection').textContent = 'Connecting'
  ws = new WebSocket(
    (location.protocol === 'https:' ? 'wss://' : 'ws://') +
      location.host +
      '/arcade/socket?mode=neon',
  )
  ws.onmessage = (e) => receive(JSON.parse(e.data))
  ws.onclose = (e) => {
    releaseView()
    id = -1
    state = null
    clearKeys()
    $('results').hidden = true
    $('race').hidden = true
    $('lobby').hidden = false
    $('notice').hidden = false
    $('notice').firstElementChild.textContent =
      e.reason || 'Connection closed. Rejoin the starting grid when the host is available.'
    $('connection').textContent = 'Offline'
    $('connection').classList.add('off')
    $('ready').disabled = $('start').disabled = true
  }
}
function receive(s) {
  if (s.type === 'seat') {
    id = s.id
    $('connection').textContent = lan ? 'LAN online' : 'Solo'
    $('connection').classList.remove('off')
    return
  }
  const lobby = s.phase === 'lobby'
  const continuing = s.track === GENERATED && s.phase === 'countdown' && !$('results').hidden
  if (view && (lobby || s.round !== state?.round)) releaseView()
  state = s
  $('lobby').hidden = !lobby
  $('race').hidden = lobby
  $('results').hidden = s.phase !== 'results' && !continuing
  if (lobby) {
    clearKeys()
    lobbyUI(s)
    return
  }
  if (!view) {
    try {
      const course = s.track === GENERATED ? generateTrack(s.seed, s.round) : TRACKS[s.track]
      view = new RaceView($('scene'), course, s.bikes)
    } catch {
      const reason = 'WebGL 2 is required to render the race'
      if (lan) ws.close(1000, reason)
      else {
        soloRoom.reset()
        soloRoom.broadcast()
        $('notice').hidden = false
        $('notice').firstElementChild.textContent = reason
        $('retry').hidden = true
      }
      return
    }
    $('race-name').textContent = view.track.name
    $('progress').replaceChildren(
      ...s.bikes.map((b) => {
        const m = document.createElement('i')
        m.style.background = b.color
        return m
      }),
    )
  }
  frames.push({ at: performance.now(), bikes: s.bikes })
  if (frames.length > 7) frames.shift()
  const me = s.bikes[id],
    order = rank(s.bikes)
  $('place').textContent = ordinal[order.findIndex((b) => b.id === id)] + ' / 4'
  $('lap').textContent = 'LAP ' + me.lap + ' / 2'
  $('timer').textContent = clock(me.finish ?? Math.max(0, s.time))
  $('speed').textContent = Math.round(me.speed * 3.6)
  $('heat').style.width = me.heat + '%'
  $('heat').style.background = me.heat > 80 ? '#ff615f' : me.heat > 55 ? '#ffcd65' : '#b3f97a'
  $('heat').classList.toggle('hot', me.heat > 80)
  $('heat-label').textContent = me.lock ? 'OVERHEAT' : me.turbo ? 'TURBO · HEAT' : 'ENGINE HEAT'
  for (const b of s.bikes)
    $('progress').children[b.id].style.left = (b.x / (view.track.length * 2)) * 100 + '%'
  const beat = s.time < 0 ? String(Math.ceil(-s.time)) : s.time < 1 ? 'GO!' : ''
  if (beat !== countBeat && beat) audio.effect(beat === 'GO!' ? 'go' : 'count')
  countBeat = beat
  $('next-course').hidden = !continuing
  if (continuing) $('next-course').textContent = view.track.name + ' starts in ' + beat
  $('signal').textContent =
    s.phase === 'results' || continuing
      ? ''
      : beat ||
        (me.finish !== null ? 'FINISH!' : me.lock ? 'OVERHEAT' : me.crashed ? 'WIPEOUT!' : '')
  if (seen !== me.seq) {
    seen = me.seq
    audio.effect(me.event)
    $('event').textContent =
      {
        launch: '',
        clean: 'Clean landing +10%',
        hard: 'Hard landing',
        cool: 'Cooling −45',
        slick: 'Lost traction',
      }[me.event] || ''
    messageUntil = performance.now() + 950
  }
  if (performance.now() > messageUntil)
    $('event').textContent =
      s.phase === 'race' && s.deadline
        ? 'Race closes in ' + Math.max(0, Math.ceil(s.deadline - s.time)) + 's'
        : ''
  audio.frame(s.phase === 'race' && me.finish === null ? me : null)
  if (s.phase === 'results') {
    $('event').textContent = ''
    document.querySelector('#results tbody').replaceChildren(
      ...order.map((b, i) => {
        const row = document.createElement('tr')
        for (const v of [
          ordinal[i],
          s.riders[b.id].name,
          ...[0, 1].map((j) => (b.laps[j] === undefined ? '—' : clock(b.laps[j]))),
          b.finish === null ? 'DNF' : clock(b.finish),
        ])
          row.append(textNode('td', v))
        return row
      }),
    )
    $('again').hidden = s.track === GENERATED
    $('again').disabled = id !== s.host
    $('again').textContent = id === s.host ? 'Play again ↗' : 'Waiting for host'
  }
}
function clock(t) {
  return Math.floor(t / 60) + ':' + (t % 60).toFixed(2).padStart(5, '0')
}
function rank(bikes) {
  return [...bikes].sort(
    (a, b) => (a.finish ?? Infinity) - (b.finish ?? Infinity) || b.x - a.x || a.id - b.id,
  )
}
function frame(t) {
  requestAnimationFrame(frame)
  const dt = Math.max(0, Math.min(0.08, (t - lastFrame) / 1000))
  lastFrame = t
  soloRoom?.tick(dt)
  if (!view || !frames.length) return
  const target = t - 75
  const index = frames.findIndex((f) => f.at >= target)
  const a = frames[index < 0 ? frames.length - 1 : Math.max(0, index - 1)],
    b = frames[index < 0 ? frames.length - 1 : index]
  const alpha = b.at === a.at ? 1 : Math.min(1, Math.max(0, (target - a.at) / (b.at - a.at)))
  const bikes = b.bikes.map((next, i) => {
    const v = { ...next }
    for (const key of ['x', 'y', 'pitch', 'lane', 'speed', 'crashed'])
      v[key] = a.bikes[i][key] + (next[key] - a.bikes[i][key]) * alpha
    return v
  })
  view.draw(bikes, id, dt, t / 1000)
}
if (lan) connect()
// The renderer interpolates between snapshots while physics keeps advancing.
else localRider = soloRoom.enter((message) => receive(structuredClone(message)))
requestAnimationFrame(frame)
