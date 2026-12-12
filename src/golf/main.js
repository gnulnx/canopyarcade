import { createOnline } from './online.js'
import { dailyHole } from './daily.js'
import { addSharing, sharedWind } from './share.js'
import { savedSolo, saveSolo } from './progress.js'
import { rankings, postScore, dailyShot } from './rankings.js'
import { scorecard } from './scorecard.js'
import { clubhouse } from './clubhouse.js'
import { roundDisplay, clubPicker } from './display.js'
import { playbackFraction, CENTER, puttMeter, swingTiming, STRIKE_MS } from './swing.js'
import { createScene, HOLE_FLYOVER_MS } from './scene.js'
import { isCoastal } from './cove.js'
import { tideline, coastalNine, distance, lie, bearing } from './course.js'
import {
  clubs,
  newRound,
  takeShot,
  nextHole,
  sampleShot,
  setupShot,
  playingDistance,
  range,
  windAt,
} from './round.js'
import { makeEditor, library } from './editor.js'
import { yardageMap } from './map.js'
import { PROTOCOL_VERSION } from '../protocol.js'

const $ = (id) => document.getElementById(id),
  modal = $('modal')
const boardsEnabled = import.meta.env.VITE_RANKINGS
const lanEnabled = import.meta.env.VITE_LAN
const builderEnabled = import.meta.env.VITE_BUILDER
const params = new URLSearchParams(location.search)
let ranked = null,
  privateMatch = false,
  sharedWinds = null
$('rankings').hidden = !boardsEnabled
$('daily').hidden = !boardsEnabled
function refreshLobby() {
  const saved = savedSolo()
  $('resume').hidden = !saved
  if (saved)
    $('resume').textContent = 'Resume ' + saved.course.name + ' · Hole ' + (saved.round.hole + 1)
  $('dailyName').textContent = dailyHole().hole.name
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && screen === 'lobby') refreshLobby()
})
let course = tideline,
  round,
  scene,
  screen = 'lobby',
  aim = 0,
  club = 0,
  spin = 'none',
  flight = null,
  flyoverStart = null,
  loadedHole = -1,
  swingState = null,
  puttScale = null,
  suggestedPower = 1
let socket = null,
  seat = -1,
  match = '',
  phase = '',
  invite = '',
  frame = 0,
  lock = false,
  waitingForSettle = false
let dialogKey = '',
  audioContext
const chart = yardageMap($('radar'))
const display = roundDisplay($('game'), $('fullscreen'))
const bag = clubPicker($('club'), $('clubList'), clubs, chooseClub)
function chooseClub(index) {
  club = index
  if (club === 5) spin = 'none'
  updateControls()
  suggestPower()
  updateSwing()
  readout()
}
for (const id of ['stop', 'spin']) {
  $(id).onclick = () => {
    spin = spin === id ? 'none' : id
    updateControls()
  }
}
const sessionKey = 'canopy.golf.seat'
function storedToken() {
  try {
    return sessionStorage.getItem(sessionKey)
  } catch {
    return null
  }
}
function storeToken(value) {
  try {
    if (value) sessionStorage.setItem(sessionKey, value)
    else sessionStorage.removeItem(sessionKey)
  } catch {}
}
function sound(putt) {
  try {
    audioContext ??= new AudioContext()
    audioContext.resume().catch(() => {})
    const o = audioContext.createOscillator(),
      v = audioContext.createGain(),
      t = audioContext.currentTime
    o.type = 'triangle'
    o.frequency.setValueAtTime(putt ? 330 : 970, t)
    o.frequency.exponentialRampToValueAtTime(90, t + 0.08)
    v.gain.setValueAtTime(0.13, t)
    v.gain.exponentialRampToValueAtTime(0.001, t + 0.1)
    o.connect(v)
    v.connect(audioContext.destination)
    o.start(t)
    o.stop(t + 0.1)
  } catch {}
}
function switchScreen(s) {
  if (s !== 'game') {
    $('game').classList.remove('clean-view')
    display.exit()
    resetSwing()
  }
  screen = s
  for (const id of builderEnabled ? ['lobby', 'game', 'editor'] : ['lobby', 'game'])
    $(id).hidden = id !== s
}
let challengeTarget = null
const menu = clubhouse(builderEnabled ? library : () => [], (selection) => {
  course = selection
  challengeTarget = null
  sharedWinds = null
})
menu.load(
  params.get('course') === 'stock' && !params.get('practice') ? 'stock' : 'tideline',
  params.get('practice'),
)
sharedWinds = sharedWind(params, course.holes.length)
if (sharedWinds) {
  const target = Number(params.get('beat'))
  if (Number.isInteger(target) && target >= 1 && target <= 12 * course.holes.length) {
    challengeTarget = target
    $('selectionMode').textContent =
      'Challenge  /  Beat ' + target + (target === 1 ? ' stroke' : ' strokes')
    $('soloLabel').textContent = 'Play challenge'
  }
}
refreshLobby()
$('routing').onclick = () => $('routeCard').showModal()
function closeDialog() {
  if (modal.open) modal.close()
  dialogKey = ''
}
function dialog(key, kicker, title, content, actions) {
  stopFlyover()
  if (modal.open && dialogKey === key) return
  dialogKey = key
  modal.classList.remove('score-sheet')
  modal.classList.add('club-dialog')
  $('modalKicker').textContent = kicker
  $('modalTitle').textContent = title
  $('modalBody').replaceChildren(content)
  $('modalActions').replaceChildren()
  for (const [name, action] of actions) {
    const b = document.createElement('button')
    b.textContent = name
    b.onclick = action
    $('modalActions').append(b)
  }
  if (!modal.open) modal.showModal()
}
modal.oncancel = (e) => {
  e.preventDefault()
  if (dialogKey === 'exit') $('modalActions').firstElementChild.click()
}
const para = (text) => Object.assign(document.createElement('p'), { textContent: text })
function leave(message = '') {
  stopFlyover()
  const ws = socket
  socket = null
  if (ws?.readyState === 1) ws.send(JSON.stringify({ type: 'leave', match }))
  if (ws) ws.close()
  storeToken(null)
  if (privateMatch) online.clear()
  privateMatch = false
  cancelAnimationFrame(frame)
  frame = 0
  seat = -1
  match = ''
  round = null
  ranked = null
  spin = 'none'
  flight = null
  waitingForSettle = false
  lock = false
  phase = ''
  loadedHole = -1
  closeDialog()
  switchScreen('lobby')
  menu.restore()
  refreshLobby()
  $('message').textContent = message
  if (location.search) history.replaceState(null, '', location.pathname)
}
document.querySelector('header .arc').addEventListener('click', (event) => {
  if (!round && screen !== 'editor') return
  event.preventDefault()
  if (screen === 'editor') {
    $('back').click()
    if (screen === 'editor') return
    location.assign('/')
    return
  }
  confirmExit(true)
})
if (builderEnabled) {
  const openEditor = makeEditor(
    (id) => {
      menu.load(id)
      switchScreen('lobby')
      $('message').textContent = 'Course saved. Ready to tee off.'
    },
    () => switchScreen('lobby'),
  )
  $('builder').onclick = () => {
    const entry = menu.current()
    if (entry.course === tideline) openEditor(coastalNine)
    else openEditor(entry.course, entry.course === coastalNine ? '' : entry.id)
    switchScreen('editor')
  }
}
function playingSurface() {
  switchScreen('game')
  try {
    scene ??= createScene($('world'))
  } catch (e) {
    console.error(e)
    leave(
      'The 3D course needs WebGL 2. Enable browser hardware acceleration and reopen AstraLinks.',
    )
    return false
  }
  if (!frame) frame = requestAnimationFrame(animate)
  return true
}
const hole = () => course.holes[round.hole]
const player = () => round.players[round.active]
const canPreview = () =>
  !flight && !waitingForSettle && !lock && round?.stage === 'play' && (!socket || phase === 'ready')
const ownTurn = () => canPreview() && flyoverStart === null && (!socket || seat === round.active)
function updateControls() {
  $('game').classList.toggle('scouting', Boolean(round && flyoverStart !== null))
  $('game').classList.toggle('tracking', Boolean(round && flight))
  const canSwing = ownTurn()
  $('swing').disabled = !canSwing
  for (const id of ['club', 'left', 'right']) $(id).disabled = !canSwing || Boolean(swingState)
  for (const id of ['stop', 'spin']) {
    $(id).disabled = $('club').disabled || club === 5
    $(id).setAttribute('aria-pressed', String(spin === id))
  }
  if ($('club').disabled) bag.close()
  const flyoverButton = $('flyover')
  flyoverButton.disabled = !canPreview() || Boolean(swingState)
  flyoverButton.querySelector('span').textContent =
    flyoverStart === null ? 'Fly over hole' : 'End flyover'
}
function stopFlyover() {
  if (flyoverStart === null) return
  flyoverStart = null
  updateControls()
  if (document.activeElement === $('flyover') && ownTurn())
    $('swing').focus({ preventScroll: true })
}
function aimChange(degrees) {
  aim += (degrees * Math.PI) / 180
  readout()
}
function updateSwing(position = CENTER, shownPower = suggestedPower) {
  const phase = swingState?.phase ?? 'idle'
  const meter = $('swingMeter')
  if (meter.dataset.phase !== phase) {
    meter.dataset.phase = phase
    const [label, hint, action] = {
      idle: ['Swing timing', 'Tap / Space · Gold then green', 'Start swing'],
      power: ['Backswing', 'Set power at the gold tick', 'Set power'],
      strike: ['Downswing', 'Press at the green line', 'Strike ball'],
    }[phase]
    $('swingPhase').textContent = label
    $('swingHint').textContent = hint
    $('swing').querySelector('span').textContent = action
  }
  $('swingNeedle').style.left = position * 100 + '%'
  const percent = Math.round(shownPower * 100) + '%'
  $('powerVal').value = phase === 'idle' ? percent + ' suggested' : percent
}
function resetSwing(hint) {
  swingState = null
  updateSwing()
  if (hint) $('swingHint').textContent = hint
  updateControls()
}
function suggestPower() {
  const { ball } = player(),
    h = hole()
  const rise = scene.elevationAt(h.pin) - scene.elevationAt(ball)
  const yards = playingDistance(distance(ball, h.pin), rise, clubs[club])
  const full = range(h, ball, clubs[club])
  const puttYards = playingDistance(distance(ball, h.pin), rise, clubs[5])
  puttScale = puttMeter(puttYards, range(h, ball, clubs[5]))
  suggestedPower = club === 5 ? puttScale.suggested : Math.max(0.03, Math.min(1, yards / full))
  $('powerTarget').style.left = (CENTER + (1 - CENTER) * suggestedPower) * 100 + '%'
}
function readout() {
  const degrees = Math.round(((aim - bearing(player().ball, hole().pin)) * 180) / Math.PI)
  $('angle').value = ((degrees + 540) % 360) - 180 + '°'
  const wind = windAt(round)
  const compass = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
  const direction = compass[(Math.round((wind.heading * 4) / Math.PI) + 8) % 8]
  $('wind').textContent = wind.mph + ' mph toward ' + direction
  $('windArrow').style.transform = 'rotate(' + (wind.heading - aim) + 'rad)'
  if (!flight) {
    const ball = player().ball,
      h = hole()
    const ranges = clubs.map((c) => range(h, ball, c))
    ranges[5] *= puttScale.maximum
    bag.select(club, ranges)
    const yards = ranges[club]
    chart.aim(h, ball, aim, yards, club === 5)
    $('radar').setAttribute(
      'aria-label',
      club === 5
        ? 'Green with downhill arrows and straight putt line'
        : 'Full ' + clubs[club].name + ' line, ' + Math.round(yards) + ' yards without wind',
    )
  }
}
function refresh(reset = true) {
  if (!round) return
  const h = hole(),
    p = player(),
    d = distance(p.ball, h.pin)
  if (loadedHole !== round.hole) {
    stopFlyover()
    scene.setHole(h)
    loadedHole = round.hole
  }
  if (!canPreview()) stopFlyover()
  const rise = scene.elevationAt(h.pin) - scene.elevationAt(p.ball)
  if (reset && !flight) {
    ;({ aim, club } = setupShot(h, p.ball, rise))
    suggestPower()
    resetSwing()
  }
  readout()
  $('courseLabel').textContent = isCoastal(h)
    ? 'TIDELINE LINKS  /  MAINE'
    : course.name.toUpperCase()
  $('holeLabel').textContent = h.name
  $('holeStats').textContent =
    course.holes.length === 1 && Number.isInteger(course.practice)
      ? 'HOLE ' + String(course.practice).padStart(2, '0') + '  /  PRACTICE  ·  PAR ' + h.par
      : 'HOLE ' +
        String(round.hole + 1).padStart(2, '0') +
        ' / ' +
        String(course.holes.length).padStart(2, '0') +
        '   ·   PAR ' +
        h.par
  $('ownership').classList.toggle('solo', !socket && !ranked)
  $('ownership').textContent = flight
    ? 'BALL IN PLAY'
    : socket
      ? (seat === round.active ? 'YOUR TURN · ' : 'WATCHING · ') + 'P' + (round.active + 1)
      : ranked?.id === 'daily'
        ? 'DAILY HOLE'
        : ranked
          ? 'RANKED ROUND'
          : 'SOLO ROUND'
  $('shotStats').textContent = flight
    ? 'Following shot'
    : 'Stroke ' +
      (p.strokes + 1) +
      ' · ' +
      (d < 10 ? d.toFixed(1) : Math.round(d)) +
      ' yd · ' +
      lie(h, p.ball)
  const yardsUp = club === 5 ? Math.round(rise * 36) : Math.round(rise)
  $('elevation').textContent =
    flight || !yardsUp
      ? ''
      : Math.abs(yardsUp) + (club === 5 ? ' in ' : ' yd ') + (yardsUp > 0 ? 'uphill' : 'downhill')
  $('lastShot').textContent = flight ? '' : round.last
  if (!ownTurn() && swingState) resetSwing()
  updateControls()
}
function showCard() {
  const practice = course.practice && !socket && round.players.length === 1
  const daily = ranked?.id === 'daily'
  const done = round.stage === 'finished' || practice
  const { wrap, art } = scorecard(course, round)
  if (!done && socket && seat === 1) wrap.append(para('Player 1 advances the round.'))
  if (done && daily) {
    const info = para(
      ranked.result.name + '  ·  Daily rank #' + ranked.result.rank + '  ·  ' + ranked.date,
    )
    info.className = 'posted'
    wrap.append(info)
  } else if (done && ranked) {
    round.winds = ranked.winds
    postScore(wrap, ranked, round)
  }
  if (done && round.target) {
    const total = round.players[0].scores.reduce((a, b) => a + b, 0)
    const message =
      total < round.target ? 'Challenge won' : total === round.target ? 'Tied' : 'Try again'
    wrap.append(para(message + '  ·  Your score ' + total + '  /  Target ' + round.target))
  }
  if (done && round.players.length === 1)
    addSharing(wrap, course, round, daily ? ranked.date : null)
  const actions = done
    ? [['Clubhouse', () => leave()]]
    : socket && seat === 1
      ? []
      : [
          [
            round.hole === course.holes.length - 1 ? 'Finish round' : 'Next hole',
            () => {
              if (socket) {
                send({ type: 'next' })
                return
              }
              nextHole(course, round)
              if (ranked) round.wind = ranked.winds[round.hole]
              if (isSoloRound()) {
                round.winds[round.hole] ??= round.wind
                round.wind = round.winds[round.hole]
                saveSolo(course, round)
              }
              closeDialog()
              sync()
            },
          ],
        ]
  if (done && ranked) {
    const id = ranked.id
    actions.unshift([
      'Leaderboard',
      () => {
        leave()
        openBoard(id)
      },
    ])
  }
  if (practice) {
    actions.unshift([
      'Play again',
      () => {
        closeDialog()
        startSolo(null)
      },
    ])
    if (course.holes[0].layout)
      actions.splice(1, 0, [
        'Play nine',
        () => {
          closeDialog()
          menu.load('tideline')
          startSolo(null)
        },
      ])
  }
  if (done && daily)
    actions.splice(1, 0, [
      'Practice',
      () => {
        const challenge = dailyHole(Date.parse(ranked.date))
        leave()
        practiceDaily(challenge)
      },
    ])
  if (!done)
    actions.push([isSoloRound() ? 'Save & leave' : 'Leave round', isSoloRound() ? () => leave() : () => confirmExit()])
  dialog(
    'card' + round.turn + done,
    daily
      ? 'DAILY HOLE  /  ' + ranked.date
      : course.name + (course.practice ? '  /  Practice' : '  /  Scorecard'),
    done && !daily && !practice ? 'Round complete' : hole().name,
    wrap,
    actions,
  )
  modal.classList.replace('club-dialog', 'score-sheet')
  $('modalHead').style.setProperty('--scenery', 'url("' + art + '")')
  if (done || !socket || seat === 0) $('modalActions').firstElementChild.classList.add('primary')
}
function sync() {
  refresh()
  if (socket && phase === 'offline') {
    dialog(
      'offline',
      privateMatch ? 'PRIVATE MATCH' : 'LAN ROUND',
      'Connection paused',
      para('Waiting for the other player to reconnect.'),
      [['Leave round', () => leave()]],
    )
    return
  }
  if (!flight && !waitingForSettle && round.stage !== 'play') {
    showCard()
    return
  }
  if (!['exit', 'help', 'dailyError'].includes(dialogKey)) closeDialog()
}
function animate(now) {
  frame = 0
  if (screen !== 'game' || !round) return
  if (swingState?.input) {
    if (now >= swingState.contact) strike(swingState.input, now)
  } else if (swingState) {
    const timing = swingTiming(swingState, now)
    if (timing.expired) resetSwing('Timing window missed. Start again.')
    else if (!ownTurn() || modal.open) resetSwing()
    else updateSwing(timing.position, timing.pull ?? swingState.pull)
  }
  const shot = flight?.shot
  const elapsed = flight ? Math.max(0, now - flight.start) : -1
  let ball = player().ball,
    direction = aim,
    mode = 'aim',
    flyover = null,
    fraction = 0
  if (flight) {
    fraction = playbackFraction(shot, elapsed)
    ball = sampleShot(shot, fraction)
    chart.follow(hole(), shot, ball)
    direction = flight.shot.aim
    mode = 'flight'
    if (fraction >= 1) {
      flight = null
      sync()
    }
  } else if (flyoverStart !== null) {
    const progress = (now - flyoverStart) / HOLE_FLYOVER_MS
    if (progress >= 1) stopFlyover()
    else {
      mode = 'flyover'
      flyover = Math.max(0, progress)
    }
  }
  scene.render(ball, direction, now / 1000, {
    mode,
    wind: windAt(round),
    flyover,
    shot,
    fraction,
    club,
    swingState,
    elapsed,
  })
  frame = requestAnimationFrame(animate)
}
function send(data) {
  if (socket?.readyState !== 1 || !round) return
  socket.send(JSON.stringify({ ...data, turn: round.turn, match }))
}
$('help').onclick = () =>
  dialog(
    'help',
    'SHOT CONTROLS',
    'How to play',
    para(
      'Press F for full screen and H to hide or restore the controls. V toggles the flyover. ↑ ↓ change clubs and ← → aim. Select Stop to check the next shot or Spin to draw it back on short grass. Tap again to clear. The elevation readout compares the ball and pin. The gold line shows full club range from this lie in still air. Allow for wind, elevation and rollout. Arrows on the putting map point downhill. Aim high on the slope and watch your pace. Use Space or tap the swing button three times to start the backswing, set power, and strike at the green line. Early strikes pull left and late strikes push right. The gold tick marks suggested power. On putts, halfway back is the suggested pace unless the putter is at its limit. Read the break yourself.',
    ),
    [
      [
        'Back to round',
        () => {
          closeDialog()
          sync()
        },
      ],
    ],
  )
function swing() {
  if (!ownTurn() || modal.open || swingState?.input) return
  const now = performance.now()
  if (!swingState) {
    swingState = { phase: 'power', start: now, meter: club === 5 ? puttScale : null }
    updateControls()
    updateSwing(CENTER, 0)
    return
  }
  const timing = swingTiming(swingState, now)
  if (timing.expired) return resetSwing('Timing window missed. Start again.')
  if (swingState.phase === 'power') {
    const { meter } = swingState
    const pull = Math.max(0.01, timing.pull)
    const power = meter ? Math.max(0.001, timing.power) : pull
    swingState = { phase: 'strike', start: now, power, pull, meter }
    updateSwing(swingTiming(swingState, now).position, pull)
    return
  }
  const input = { type: 'swing', aim, club, spin, power: swingState.power, timing: timing.error }
  // Lock in the player's timing now, but start the shot and sound together
  // on the first rendered contact frame, including very early strikes.
  const release = 74 + Math.max(0, STRIKE_MS - (now - swingState.start)) * 0.32
  swingState = { ...swingState, input, release, contact: now + release }
}
function strike(input, now) {
  spin = 'none'
  resetSwing()
  sound(club === 5)
  if (socket) {
    lock = true
    send(input)
    refresh(false)
    return
  }
  if (ranked?.id === 'daily') {
    submitDaily(ranked, round.turn, input)
    return
  }
  const shot = takeShot(course, round, input)
  if (shot) {
    if (ranked) ranked.shots.push(input)
    else if (isSoloRound()) saveSolo(course, round)
    flight = { shot, start: now }
    refresh(false)
  }
}
async function submitDaily(game, turn, input) {
  lock = true
  updateControls()
  $('lastShot').textContent = 'Saving swing…'
  try {
    const saved = await dailyShot(game, turn, input)
    if (ranked !== game) return
    const shot = takeShot(course, round, saved.last)
    round = saved.round
    ranked = saved
    lock = false
    flight = { shot, start: performance.now() }
    refresh(false)
  } catch (error) {
    if (ranked !== game) return
    dialog('dailyError', 'DAILY HOLE', 'Swing not confirmed', para(error.message), [
      [
        'Retry',
        () => {
          closeDialog()
          submitDaily(game, turn, input)
        },
      ],
      ['Clubhouse', () => leave()],
    ])
  }
}
function practiceDaily(challenge) {
  menu.load('tideline', challenge.hole.layout)
  sharedWinds = [challenge.wind]
  startSolo(null)
}
const openBoard = rankings(
  menu,
  (game) => {
    if (game.id === 'daily') course = dailyHole(Date.parse(game.date)).course
    else menu.load(game.id)
    startSolo(game, game.round)
  },
  practiceDaily,
)

function isSoloRound() {
  return round && !ranked && !socket && !course.practice && round.players.length === 1
}
function exitText() {
  if (socket) return 'Leaving closes the round for both players.'
  if (ranked?.id === 'daily') return 'Resume from Daily Hole before midnight UTC.'
  if (ranked) return 'This ranked round can’t be resumed. Finish all nine holes to post your score.'
  if (course.practice) return 'You can restart this hole from Practice at any time.'
  if (isSoloRound() && !round.turn && savedSolo())
    return 'Your previous solo save is still available in the clubhouse.'
  if (isSoloRound() && saveSolo(course, round))
    return 'Your round is saved on this device. Choose Resume in the clubhouse to pick up here.'
  return 'This browser couldn’t save the round. Leaving will lose your progress.'
}
$('resume').onclick = () => {
  const saved = savedSolo()
  if (!saved) return refreshLobby()
  course = saved.course
  startSolo(null, saved.round)
}
$('solo').onclick = () => startSolo(null)
function startSolo(game, previous) {
  if (!playingSurface()) return
  ranked = game
  round = previous || newRound(course)
  if (ranked) round.wind = ranked.winds[round.hole]
  else if (!previous) {
    round.target = challengeTarget
    round.winds = sharedWinds || [round.wind]
    round.wind = round.winds[0]
  }
  loadedHole = -1
  sync()
}
$('left').onclick = () => aimChange(-1)
$('right').onclick = () => aimChange(1)
$('swing').onclick = swing
$('flyover').onclick = () => {
  if (flyoverStart !== null) {
    stopFlyover()
  } else if (canPreview() && !swingState && !modal.open) {
    flyoverStart = performance.now()
    updateControls()
  }
}
function confirmExit(toArcade = false) {
  const number = String(course.practice || round.hole + 1).padStart(2, '0')
  const label = ranked?.id === 'daily' ? 'Daily Hole' : 'Hole ' + number
  dialog('exit', label + '  /  ' + hole().name, toArcade ? 'Return to arcade?' : 'Return to clubhouse?', para(exitText()), [
    ['Keep playing', () => {
      closeDialog()
      sync()
    }],
    [toArcade ? 'Arcade' : socket ? 'Leave round' : 'Clubhouse', () => {
      leave()
      if (toArcade) location.assign('/')
    }],
  ])
  $('modalActions').firstElementChild.classList.add('primary')
}
$('exitGame').onclick = () => confirmExit()
document.addEventListener('keydown', (e) => {
  if (screen !== 'game' || modal.open) return
  if (e.key.toLowerCase() === 'v' && !e.ctrlKey && !e.metaKey && !e.altKey) {
    e.preventDefault()
    if (!e.repeat) $('flyover').click()
    return
  }
  if (!$('clubList').hidden) return
  if (e.key.toLowerCase() === 'h' && !e.ctrlKey && !e.metaKey && !e.altKey) {
    if (!e.repeat) $('game').classList.toggle('clean-view')
    return
  }
  if (e.key.toLowerCase() === 'f' && !e.ctrlKey && !e.metaKey && !e.altKey) {
    e.preventDefault()
    if (!e.repeat) display.change()
    return
  }
  if (e.key === 'Escape' && display.full() && !swingState && flyoverStart === null) {
    display.exit()
    return
  }
  if (e.key === 'Escape' && flyoverStart !== null) {
    e.preventDefault()
    stopFlyover()
    return
  }
  if (!ownTurn()) return
  const active = document.activeElement
  if (
    e.code === 'Space' &&
    active?.id !== 'flyover' &&
    !['SELECT', 'INPUT'].includes(active?.tagName)
  ) {
    e.preventDefault()
    if (!e.repeat) swing()
  } else if (e.key === 'Escape' && swingState) {
    resetSwing()
  } else if (!swingState && !['SELECT', 'INPUT'].includes(active?.tagName)) {
    if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && !e.altKey && !e.ctrlKey && !e.metaKey) {
      e.preventDefault()
      chooseClub(Math.max(0, Math.min(clubs.length - 1, club + (e.key === 'ArrowUp' ? -1 : 1))))
    }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault()
      aimChange(e.key === 'ArrowLeft' ? -1 : 1)
    }
  }
})
window.addEventListener('blur', () => {
  if (swingState) resetSwing()
})
const online =
  lanEnabled &&
  createOnline({
    dialog,
    closeDialog,
    getCourse: () => course,
    connect: (join) => connect(null, join),
    leave,
  })
function connect(token = storedToken(), privateJoin = null) {
  privateMatch = Boolean(privateJoin)
  phase = 'waiting'
  lock = false
  invite = ''
  loadedHole = -1
  dialog(
    'connect',
    privateMatch ? 'PRIVATE MATCH' : 'LAN ROUND',
    'Connecting…',
    para('Joining the round.'),
    [['Cancel', () => leave()]],
  )
  const ws = new WebSocket(
    (location.protocol === 'https:' ? 'wss:' : 'ws:') + '//' + location.host + '/arcade/socket?mode=golf',
  )
  socket = ws
  const handshake = privateMatch ? setTimeout(() => ws.close(), 10000) : null
  ws.onopen = () =>
    ws.send(
      JSON.stringify({
        type: 'join',
        protocol: PROTOCOL_VERSION,
        game: 'golf',
        ...(privateJoin || { token, course: token ? undefined : course }),
      }),
    )
  ws.onmessage = (e) => {
    if (socket !== ws) return
    const m = JSON.parse(e.data)
    if (m.type === 'seat') {
      clearTimeout(handshake)
      seat = m.seat
      match = m.match
      course = m.course
      invite = m.invite
      if (privateMatch) online.seat(m)
      else storeToken(m.token)
      return
    }
    if (m.type === 'ended' && m.reason === 'finished') {
      socket = null
      if (privateMatch) online.clear()
      storeToken(null)
      return
    }
    if (m.type === 'ended' || m.type === 'full' || m.type === 'replaced') {
      if (privateMatch) return leave(online.message(m))
      const msg =
        m.type === 'full'
          ? 'Both golf seats are occupied.'
          : m.type === 'replaced'
            ? 'Your seat was opened in another tab.'
            : m.reason === 'expired'
              ? 'Your reserved seat expired. Start a new round.'
              : 'The LAN round has ended.'
      leave(msg)
      return
    }
    if (m.type !== 'golf') return
    phase = m.phase
    lock = false
    if (!m.round) {
      if (privateMatch) return online.waiting()
      const wrap = document.createElement('div')
      wrap.append(para('Open this address on a second computer connected to the same network.'))
      const field = document.createElement('input')
      field.readOnly = true
      field.value = invite
      field.setAttribute('aria-label', 'LAN invite address')
      field.onclick = () => field.select()
      wrap.append(field)
      dialog('waiting', 'LAN ROUND', 'Waiting on the tee', wrap, [['Leave round', () => leave()]])
      return
    }
    if (!playingSurface()) return
    round = m.round
    waitingForSettle = Boolean(m.shot)
    flight = m.shot ? { shot: m.shot, start: performance.now() - m.elapsed } : null
    sync()
  }
  ws.onclose = () => {
    clearTimeout(handshake)
    if (socket !== ws) return
    socket = null
    flight = null
    waitingForSettle = false
    lock = true
    if (privateMatch) return online.disconnected()
    const saved = storedToken()
    dialog(
      'lost',
      'LAN ROUND',
      'Host disconnected',
      para('Check the AstraLinks host and your network connection.'),
      [
        ['Reconnect', () => connect(saved)],
        ['Clubhouse', () => leave()],
      ],
    )
  }
}
if (lanEnabled) $('lan').onclick = online.open
if (!(lanEnabled && online.restore())) {
  if (lanEnabled && (params.has('lan') || storedToken())) connect()
  else if (boardsEnabled && params.has('daily')) {
    const date = params.get('daily')
    if (
      /^\d{4}-\d{2}-\d{2}$/.test(date) &&
      Number.isFinite(Date.parse(date)) &&
      date < dailyHole().date
    ) {
      const archived = dailyHole(Date.parse(date))
      menu.load('tideline', archived.hole.layout)
      sharedWinds = [archived.wind]
      $('selectionMode').textContent = 'Daily practice  /  ' + date
    } else openBoard('daily')
  }
}
