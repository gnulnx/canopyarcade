import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { createArcadeHost } from '../server/host.js'

const host = createArcadeHost({ port: 0, hostname: '127.0.0.1' })
const url = process.env.GOLF_URL || (await host.listen()) + '/golf.html'
let browser
try {
  browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    args: ['--enable-unsafe-swiftshader'],
  })
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, hasTouch: true })
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  const key = (k) => page.keyboard.press(k)
  const label = (id) => page.locator('#' + id).textContent()
  const click = (id) => page.locator('#' + id).click()
  page.setDefaultTimeout(20000)
  await page.goto(new URL('/', url).href)
  await page.getByRole('link', { name: 'Play AstraLinks' }).click()
  await page.waitForURL('**/golf.html')
  assert.match(await page.title(), /AstraLinks/)
  await page.getByRole('heading', { name: 'AstraLinks' }).waitFor()
  assert.equal(await label('selectionName'), 'Tideline Links')
  assert.equal(await label('soloLabel'), 'Quick play')
  await key('ArrowDown')
  if (await page.locator('#playRanked').isVisible()) {
    assert.equal(await page.evaluate(() => document.activeElement.id), 'playRanked')
    await key('ArrowDown')
  }
  await key('ArrowDown')
  await key('Enter')
  await page.locator('#carousel').waitFor()
  await key('ArrowRight')
  await key('Enter')
  assert.equal(await label('selectionName'), 'Coastal Nine')
  await click('builder')
  await page.fill('#cname', 'Test Links')
  await click('save')
  assert.equal(await page.locator('#playRanked').isVisible(), false)
  await click('courses')
  assert.equal(await page.locator('#courseDots button').count(), 3)
  assert.equal(await label('courseTitle'), 'Test Links')
  await click('next')
  await click('poster')
  assert.equal(await label('selectionName'), 'Tideline Links')
  await click('routing')
  await key('Escape')
  await page.setViewportSize({ width: 390, height: 844 })
  await click('practice')
  assert.equal(await page.locator('#choices button').count(), 9)
  await page.locator('#choices button').nth(6).tap()
  assert.equal(await label('selectionName'), 'Breakwater')
  await click('solo')
  await page.locator('#game').waitFor()
  assert.match(await label('holeStats'), /07.*PRACTICE/)
  await click('exitGame')
  await page.locator('#modalActions button').last().click()
  assert.equal(await label('selectionName'), 'Breakwater')
  await page.goto(url + '?practice=home')
  assert.equal(await label('selectionName'), 'Home Sound')
  await page.click('header .arc')
  await page.waitForURL(new URL('/', url).href)
  assert.equal(await page.locator('a.poster').count(), 4)
  assert.deepEqual(errors, [])
  console.log('PASS golf lobby, carousel, builder save, touch practice, gameplay, return and deep link')
} finally {
  await browser?.close()
  await host.close()
}
