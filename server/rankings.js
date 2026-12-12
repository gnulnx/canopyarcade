import { replay, handleError } from '../src/golf/verification.js'
import { Router, json } from 'express'
import { randomBytes, createHash } from 'node:crypto'
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { newRound, nextHole, takeShot, newWind } from '../src/golf/round.js'
import { tideline, coastalNine } from '../src/golf/course.js'
import { dailyHole } from '../src/golf/daily.js'

const courses = new Map([
  ['tideline', tideline],
  ['stock', coastalNine],
])
const secret = () => randomBytes(32).toString('hex')
const digest = (key) => createHash('sha256').update(key).digest('hex')
const week = 7 * 86400000

function transaction(db, fn) {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = fn()
    db.exec('COMMIT')
    return result
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}
function openDatabase(directory) {
  mkdirSync(directory, { recursive: true, mode: 0o700 })
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite')
  const db = new DatabaseSync(join(directory, 'clubhouse.sqlite'))
  db.exec(`
    PRAGMA busy_timeout = 3000;
    CREATE TABLE IF NOT EXISTS players(
      id INTEGER PRIMARY KEY, name TEXT UNIQUE COLLATE NOCASE, token TEXT UNIQUE, recovery TEXT UNIQUE
    );
    CREATE TABLE IF NOT EXISTS scores(
      board TEXT, player INTEGER REFERENCES players, score INTEGER, PRIMARY KEY(board,player)
    );
    CREATE INDEX IF NOT EXISTS best ON scores(board,score);
    CREATE TABLE IF NOT EXISTS rounds(
      board TEXT, player INTEGER REFERENCES players, updated INTEGER, game TEXT,
      PRIMARY KEY(board,player)
    );
  `)
  // Import only once. An old token must never become valid again after recovery.
  transaction(db, () => {
    if (db.prepare('PRAGMA user_version').get().user_version) return
    let legacy = []
    try {
      legacy = JSON.parse(readFileSync(join(directory, 'players.json'), 'utf8'))
    } catch (err) {
      if (err.code !== 'ENOENT') throw err
    }
    for (const p of legacy) {
      const { lastInsertRowid } = db
        .prepare('INSERT INTO players(name,token) VALUES(?,?)')
        .run(p.name, p.key)
      for (const [board, score] of Object.entries(p.best)) {
        if (courses.has(board))
          db.prepare('INSERT INTO scores VALUES(?,?,?)').run(board, lastInsertRowid, score)
      }
    }
    db.exec('PRAGMA user_version = 1')
  })
  return db
}

function writeLimit() {
  const buckets = new Map()
  let until = 0
  return (req, res, next) => {
    if (req.method !== 'POST') return next()
    if (Date.now() >= until) {
      buckets.clear()
      until = Date.now() + 60000
    }
    const identity = ['/players', '/recover'].includes(req.path.toLowerCase().replace(/\/$/, ''))
    const key = req.ip + (identity ? '/identity' : '/play')
    const count = (buckets.get(key) || 0) + 1
    buckets.set(key, count)
    if (count > (identity ? 10 : 120))
      return res.status(429).json({ error: 'Too many requests. Try again in a minute.' })
    next()
  }
}

export function rankings(directory, clock = Date.now) {
  const router = Router()
  const db = openDatabase(directory)
  router.close = () => db.close()
  const query = (sql) => db.prepare(sql)
  const best = (board, player) =>
    query(`SELECT p.name,s.score,
    1+(SELECT count(*) FROM scores WHERE board=s.board AND score<s.score) AS rank
    FROM scores s JOIN players p ON p.id=s.player WHERE s.board=? AND s.player=?`).get(
      board,
      player,
    )
  const gameFor = (board, player) => {
    const row = query('SELECT game FROM rounds WHERE board=? AND player=? AND updated>?').get(
      board,
      player,
      clock() - week,
    )
    return row && JSON.parse(row.game)
  }
  function save(board, player, game) {
    query('INSERT OR REPLACE INTO rounds VALUES(?,?,?,?)').run(
      board,
      player,
      clock(),
      JSON.stringify(game),
    )
  }
  function record(board, player, score) {
    const improved =
      query(`INSERT INTO scores VALUES(?,?,?)
      ON CONFLICT(board,player) DO UPDATE SET score=excluded.score WHERE excluded.score < scores.score`).run(
        board,
        player,
        score,
      ).changes > 0
    return { improved, ...best(board, player) }
  }
  router.use(
    (req, res, next) => {
      res.set('Cache-Control', 'no-store')
      if (req.method === 'POST' && !req.is('application/json')) return res.sendStatus(415)
      next()
    },
    writeLimit(),
    json({ limit: '32kb' }),
  )
  router.use((req, res, next) => {
    const token = digest(req.get('authorization')?.replace(/^Bearer /, '') || '')
    req.player = query('SELECT id,name FROM players WHERE token=?').get(token)
    next()
  })
  router.post('/players', (req, res) => {
    const name = req.body?.name
    const error = handleError(name)
    if (error) return res.status(400).json({ error })
    const token = secret()
    if (
      !query('INSERT OR IGNORE INTO players(name,token) VALUES(?,?)').run(name, digest(token))
        .changes
    )
      return res.status(409).json({ error: 'That nickname is taken. Try another.' })
    res.status(201).json({ token, name })
  })
  router.post('/backup', (req, res) => {
    if (!req.player) return res.sendStatus(401)
    const code = randomBytes(16).toString('hex')
    query('UPDATE players SET recovery=? WHERE id=?').run(digest(code), req.player.id)
    res.json({ code })
  })
  router.post('/recover', (req, res) => {
    const code = String(req.body?.code || '')
      .trim()
      .toLowerCase()
    const token = secret()
    const row = query(
      'UPDATE players SET token=?, recovery=NULL WHERE recovery=? RETURNING name',
    ).get(digest(token), digest(code))
    if (!row) return res.status(401).json({ error: 'Invalid or already used recovery code.' })
    res.json({ token, name: row.name })
  })
  router.param('id', (req, res, next, id) => {
    if (id === 'daily') req.daily = dailyHole(clock())
    else if (!courses.has(id)) return res.sendStatus(404)
    if (req.method === 'POST' && !req.player)
      return res.status(401).json({ error: 'Open rankings and sign in again.' })
    req.board = req.daily?.date || id
    next()
  })
  router.get('/:id', (req, res) => {
    const { board, player, daily } = req
    const rows = query(`SELECT name, score, rank() OVER (ORDER BY score) AS rank FROM scores
      JOIN players ON players.id=player WHERE board=? ORDER BY score,name LIMIT 50`).all(board)
    const personal = player && best(board, player.id)
    const active = daily && player && !personal && gameFor(board, player.id)
    res.json({ rows, personal, name: player?.name, date: daily?.date, active: Boolean(active) })
  })
  router.post('/:id/start', (req, res) => {
    const {
      board,
      daily,
      player,
      params: { id },
    } = req
    if (daily && req.body?.date !== board)
      return res.status(409).json({ error: 'A new Daily Hole is ready. Reopen the board.' })
    const game = transaction(db, () => {
      query('DELETE FROM rounds WHERE updated<?').run(clock() - week)
      const existing = daily && gameFor(board, player.id)
      if (existing) return existing
      const winds = daily ? [daily.wind] : courses.get(id).holes.map(newWind)
      const next = { id, ticket: secret(), winds }
      if (daily) {
        next.date = board
        next.round = { ...newRound(daily.course), wind: daily.wind }
      }
      save(board, player.id, next)
      return next
    })
    res.json(game)
  })
  const expired = (res) => res.status(409).json({ error: 'Round expired. Reopen the board.' })
  // A daily attempt advances one accepted swing at a time. Retries can only
  // replay the last acknowledgement, never replace an earlier swing.
  router.post('/:id/shot', (req, res) => {
    const { daily, board, player } = req
    if (!daily) return res.sendStatus(404)
    const { ticket, turn, input } = req.body || {}
    const response = transaction(db, () => {
      const game = gameFor(board, player.id)
      if (!game || game.ticket !== ticket) return
      if (game.round.turn === turn + 1 && game.last) return game
      if (game.result || turn !== game.round.turn || !Number.isFinite(input?.timing)) return
      const shot = takeShot(daily.course, game.round, input)
      if (!shot) return
      game.last = {
        aim: input.aim,
        club: input.club,
        power: input.power,
        timing: input.timing,
        spin: input.spin,
      }
      if (game.round.stage === 'card') {
        game.result = record(board, player.id, game.round.players[0].scores[0])
        nextHole(daily.course, game.round)
      }
      save(board, player.id, game)
      return game
    })
    if (!response) return expired(res)
    res.json(response)
  })
  router.post('/:id/finish', (req, res) => {
    const { board, player } = req
    const game = gameFor(board, player.id)
    if (!game || req.daily || game.ticket !== req.body?.ticket) return expired(res)
    if (game.result) return res.json(game.result)
    const score = replay(courses.get(board), game.winds, req.body.shots)
    if (!score || score !== req.body.score)
      return res.status(422).json({ error: 'Score could not be verified.' })
    transaction(db, () => {
      game.result = record(board, player.id, score)
      save(board, player.id, game)
    })
    res.json(game.result)
  })
  return router
}
