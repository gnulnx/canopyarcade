import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { createArcadeHost } from '../server/host.js'
import { tideline, coastalNine, blankHole } from '../src/golf/course.js'
import { newRound } from '../src/golf/round.js'

const host = createArcadeHost({ port: 0, hostname: '127.0.0.1' })
const url = await host.listen()
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({ viewport: { width: 1100, height: 760 } })
  page.setDefaultTimeout(5500)
  page.on('pageerror', (e) => console.error(e))
  let peer
  await page.routeWebSocket('**/arcade/socket?mode=golf', (ws) => {
    peer = ws
    ws.onMessage(() =>
      ws.send(JSON.stringify({ type: 'seat', seat: 0, course: tideline, match: 'test' })),
    )
  })
  await page.goto(url + '/golf.html?lan=1')
  async function card(course, scores, stage = 'card', seat = 0) {
    const round = newRound(course, scores.length)
    round.hole = scores[0].length - 1
    round.turn = scores.flat().reduce((a, b) => a + b)
    round.stage = stage
    round.players.forEach((p, i) => {
      p.scores = scores[i]
      p.done = true
      p.ball = course.holes[round.hole].pin
    })
    peer.send(JSON.stringify({ type: 'seat', seat, course, match: 'test' }))
    peer.send(JSON.stringify({ type: 'golf', phase: 'ready', round }))
    await page
      .locator('#modalTitle')
      .filter({ hasText: stage === 'finished' ? 'Round complete' : course.holes[round.hole].name })
      .waitFor()
    await page.evaluate(() => document.fonts.ready)
    assert.ok(await page.locator('#modal').evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
  }
  await card(tideline, [[6]])
  assert.equal(await page.locator('.card-total em').innerText(), '+3')
  await page.waitForTimeout(500)
  if (process.env.CARD_PREVIEW)
    await page.screenshot({ path: process.env.CARD_PREVIEW + '/astra-card.png' })
  await card(
    coastalNine,
    [
      [3, 4, 4, 3],
      [2, 3, 4, 5],
    ],
    'card',
    1,
  )
  assert.equal(await page.locator('#modalActions button').count(), 1)
  await page.setViewportSize({ width: 375, height: 730 })
  await card({ name: tideline.name, practice: 7, holes: [tideline.holes[6]] }, [[3]])
  assert.equal(await page.locator('th.played').innerText(), '7')
  if (process.env.CARD_PREVIEW)
    await page.screenshot({ path: process.env.CARD_PREVIEW + '/astra-practice.png' })
  const custom = {
    name: 'Custom Links',
    holes: Array.from({ length: 18 }, (_, i) => blankHole(i + 1)),
  }
  await card(custom, [Array(18).fill(3), Array(18).fill(5)], 'finished')
  assert.equal(await page.locator('.score-lines table').count(), 2)
  assert.equal(await page.locator('.card-summary strong').textContent(), 'Player 1 wins')
  if (process.env.CARD_PREVIEW)
    await page.screenshot({ path: process.env.CARD_PREVIEW + '/astra-long.png' })
  await page.setViewportSize({ width: 320, height: 568 })
  custom.name = 'W'.repeat(50)
  custom.holes[0].name = 'Long custom hole name on a very narrow phone'
  await card(custom, [[12], [10]])
  assert.equal(await page.locator('#modalTitle').textContent(), custom.holes[0].name)
  console.log('PASS scorecards')
} finally {
  await browser.close()
  await host.close()
}
