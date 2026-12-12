import { isBuiltin } from 'node:module'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createArcadeHost } from '../server/host.js'

test('rankings reserve handles, verify rounds and keep tied best scores across restarts', { skip: !isBuiltin('node:sqlite') }, async (t) => {
  const dataDir = mkdtempSync(join(tmpdir(), 'rank-'))
  const server = () => createArcadeHost({ port: 0, hostname: '127.0.0.1', dataDir })
  let host = server()
  let url = await host.listen()
  t.after(async () => {
    await host.close()
    rmSync(dataDir, { recursive: true, force: true })
  })
  async function api(path, body, token = '', status = 200) {
    const res = await fetch(url + '/api/rankings/' + path, {
      method: body ? 'POST' : 'GET',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
      body: JSON.stringify(body),
    })
    assert.equal(res.status, status)
    if (res.ok) return res.json()
  }
  const claim = (name) => api('players', { name }, '', 201)
  const a = await claim('Fore')
  await api('players', { name: 'fore' }, '', 409)
  await api('players', { name: '<br>' }, '', 400)
  await api('custom/start', {}, a.token, 404)
  await api('stock/start', {}, '', 401)
  const b = await claim('Ace')
  for (const { token } of [a, b]) {
    const { ticket, winds } = await api('stock/start', {}, token)
    assert.equal(winds.length, 9)
    const finish = (shots, score, status) =>
      api('stock/finish', { ticket, shots, score }, token, status)
    await finish([], 9, 422)
    const shots = Array(108).fill({ club: 5, aim: 0, power: 0.001, timing: 0 })
    await finish(shots, 9, 422)
    const posted = await finish(shots, 108, 200)
    assert.equal(posted.rank, 1)
    assert.equal(posted.improved, true)
    assert.deepEqual(await finish(shots, 108, 200), posted)
  }
  await host.close()
  host = server()
  url = await host.listen()
  const board = await api('stock', undefined, a.token)
  assert.deepEqual(
    board.rows.map((r) => [r.rank, r.name, r.score]),
    [
      [1, 'Ace', 108],
      [1, 'Fore', 108],
    ],
  )
  assert.equal(board.personal.name, 'Fore')
  assert.deepEqual((await api('tideline')).rows, [])
})
