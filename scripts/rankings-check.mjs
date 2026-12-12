import { isBuiltin } from 'node:module'
import { chromium } from 'playwright'
import { createArcadeHost } from '../server/host.js'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
if (!isBuiltin('node:sqlite')) {
  console.log('SKIP rankings check requires built-in SQLite')
  process.exit(0)
}

const dataDir = mkdtempSync(join(tmpdir(), 'ranks-'))
const host = createArcadeHost({ port: 0, hostname: '127.0.0.1', dataDir })
const url = await host.listen()
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } })
  page.setDefaultTimeout(20000)
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  const snap = async (name) => {
    if (process.env.CARD_PREVIEW)
      await page.screenshot({ path: join(process.env.CARD_PREVIEW, name + '.png') })
  }
  await page.goto(url + '/golf.html', { waitUntil: 'networkidle' })
  await snap('rank-home')
  await page.click('#playRanked')
  await page.waitForSelector('#handle')
  assert.equal(await page.textContent('#boardTitle'), 'Tideline Links')
  assert.equal(await page.locator('#boardCourses').isVisible(), false)
  await page.click('#recover')
  assert.ok(await page.locator('#recoveryCode').isVisible())
  await page.click('#cancelCode')
  await page.click('#boardClose')
  await page.click('#rankings')
  await page.waitForSelector('#rankStart')
  assert.equal(await page.locator('#handle').isVisible(), false)
  await snap('rank-desktop')
  await page.setViewportSize({ width: 375, height: 740 })
  await page.click('#boardCourses button:last-child')
  await page.click('#rankStart')
  await page.waitForSelector('#handle')
  assert.equal(await page.textContent('#boardTitle'), 'Coastal Nine')
  assert.equal(await page.locator('#standings').isVisible(), false)
  assert.equal(await page.textContent('#rankStart'), 'Start ranked round')
  await snap('rank-phone')
  await page.fill('#handle', 'Captain_9')
  await page.click('#rankStart')
  await page.getByText('RANKED ROUND', { exact: true }).waitFor()
  assert.equal(await page.textContent('#courseLabel'), 'COASTAL NINE')
  await page.click('#exitGame')
  assert.match(await page.textContent('#modalBody'), /can’t be resumed/)
  assert.ok(await page.locator('#modal.club-dialog').isVisible())
  await page.keyboard.press('Escape')
  await page.locator('#modal').waitFor({ state: 'hidden' })
  await page.click('#exitGame')
  await page.locator('#modalActions button').last().click()
  await page.reload()
  await page.click('#rankings')
  await page.getByText(/Captain_9/).waitFor()
  await page.click('#boardClose')
  await page.click('#playRanked')
  await page.getByText('RANKED ROUND', { exact: true }).waitFor()
  assert.equal(await page.textContent('#courseLabel'), 'TIDELINE LINKS  /  MAINE')
  await page.click('#exitGame')
  await page.locator('#modalActions button').last().click()
  await page.click('#solo')
  await page.waitForSelector('#game')
  assert.equal(await page.textContent('#ownership'), 'SOLO ROUND')
  assert.deepEqual(errors, [])
  console.log('PASS ranked entry, browser identity, course choice and unranked solo')
} finally {
  await browser.close()
  await host.close()
  rmSync(dataDir, { recursive: true, force: true })
}
