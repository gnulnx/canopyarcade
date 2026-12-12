import { isBuiltin } from 'node:module'
import { chromium } from 'playwright'
import { createArcadeHost } from '../server/host.js'
import { mkdtempSync, rmSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'

if (!isBuiltin('node:sqlite')) {
  console.log('SKIP daily check requires built-in SQLite')
  process.exit(0)
}

const dataDir = mkdtempSync(join(tmpdir(), 'astra-daily-'))
const host = createArcadeHost({ port: 0, hostname: '127.0.0.1', dataDir })
const url = await host.listen()
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, hasTouch: true })
  page.setDefaultTimeout(30000)
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  const snap = async (name) => {
    if (process.env.CARD_PREVIEW) {
      mkdirSync(process.env.CARD_PREVIEW, { recursive: true })
      await page.screenshot({ path: join(process.env.CARD_PREVIEW, name + '.png') })
    }
  }
  const tap = (id) => page.locator('#' + id).tap()
  const leave = async () => {
    await tap('exitGame')
    await page.locator('#modalActions button').last().click()
  }
  await page.goto(url + '/golf.html', { waitUntil: 'networkidle' })
  await snap('home')
  await tap('daily')
  await page.locator('#handle').waitFor()
  assert.equal(await page.textContent('#rankStart'), 'Play today’s hole')
  await snap('daily')
  await page.setViewportSize({ width: 390, height: 844 })
  await snap('phone-board')
  await page.fill('#handle', 'Daily_Golfer')
  await tap('rankStart')
  await page.getByText('DAILY HOLE', { exact: true }).filter({ visible: true }).first().waitFor()
  await page.locator('#game').waitFor()
  const wind = await page.innerText('#wind')
  const swing = async () => {
    const request = page.waitForResponse((r) => r.url().endsWith('/daily/shot'))
    await page.evaluate(() => {
      for (let i = 0; i < 3; i++) document.querySelector('#swing').click()
    })
    const res = await request
    assert.equal(res.status(), 200)
    return res.json()
  }
  const game = await swing()
  assert.equal(game.round.turn, 1)
  await page.reload()
  await tap('daily')
  await page.getByRole('button', { name: 'Resume daily' }).click()
  await page.locator('#game').waitFor()
  assert.equal(await page.innerText('#wind'), wind)
  assert.match(
    await page.innerText('#shotStats'),
    new RegExp('Stroke ' + (game.round.players[0].strokes + 1)),
  )
  await leave()
  await tap('daily')
  await tap('backup')
  await page.locator('#recoveryCode[readonly]').waitFor()
  const code = await page.inputValue('#recoveryCode')
  assert.equal(code.length, 32)
  await page.evaluate(() => localStorage.removeItem('astralinks.player'))
  await page.reload()
  await tap('daily')
  await tap('recover')
  await page.fill('#recoveryCode', code)
  await tap('useCode')
  await page
    .getByText(/Daily_Golfer/)
    .first()
    .waitFor()
  // Play to the last stroke through the server, then check the result in the game.
  await page.evaluate(async (game) => {
    while (game.round.players[0].strokes < 11) {
      const response = await fetch('/api/rankings/daily/shot', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + localStorage.getItem('astralinks.player'),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          ticket: game.ticket,
          turn: game.round.turn,
          input: { aim: 0, club: 5, power: 0.001, timing: 0 },
        }),
      })
      if (!response.ok) throw Error('Unexpected daily setup failure')
      game = await response.json()
    }
  }, game)
  await tap('rankStart')
  await page.locator('#game').waitFor()
  assert.equal((await swing()).result.score, 12)
  await page.getByText(/Daily rank #1/).waitFor()
  await snap('daily-finish')
  await page.setViewportSize({ width: 320, height: 568 })
  assert.equal(await page.textContent('#modalActions .primary'), 'Leaderboard')
  assert.ok(await page.locator('#modalActions').evaluate((el) => el.scrollWidth <= el.clientWidth))
  await snap('daily-narrow')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save scorecard' }).click()
  const card = await download
  assert.match(card.suggestedFilename(), /\.png$/)
  if (process.env.CARD_PREVIEW) await card.saveAs(join(process.env.CARD_PREVIEW, 'shared.png'))
  await page.locator('#modalActions button').first().click()
  await page.locator('#myRank').waitFor()
  assert.equal(await page.locator('#rankStart').isVisible(), false)
  await tap('boardClose')
  await page.setViewportSize({ width: 320, height: 568 })
  await page.goto(url + '/golf.html?practice=stormbreak', { waitUntil: 'networkidle' })
  await snap('phone')
  await tap('solo')
  await page.waitForTimeout(1500)
  await snap('tee')
  await page.setViewportSize({ width: 667, height: 375 })
  await page.waitForTimeout(700)
  await snap('landscape')
  await leave()
  await page.goto(url + '/golf.html')
  await tap('solo')
  await page.locator('#game').waitFor()
  const firstWind = await page.innerText('#wind')
  await leave()
  await page.reload()
  await tap('resume')
  await page.locator('#game').waitFor()
  assert.equal(await page.innerText('#wind'), firstWind)
  assert.deepEqual(errors, [])
  console.log(
    'PASS daily swing, resume, profile restore, finish, PNG export, local save and resume',
  )
} finally {
  await browser.close()
  await host.close()
  rmSync(dataDir, { recursive: true, force: true })
}
