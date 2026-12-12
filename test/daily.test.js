import { isBuiltin } from 'node:module'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import express from 'express'
import { once } from 'node:events'
import { rankings } from '../server/rankings.js'
import { dailyHole } from '../src/golf/daily.js'
import { sharedWind, scoreLink } from '../src/golf/share.js'

test('UTC schedule rotates through nine holes with consistent wind and validates shared conditions', () => {
  const start = Date.UTC(2026, 11, 12)
  const today = dailyHole(start)
  assert.equal(today.hole.layout, 'stormbreak')
  assert.deepEqual(today, dailyHole(start + 86399999))
  assert.equal(
    new Set(Array.from({ length: 9 }, (_, i) => dailyHole(start + 86400000 * i).index)).size,
    9,
  )
  assert.equal(sharedWind(new URLSearchParams('wind=200,NaN')), undefined)
  assert.deepEqual(sharedWind(new URLSearchParams('wind=8,1')), [{ mph: 8, heading: 1 }])
  const winds = Array.from({ length: 9 }, (_, i) => dailyHole(start + 86400000 * i).wind)
  const url = new URL(
    scoreLink(
      { name: 'Tideline Links', holes: Array(9).fill({}) },
      { winds, players: [{ scores: Array(9).fill(3) }] },
      null,
      'https://example.org',
    ),
  )
  assert.equal(url.pathname, '/golf.html')
  assert.deepEqual(sharedWind(url.searchParams, 9), winds)
  assert.equal(url.searchParams.get('beat'), '27')
})

test('Daily Hole persists each turn, restores an imported player and allows only one final score per UTC day', { skip: !isBuiltin('node:sqlite') }, async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'astra-board-'))
  let now = Date.UTC(2026, 11, 12, 23, 59)
  let token = 'old-test-player'
  const old = JSON.stringify([
    {
      name: 'Prior',
      key: createHash('sha256').update(token).digest('hex'),
      best: { tideline: 34 },
    },
  ])
  writeFileSync(join(dir, 'players.json'), old)
  let server, board
  async function boot() {
    const app = express()
    board = rankings(dir, () => now)
    app.use(board)
    server = app.listen(0, '127.0.0.1')
    await once(server, 'listening')
  }
  async function stop() {
    await new Promise((done) => server.close(done))
    board.close()
  }
  await boot()
  t.after(async () => {
    await stop()
    rmSync(dir, { recursive: true, force: true })
  })
  async function api(path, body, status = 200) {
    const r = await fetch('http://127.0.0.1:' + server.address().port + '/' + path, {
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      method: body ? 'POST' : 'GET',
      body: JSON.stringify(body),
    })
    assert.equal(r.status, status)
    return r.json()
  }
  assert.equal((await api('tideline')).personal.score, 34)
  const { date } = await api('daily')
  const first = await api('daily/start', { date })
  assert.equal(first.round.wind.mph, dailyHole(now).wind.mph)
  const input = { club: 5, aim: 0, power: 0.001, timing: 0 }
  const shot = (turn, override = input) =>
    api('daily/shot', { turn, ticket: first.ticket, input: override })
  const second = await shot(0)
  assert.deepEqual(await shot(0, { ...input, power: 1 }), second)
  await api('daily/finish', { ticket: first.ticket, score: 1 }, 409)
  await api('daily/shot', { ticket: first.ticket, turn: 3, input }, 409)
  const { code } = await api('backup', {})
  const recovered = await api('recover', { code })
  assert.equal((await api('daily')).name, undefined)
  await api('recover', { code }, 401)
  await stop()
  await boot()
  assert.equal((await api('daily')).name, undefined)
  token = recovered.token
  assert.equal((await api('tideline')).personal.score, 34)
  assert.deepEqual(await api('daily/start', { date }), second)
  for (let i = 1; i < 12; i++) await shot(i)
  const done = await api('daily/start', { date })
  assert.equal(done.result.score, 12)
  assert.equal((await api('daily')).rows.length, 1)
  assert.deepEqual(await shot(11), done)
  now += 60000
  await api('daily/start', { date }, 409)
  const day2 = await api('daily')
  assert.equal(day2.rows.length, 0)
  assert.notEqual((await api('daily/start', { date: day2.date })).ticket, first.ticket)
  assert.equal(readFileSync(join(dir, 'players.json'), 'utf8'), old)
})
