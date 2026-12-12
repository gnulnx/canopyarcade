import './scorecard.css'
import { distance, tideline } from './course.js'

const sum = (values) => values.reduce((a, b) => a + b, 0)
const relative = (n) => (n === 0 ? 'E' : n > 0 ? '+' + n : '−' + Math.abs(n))
const yards = (h) => Math.round(distance(h.tee, h.pin))
const number = (n) => String(n).padStart(2, '0')
function result(strokes, par) {
  if (strokes === 1) return 'Hole in one'
  const n = strokes - par
  return (
    ['Albatross', 'Eagle', 'Birdie', 'Par', 'Bogey', 'Double bogey', 'Triple bogey'][n + 3] ??
    relative(n)
  )
}

export function scorecard(course, round) {
  const { holes } = course
  const { players, hole, stage } = round
  const current = holes[hole]
  const practice = holes.length === 1 && Number.isInteger(course.practice)
  const done = stage === 'finished'
  const totals = players.map((p) => sum(p.scores))
  const par = sum(holes.slice(0, hole + 1).map((h) => h.par))
  const wrap = document.createElement('div')
  wrap.className = 'score-lines'
  const scenic = tideline.holes.find((h) => h.layout === current.layout)
  const art = scenic ? '/golf/holes/' + scenic.layout + '.webp' : '/art/tideline-links.webp'

  const summary = document.createElement('div')
  summary.className = 'card-summary'
  const label = document.createElement('span')
  label.textContent = done
    ? (practice ? 'Practice' : holes.length + (holes.length === 1 ? ' hole' : ' holes')) +
      '  ·  Par ' +
      par
    : 'Hole ' +
      number(practice ? course.practice : hole + 1) +
      '  ·  Par ' +
      current.par +
      '  ·  ' +
      yards(current) +
      ' yd'
  const outcome = document.createElement('strong')
  outcome.textContent =
    players.length === 1
      ? done
        ? totals[0] + (totals[0] === 1 ? ' stroke' : ' strokes')
        : result(players[0].scores[hole], current.par)
      : done
        ? totals[0] === totals[1]
          ? 'Match tied'
          : 'Player ' + (totals[0] < totals[1] ? 1 : 2) + ' wins'
        : players.map((player, i) => 'P' + (i + 1) + '  ' + player.scores[hole]).join('   /   ')
  summary.append(label, outcome)
  wrap.append(summary)

  for (let start = 0; start < holes.length; start += 9) {
    const group = holes.slice(start, start + 9)
    const table = document.createElement('table')
    table.setAttribute('aria-label', 'Scorecard · ' + course.name)
    function row(title, values, total) {
      const tr = table.insertRow()
      const heading = document.createElement('th')
      heading.scope = 'row'
      heading.textContent = title
      tr.append(heading)
      for (const [i, value] of [...values, total].entries()) {
        const cell = document.createElement(title === 'Hole' ? 'th' : 'td')
        if (title === 'Hole') cell.scope = 'col'
        if (i < group.length && start + i === hole) cell.className = 'played'
        if (value instanceof Node) cell.append(value)
        else cell.textContent = value ?? '–'
        tr.append(cell)
      }
    }
    const pars = group.map((h) => h.par)
    row(
      'Hole',
      group.map((_, i) => (practice ? course.practice : start + i + 1)),
      holes.length <= 9 ? 'Total' : start ? 'In' : 'Out',
    )
    row('Par', pars, sum(pars))
    players.forEach((p, index) => {
      const scores = p.scores.slice(start, start + group.length)
      const marks = group.map((h, i) => {
        const score = scores[i]
        if (!score) return
        const mark = document.createElement('span')
        mark.textContent = score
        mark.className = score < h.par ? 'under' : score > h.par ? 'over' : ''
        if (Math.abs(score - h.par) >= 2) mark.classList.add('double')
        mark.title = h.name + ' · ' + result(score, h.par)
        return mark
      })
      row(
        players.length === 1 ? 'Score' : 'P' + (index + 1),
        marks,
        scores.length ? sum(scores) : '–',
      )
    })
    wrap.append(table)
  }
  const footer = document.createElement('div')
  footer.className = 'card-total'
  const through = document.createElement('span')
  through.textContent = practice ? 'Practice' : done ? 'Final' : 'Thru ' + number(hole + 1)
  footer.append(through)
  totals.forEach((total, i) => {
    const item = document.createElement('b')
    const offset = document.createElement('em')
    item.textContent = (players.length > 1 ? 'P' + (i + 1) + '  ' : '') + total
    offset.textContent = relative(total - par)
    offset.title = 'Score relative to par'
    item.append(offset)
    footer.append(item)
  })
  wrap.append(footer)
  return { wrap, art }
}
