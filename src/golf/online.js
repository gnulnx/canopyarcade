import './online.css'

const STORAGE_KEY = 'astralinks.private-seat'
const KICKER = 'PRIVATE MATCH'
const reconnectDelays = [700, 1400, 2800, 5000, 8000, 12000, 16000, 24000]
const secretPattern = /^[a-f\d]{64}$/

function token() {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
}

function paragraph(text) {
  return Object.assign(document.createElement('p'), { textContent: text })
}

function removeInvite() {
  const url = new URL(location.href)
  if (new URLSearchParams(url.hash.slice(1)).has('invite')) {
    url.hash = ''
    history.replaceState(history.state, '', url)
  }
}

function loadSeat() {
  try {
    const seat = JSON.parse(sessionStorage.getItem(STORAGE_KEY))
    if (typeof seat?.match === 'string' && secretPattern.test(seat.token)) return seat
  } catch {}
  return null
}

function saveSeat(seat) {
  try {
    if (seat) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(seat))
    else sessionStorage.removeItem(STORAGE_KEY)
  } catch {}
}

export function createOnline({ dialog, closeDialog, getCourse, connect, leave }) {
  let current = null
  let pending = null
  let joined = null
  let retryTimer
  let retryCount = 0
  let watchingInvites = false

  function show(key, title, content, actions, primary = true) {
    dialog(key, KICKER, title, content, actions)
    if (primary) document.querySelector('#modalActions button')?.classList.add('primary')
  }

  function clear() {
    clearTimeout(retryTimer)
    retryCount = 0
    current = null
    pending = null
    joined = null
    saveSeat(null)
    removeInvite()
  }

  function retry() {
    clearTimeout(retryTimer)
    if (current) connect({ private: 'resume', ...current })
    else if (pending) connect(pending)
  }

  function begin(action) {
    clearTimeout(retryTimer)
    current = null
    retryCount = 0
    pending = { ...action, token: token() }
    retry()
  }

  function open() {
    const course = getCourse()
    const details = document.createElement('div')
    details.className = 'online-round-details'
    const name = document.createElement('strong')
    name.textContent = course.practice ? course.holes[0].name + ' · Practice' : course.name
    details.append(name, paragraph(`${course.holes.length} ${course.holes.length === 1 ? 'hole' : 'holes'} · 2 players`))
    details.append(paragraph('Create a private link and send it to your friend.'))
    show('online-create', 'Play a friend', details, [
      ['Create invite', () => begin({ private: 'create', course })],
      ['Back', closeDialog],
    ])
  }

  function openInvite() {
    const params = new URLSearchParams(location.hash.slice(1))
    if (!params.has('invite')) return false
    const invite = params.get('invite')
    const cancel = () => { removeInvite(); closeDialog() }
    const content = paragraph(secretPattern.test(invite)
      ? 'Join your friend for a two-player round.'
      : 'Ask your friend for a new invite.')
    content.className = 'online-invitation'
    if (secretPattern.test(invite)) {
      show('online-invite-' + invite, 'You’re invited', content, [
        ['Join match', () => begin({ private: 'accept', invite })],
        ['Back to clubhouse', cancel],
      ])
    } else {
      show('online-invalid-invite', 'Invite link unavailable', content, [
        ['Back to clubhouse', cancel],
      ])
    }
    return true
  }

  function restore() {
    if (!watchingInvites) {
      window.addEventListener('hashchange', () => {
        if (current || pending || document.getElementById('lobby').hidden) return
        if (document.querySelector('dialog[open]:not(:has(.online-invitation))')) return
        openInvite()
      })
      watchingInvites = true
    }
    if (openInvite()) return true
    current = loadSeat()
    if (!current) return false
    retry()
    return true
  }

  function seat(packet) {
    clearTimeout(retryTimer)
    retryCount = 0
    pending = null
    joined = packet
    current = { match: packet.match, token: packet.token }
    saveSeat(current)
    removeInvite()
  }

  function waiting() {
    if (!joined?.invite) {
      show('online-waiting', 'Waiting on the tee', paragraph('The round starts when both players are connected.'), [
        ['Leave match', () => leave()],
      ], false)
      return
    }

    const wrap = document.createElement('div')
    wrap.className = 'online-invite-link'
    const label = document.createElement('label')
    label.htmlFor = 'private-invite-url'
    label.textContent = 'Invite link'
    const field = document.createElement('input')
    field.id = label.htmlFor
    field.readOnly = true
    field.spellcheck = false
    field.value = joined.invite
    field.onclick = () => field.select()
    const status = document.createElement('p')
    status.className = 'online-copy-status'
    status.role = 'status'
    const expires = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' })
      .format(joined.inviteExpiresAt)
    wrap.append(paragraph('Send this link to your friend. The round starts when they join.'),
      label, field, paragraph('Link expires at ' + expires + '.'), status)

    async function copy() {
      try {
        if (!navigator.clipboard) throw new Error('Clipboard unavailable')
        await navigator.clipboard.writeText(field.value)
        status.textContent = 'Invite link copied.'
      } catch {
        field.focus()
        field.select()
        field.setSelectionRange(0, field.value.length)
        if (document.execCommand?.('copy')) status.textContent = 'Invite link copied.'
        else status.textContent = 'Link selected. Copy it to share.'
      }
    }

    show('online-waiting', 'Waiting on the tee', wrap, [
      ['Copy invite link', copy],
      ['Leave match', () => leave()],
    ])
  }

  function disconnected() {
    clearTimeout(retryTimer)
    const delay = reconnectDelays[retryCount]
    if (delay !== undefined) {
      retryCount++
      retryTimer = setTimeout(retry, delay)
    }
    show('online-disconnected', 'Connection interrupted', paragraph(delay === undefined
      ? 'Select Reconnect to try again.' : 'Reconnecting to your match…'), [
      ['Reconnect', retry],
      ['Clubhouse', () => leave()],
    ])
  }

  function message(packet) {
    if (packet.type === 'full') return 'This invite has already been used.'
    if (packet.type === 'replaced') return 'Your seat was opened in another tab.'
    switch (packet.reason) {
      case 'invite': return 'This invite has expired. Ask your friend for a new link.'
      case 'expired': return 'This private match has expired.'
      case 'busy': return 'The host is at capacity. Try again shortly.'
      case 'invalid': return 'The host could not open this private match.'
      case 'unavailable': return 'The host could not save this private match.'
      case 'updated': return 'The game was updated. Reload to play again.'
      case 'left': return 'The other player left the match.'
      default: return 'The private match has ended.'
    }
  }

  return { open, restore, seat, waiting, clear, disconnected, message }
}
