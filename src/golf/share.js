import { tideline, coastalNine } from './course.js'

const artFor = (hole) => tideline.holes.find((h) => h.layout === hole.layout)?.layout
const scoreText = (score, par) =>
  score === 1
    ? 'Hole in one'
    : (['Albatross', 'Eagle', 'Birdie', 'Par', 'Bogey', 'Double bogey'][score - par + 3] ??
      (score === par ? 'Even par' : (score > par ? '+' : '') + (score - par)))

// Leave the invitation fragment, player credentials and session state behind.
export function scoreLink(course, round, date, origin = location.origin) {
  const url = new URL('/golf.html', origin)
  const hole = course.holes[0]
  const layout = artFor(hole)
  if (date) url.searchParams.set('daily', date)
  else if (course.holes.length === 1 && layout) {
    url.searchParams.set('practice', layout)
    url.searchParams.set('wind', [round.wind.mph, round.wind.heading].join(','))
    url.searchParams.set('beat', round.players[0].scores[0])
  } else if (
    round.winds?.length === 9 &&
    [tideline, coastalNine].some((c) => c.name === course.name)
  ) {
    if (course.name === coastalNine.name) url.searchParams.set('course', 'stock')
    url.searchParams.set('wind', round.winds.map((w) => w.mph + ',' + w.heading).join('~'))
    url.searchParams.set(
      'beat',
      round.players[0].scores.reduce((a, b) => a + b, 0),
    )
  }
  return url.href
}
export function sharedWind(params, count = 1) {
  const raw = params.get('wind')
  if (!raw || raw.length > 300) return
  const winds = raw.split('~').map((pair) => {
    const [mph, heading] = pair.split(',').map(Number)
    return { mph, heading }
  })
  if (
    winds.length === count &&
    winds.every(
      ({ mph, heading }) =>
        Number.isInteger(mph) && mph >= 5 && mph <= 18 && heading >= 0 && heading <= Math.PI * 2,
    )
  )
    return winds
}
function drawCard(image, title, subtitle, score) {
  const canvas = document.createElement('canvas')
  canvas.width = 1200
  canvas.height = 630
  const ctx = canvas.getContext('2d')
  const scale = Math.max(1200 / image.width, 630 / image.height)
  const w = image.width * scale,
    h = image.height * scale
  ctx.drawImage(image, (1200 - w) / 2, (630 - h) / 2, w, h)
  const fade = ctx.createLinearGradient(0, 0, 980, 0)
  fade.addColorStop(0, '#032a32')
  fade.addColorStop(0.6, '#032a32b0')
  fade.addColorStop(1, '#032a3200')
  ctx.fillStyle = fade
  ctx.fillRect(0, 0, 1200, 630)
  ctx.fillStyle = '#ffcf63'
  ctx.fillRect(60, 65, 70, 7)
  ctx.font = 'italic 800 46px "Barlow Condensed"'
  ctx.fillText('ASTRALINKS   /   COASTAL GOLF', 60, 135)
  ctx.fillStyle = '#fff6d7'
  ctx.font = 'italic 800 98px "Barlow Condensed"'
  ctx.fillText(title.toUpperCase(), 58, 285, 1060)
  ctx.font = '34px "Space Mono"'
  ctx.fillText(subtitle, 62, 352, 1060)
  ctx.fillStyle = '#ffcf63'
  ctx.font = 'italic 800 92px "Barlow Condensed"'
  ctx.fillText(score.toUpperCase(), 60, 535, 1060)
  return canvas
}

export function addSharing(wrap, course, round, date) {
  const player = round.players[0]
  const total = player.scores.reduce((a, b) => a + b, 0)
  const par = course.holes.reduce((a, h) => a + h.par, 0)
  const single = course.holes.length === 1
  const title = single ? course.holes[0].name : course.name
  const subtitle =
    (date ? 'Daily Hole  /  ' + date : single ? '1 hole' : course.holes.length + ' holes') +
    '  ·  Par ' +
    par
  const result =
    total + ' ' + (total === 1 ? 'stroke' : 'strokes') + '  ·  ' + scoreText(total, par)
  const url = scoreLink(course, round, date, import.meta.env.VITE_SHARE_ORIGIN || location.origin)
  const text = '⛳ AstraLinks • ' + title + '\n' + subtitle + '\n' + result + '\nCan you beat me?'
  const toolbar = document.createElement('div')
  toolbar.className = 'share-actions'
  const button = (label, fn) => {
    const b = document.createElement('button')
    b.textContent = label
    b.onclick = fn
    toolbar.append(b)
  }
  const note = document.createElement('p')
  note.setAttribute('role', 'status')
  note.className = 'share-status'
  button(navigator.share ? 'Share score' : 'Copy score', async () => {
    try {
      if (navigator.share) await navigator.share({ title: 'AstraLinks', text, url })
      else {
        await navigator.clipboard.writeText(text + '\n' + url)
        note.textContent = 'Score and link copied.'
      }
    } catch (e) {
      if (e.name === 'AbortError') return
      const copy = document.createElement('textarea')
      copy.readOnly = true
      copy.value = text + '\n' + url
      copy.setAttribute('aria-label', 'Copy this score and link')
      note.replaceChildren(copy)
      copy.select()
    }
  })
  button('Save scorecard', async () => {
    try {
      const art = artFor(course.holes[round.hole])
      const image = new Image()
      image.src = art ? '/golf/holes/' + art + '.webp' : '/art/tideline-links.webp'
      await Promise.all([image.decode(), document.fonts.ready])
      const a = document.createElement('a')
      a.download = 'AstraLinks-' + (date || 'scorecard') + '.png'
      a.href = drawCard(image, title, subtitle, result).toDataURL('image/png')
      a.click()
    } catch {
      note.textContent = 'Could not save the card. Try sharing the score instead.'
    }
  })
  wrap.append(toolbar, note)
}
