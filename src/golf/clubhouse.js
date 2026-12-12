import './clubhouse.css'
import { tideline, coastalNine, distance } from './course.js'
import { drawMap } from './map.js'

const $ = (id) => document.getElementById(id)
const number = (i) => String(i + 1).padStart(2, '0')
const yards = (h) => Math.round(distance(h.tee, h.pin))
function stats({ holes }) {
  const par = holes.reduce((a, h) => a + h.par, 0)
  const total = holes.reduce((a, h) => a + yards(h), 0)
  return [
    holes.length + (holes.length === 1 ? ' hole' : ' holes'),
    'Par ' + par,
    total.toLocaleString('en-US') + ' yd',
  ].join('   •   ')
}
// Add future courses here. A course without scenic hole art uses its yardage maps.
const catalog = [
  {
    id: 'tideline',
    course: tideline,
    art: '/art/stormbreak-cove.webp',
    preview: (h) => '/golf/holes/' + h.layout + '.webp',
  },
  { id: 'stock', course: coastalNine, art: '/art/tideline-links.webp' },
]
export function clubhouse(library, onSelect) {
  const chooser = $('chooser')
  const actions = Array.from(document.querySelectorAll('.arcade-list button'))
  let entries,
    selected,
    holeIndex,
    index,
    practice,
    active = 0
  const current = () => entries[selected]
  function restore() {
    const { course, art, preview } = current(),
      h = course.holes[holeIndex]
    $('selectionMode').textContent = h ? 'Practice   /   Hole ' + number(holeIndex) : 'Selected course'
    $('selectionName').textContent = h ? h.name : course.name
    $('details').textContent = h
      ? 'Par ' + h.par + '   •   ' + yards(h) + ' yd   •   ' + course.name
      : stats(course)
    $('vista').style.backgroundImage = 'url("' + (h && preview ? preview(h) : art) + '")'
    $('routing').hidden = course !== tideline
    $('playRanked').hidden = $('rankings').hidden || Boolean(h) ||
      (course !== tideline && course !== coastalNine)
    if (actions[active].hidden) highlight(0)
    $('soloLabel').textContent = h ? (h.layout === 'stormbreak' ? 'Play Stormbreak' : 'Practice solo') : 'Quick play'
    onSelect(h ? { name: course.name, practice: holeIndex + 1, holes: [h] } : course)
  }
  function load(id, layout) {
    entries = [
      ...catalog,
      ...library().map(({ id, course }) => ({ id, course, art: '/art/tideline-links.webp' })),
    ]
    selected = Math.max(
      0,
      entries.findIndex((e) => e.id === id),
    )
    holeIndex = layout ? tideline.holes.findIndex((h) => h.layout === layout) : -1
    restore()
  }
  function choose(i = -1) {
    selected = index
    holeIndex = i
    chooser.close()
    $('message').textContent = ''
    restore()
    highlight(0, true)
  }
  function showCourse(step) {
    const { course, art } = entries[index]
    $('poster').style.backgroundImage = 'url("' + art + '")'
    $('coursePosition').textContent = 'Course  ' + number(index) + ' / ' + number(entries.length - 1)
    $('courseTitle').textContent = course.name
    $('courseStats').textContent = stats(course)
    $('poster').setAttribute('aria-label', 'Select ' + course.name)
    $('courseDots').replaceChildren(
      ...entries.map(({ course, art }, i) => {
        const btn = document.createElement('button')
        btn.setAttribute('aria-label', course.name)
        btn.setAttribute('aria-current', String(i === index))
        const thumb = document.createElement('img'),
          label = document.createElement('span')
        thumb.src = art
        thumb.alt = ''
        label.textContent = course.name
        btn.append(thumb, label)
        btn.onclick = () => {
          const delta = i - index
          index = i
          showCourse(delta)
          $('poster').focus()
        }
        return btn
      }),
    )
    const rail = $('courseDots'),
      thumb = rail.children[index]
    rail.scrollLeft = thumb.offsetLeft - rail.offsetLeft - (rail.clientWidth - thumb.offsetWidth) / 2
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
      $('poster').animate(
        [
          { opacity: 0.6, transform: 'translateX(' + Math.sign(step) * 4 + '%) scale(.98)' },
          { opacity: 1, transform: 'scale(1)' },
        ],
        { duration: 200 },
      )
  }
  function showHoles() {
    const { course, preview } = entries[index]
    $('practiceName').textContent = course.name
    $('choices').replaceChildren(
      ...course.holes.map((h, i) => {
        const b = document.createElement('button')
        if (preview) b.style.backgroundImage = 'url("' + preview(h) + '")'
        else {
          const plan = document.createElement('canvas')
          plan.width = 155
          plan.height = 190
          drawMap(plan, h)
          b.append(plan)
        }
        const badge = document.createElement('span'),
          name = document.createElement('strong'),
          line = document.createElement('small')
        badge.textContent = number(i)
        name.textContent = h.name
        line.textContent = 'Par ' + h.par + '  •  ' + yards(h) + ' yd'
        b.append(badge, name, line)
        b.setAttribute('aria-pressed', String(index === selected && holeIndex === i))
        b.onclick = () => choose(i)
        return b
      }),
    )
  }
  function cycle(step) {
    index = (index + step + entries.length) % entries.length
    if (practice) showHoles()
    else showCourse(step)
  }
  function open(isPractice) {
    practice = isPractice
    index = selected
    $('chooseTitle').textContent = practice ? 'Practice' : 'Courses'
    $('carousel').hidden = practice
    $('practiceCourse').hidden = $('choices').hidden = !practice
    chooser.showModal()
    cycle(0)
    const tile = $('choices').children[Math.max(holeIndex, 0)]
    ;(practice ? tile : $('poster')).focus()
  }
  $('courses').onclick = () => open(false)
  $('practice').onclick = () => open(true)
  $('closeChoices').onclick = () => chooser.close()
  $('previous').onclick = $('prevCourse').onclick = () => cycle(-1)
  $('next').onclick = $('nextCourse').onclick = () => cycle(1)
  let swipe
  $('poster').onpointerdown = (e) => {
    swipe = e.clientX
    $('poster').setPointerCapture(e.pointerId)
  }
  $('poster').onpointerup = (e) => {
    if (Math.abs(e.clientX - swipe) > 42) cycle(e.clientX < swipe ? 1 : -1)
  }
  $('poster').onclick = (e) => {
    if (!e.detail || Math.abs(e.clientX - swipe) <= 42) choose()
  }
  chooser.onkeydown = (e) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return
    const tiles = Array.from($('choices').children)
    const i = tiles.indexOf(document.activeElement)
    const dx = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0
    if (practice && i >= 0) {
      const columns = getComputedStyle($('choices')).gridTemplateColumns.split(' ').length
      const delta = dx || (e.key === 'ArrowUp' ? -columns : columns)
      tiles[(i + delta + tiles.length) % tiles.length].focus()
    } else if (dx) {
      cycle(dx)
      if (!practice) $('poster').focus()
    }
    e.preventDefault()
  }
  function highlight(i, focus = false) {
    active = (i + actions.length) % actions.length
    actions.forEach((el, j) => el.classList.toggle('lit', active === j))
    if (focus) actions[active].focus({ preventScroll: true })
  }
  actions.forEach((btn, i) => {
    btn.onpointermove = btn.onfocus = () => highlight(i)
  })
  highlight(0)
  document.addEventListener('keydown', (e) => {
    if ($('lobby').hidden || document.querySelector('dialog[open]') || e.altKey || e.metaKey || e.ctrlKey)
      return
    if (e.key === 'Enter' && actions.includes(document.activeElement)) {
      e.preventDefault()
      if (!e.repeat) actions[active].click()
      return
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const step = e.key === 'ArrowDown' ? 1 : -1
      let next = active
      do next = (next + step + actions.length) % actions.length
      while (actions[next].hidden)
      highlight(next, true)
    } else if (e.key === 'Enter' && !e.repeat && document.activeElement === document.body) {
      e.preventDefault()
      actions[active].click()
    }
  })
  return { load, restore, current }
}
