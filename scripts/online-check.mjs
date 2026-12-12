import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium } from 'playwright'
import { createArcadeHost } from '../server/host.js'

const dataDir = await mkdtemp(join(tmpdir(), 'astralinks-online-browser-'))
const options = { port: 0, hostname: '127.0.0.1', dataDir }
let host = createArcadeHost(options)
let browser
try {
  const url = await host.listen()
  const port = Number(new URL(url).port)
  browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    args: ['--enable-unsafe-swiftshader', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'],
  })
  const errors = []
  async function player(viewport, permissions = []) {
    const context = await browser.newContext({ viewport, permissions })
    // Keep software WebGL from saturating the runner when both pages are in play.
    await context.addInitScript(() => {
      window.requestAnimationFrame = callback => window.setTimeout(() => callback(performance.now()), 80)
      window.cancelAnimationFrame = id => window.clearTimeout(id)
    })
    const page = await context.newPage()
    const packets = []
    page.on('pageerror', error => errors.push(error.message))
    page.on('websocket', socket => socket.on('framereceived', frame => packets.push(JSON.parse(frame.payload))))
    page.setDefaultTimeout(18000)
    return { page, packets }
  }
  const owner = await player({ width: 800, height: 680 }, ['clipboard-read', 'clipboard-write'])
  const friend = await player({ width: 620, height: 680 })
  const click = (player, name) => player.page.getByRole('button', { name, exact: true }).click()
  const title = (player, name) => player.page.getByRole('heading', { name, exact: true }).waitFor()
  async function describe(player) {
    const states = player.packets.map(({ type, phase, reason }) => [type, phase, reason].filter(Boolean).join(':'))
    const dialog = await player.page.locator('#modalTitle').textContent()
    const ownership = await player.page.locator('#ownership').textContent()
    return `Dialog: ${dialog}. HUD: ${ownership}. Packets: ${states.join(', ')}`
  }
  async function ownership(player, text) {
    try {
      await player.page.locator('#ownership').filter({ hasText: text }).waitFor()
    } catch {
      assert.fail(`Expected ${text}. ${await describe(player)}`)
    }
  }
  async function packet(player, predicate) {
    for (let tries = 0; tries < 200; tries++) {
      const match = player.packets.find(predicate)
      if (match) return match
      await delay(50)
    }
    assert.fail(`Expected game state did not arrive. ${await describe(player)}`)
  }

  await owner.page.clock.install()
  await owner.page.goto(url + '/golf.html?course=stock')
  await click(owner, 'Play a friend')
  await click(owner, 'Create invite')
  await title(owner, 'Waiting on the tee')
  assert.match(await owner.page.locator('#modalHead').evaluate(head => getComputedStyle(head).backgroundImage), /stormbreak-cove/)
  const invite = await owner.page.getByRole('textbox', { name: 'Invite link' }).inputValue()
  assert.equal(new URL(invite).pathname, '/golf.html')
  assert.match(new URL(invite).hash, /^#invite=[a-f0-9]{64}$/)
  await click(owner, 'Copy invite link')
  await owner.page.getByText('Invite link copied.').waitFor()
  assert.equal(await owner.page.evaluate(() => navigator.clipboard.readText()), invite)

  await friend.page.goto(invite)
  await title(friend, 'You’re invited')
  await title(owner, 'Waiting on the tee')
  assert.equal(await friend.page.locator('#game').isVisible(), false)
  await click(friend, 'Join match')
  await ownership(owner, 'YOUR TURN · P1')
  await ownership(friend, 'WATCHING · P1')
  assert.equal(await friend.page.locator('#swing').isDisabled(), true)

  await owner.page.bringToFront()
  await owner.page.locator('#modal').waitFor({ state: 'hidden' })
  await owner.page.clock.pauseAt(new Date(Date.now() + 1500))
  const key = () => owner.page.keyboard.press('Space')
  await key()
  await owner.page.clock.fastForward(750)
  await key()
  await owner.page.clock.fastForward(500)
  await key()
  await owner.page.clock.fastForward(200)
  await owner.page.clock.resume()
  const accepted = await packet(owner, state => state.shot)
  assert.deepEqual((await packet(friend, state => state.shot)).shot, accepted.shot)
  await friend.page.reload({ waitUntil: 'domcontentloaded' })
  await ownership(friend, 'YOUR TURN · P2')
  await ownership(owner, 'WATCHING · P2')
  assert.equal(owner.packets.some(packet => packet.phase === 'offline'), true)

  await host.close()
  const reconnectIndex = friend.packets.length
  host = createArcadeHost({ ...options, port })
  await host.listen()
  const restored = await packet(friend, (state, index) => index >= reconnectIndex && state.phase === 'ready')
  await ownership(owner, 'WATCHING · P2')
  await ownership(friend, 'YOUR TURN · P2')
  await owner.page.locator('#modal').waitFor({ state: 'hidden' })
  await friend.page.locator('#modal').waitFor({ state: 'hidden' })
  assert.equal(await friend.page.locator('#swing').isEnabled(), true)
  assert.equal(restored.round.turn, 1)
  assert.equal(restored.round.players[0].strokes, accepted.round.players[0].strokes)
  assert.equal(restored.round.active, 1)

  await friend.page.locator('#exitGame').click()
  await click(friend, 'Leave round')
  await owner.page.getByText('The other player left the match.').waitFor()
  await friend.page.goto(invite)
  await click(friend, 'Join match')
  await friend.page.getByText('This invite has expired. Ask your friend for a new link.').waitFor()
  assert.deepEqual(errors, [])
  console.log('PASS private invite, explicit guest acceptance, timed swing, reload, restart, and leave')
} finally {
  await browser?.close()
  await host.close()
  await rm(dataDir, { recursive: true, force: true })
}
