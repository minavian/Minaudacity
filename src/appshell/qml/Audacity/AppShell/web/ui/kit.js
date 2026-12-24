import { h, svg, effect, scope, animate, motion, engine, signal, untracked, spring, still, emitPage } from './core.js'

const layer = () => document.getElementById('layer')
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v))

// ---- icons, 20px grid, round 1.5 strokes
const ICONS = {
  mark: '<path d="M3 10v0M6.5 7v6M10 3.5v13M13.5 6.5v7M17 9v2"/>',
  stop: '<rect x="5" y="5" width="10" height="10" rx="2.5" class="solid"/>',
  start: '<path d="M5 5v10M15 5.6v8.8L8.5 10z"/>',
  end: '<path d="M15 5v10M5 5.6v8.8L11.5 10z"/>',
  loop: '<path d="M4 9.5V8.8A3.3 3.3 0 0 1 7.3 5.5H16M13.5 3 16 5.5 13.5 8M16 10.5v.7a3.3 3.3 0 0 1-3.3 3.3H4M6.5 17 4 14.5 6.500 12"/>',
  split: '<path d="M10 3v14M6.500 6.500H5A2 2 0 0 0 3 8.500v3a2 2 0 0 0 2 2h1.500M13.500 6.500H15a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2h-1.500"/>',
  gain: '<path d="M3 13.500c4 0 4-7 7-7s3 4 7 4"/><circle cx="10" cy="6.500" r="1.700"/>',
  spectral: '<path d="M4 16V9M7 16V5M10 16v-5M13 16V7M16 16v-3"/>',
  zoomIn: '<circle cx="9" cy="9" r="5.500"/><path d="m13.200 13.200 3.300 3.300M9 6.800v4.400M6.800 9h4.400"/>',
  zoomOut: '<circle cx="9" cy="9" r="5.500"/><path d="m13.200 13.200 3.300 3.300M6.800 9h4.400"/>',
  snap: '<path d="M5 3.500V10a5 5 0 0 0 10 0V3.500M5 7h2.600M12.400 7H15M7.600 3.500V10a2.400 2.400 0 0 0 4.800 0V3.500z"/>',
  mic: '<rect x="7.500" y="3" width="5" height="9" rx="2.500"/><path d="M4.500 9.800a5.500 5.500 0 0 0 11 0M10 15.300V17.500"/>',
  sliders: '<path d="M4 6h6M14 6h2M4 14h2M10 14h6"/><circle cx="12" cy="6" r="1.900"/><circle cx="8" cy="14" r="1.900"/>',
  undo: '<path d="M4.500 8H12a4 4 0 0 1 0 8H8M7.500 4.500 4 8l3.500 3.500"/>',
  redo: '<path d="M15.500 8H8a4 4 0 0 0 0 8h4M12.500 4.500 16 8l-3.500 3.500"/>',
  more: '<circle cx="5" cy="10" r="1.200" class="solid"/><circle cx="10" cy="10" r="1.200" class="solid"/><circle cx="15" cy="10" r="1.200" class="solid"/>',
  plus: '<path d="M10 4.500v11M4.500 10h11"/>',
  close: '<path d="m5.500 5.500 9 9M14.500 5.500l-9 9"/>',
  min: '<path d="M5 10h10"/>',
  max: '<rect x="5.200" y="5.200" width="9.600" height="9.600" rx="2.600"/>',
  restore: '<rect x="4.500" y="7" width="8.500" height="8.500" rx="2.400"/><path d="M7.500 4.500h5.600a2.400 2.400 0 0 1 2.400 2.400v5.600"/>',
  sun: '<circle cx="10" cy="10" r="3.200"/><path d="M10 3v1.200M10 15.800V17M3 10h1.200M15.800 10H17M5 5l.9.9M14.100 14.100l.9.9M15 5l-.9.9M5.900 14.100 5 15"/>',
  moon: '<path d="M16 11.700A6.300 6.300 0 0 1 8.300 4a6.300 6.300 0 1 0 7.700 7.700z"/>',
  check: '<path d="m4.500 10.500 3.600 3.600 7.400-8"/>',
  dot: '<circle cx="10" cy="10" r="2.200" class="solid"/>',
  down: '<path d="m5.500 8 4.500 4.500L14.500 8"/>',
  right: '<path d="m8 5.500 4.500 4.500L8 14.500"/>',
  search: '<circle cx="9" cy="9" r="5.500"/><path d="m13.200 13.200 3.300 3.300"/>',
  effects: '<path d="M3 10c1.500 0 1.500-5 3.500-5s2 10 4 10 2-7 3.500-7 1.200 2 3 2"/>',
  history: '<path d="M4 5v3.500h3.500M4.300 8.500a6.200 6.200 0 1 1-.4 3.200M10 6.800V10l2.300 1.600"/>',
  output: '<path d="M4 8v4h2.500l3.500 3V5L6.500 8zM13 7.500a3.500 3.500 0 0 1 0 5M15.300 5.200a6.700 6.700 0 0 1 0 9.600"/>',
  share: '<path d="M10 12.500V3.500M6.500 6.800 10 3.500l3.500 3.300M4.500 11.500V14A2.500 2.500 0 0 0 7 16.500h6a2.500 2.500 0 0 0 2.500-2.500v-2.500"/>',
  sound: '<path d="M3.500 8v4H6l3.500 3V5L6 8zM12.500 7.500a3.500 3.500 0 0 1 0 5M14.800 5.200a6.700 6.700 0 0 1 0 9.600"/>',
  muted: '<path d="M3.500 8v4H6l3.500 3V5L6 8zM13 8l4 4M17 8l-4 4"/>',
  ears: '<path d="M3.500 13v-2.500a6.500 6.500 0 0 1 13 0V13"/><rect x="3.500" y="11.500" width="3.200" height="5" rx="1.600"/><rect x="13.300" y="11.500" width="3.200" height="5" rx="1.600"/>',
  orb: '<circle cx="10" cy="10" r="6"/><circle cx="10" cy="10" r="2.200" class="solid"/>',
  folder: '<path d="M3.500 14.500v-9A1.500 1.500 0 0 1 5 4h2.800l1.700 2H15a1.500 1.500 0 0 1 1.500 1.500v7A1.500 1.500 0 0 1 15 16H5a1.500 1.500 0 0 1-1.500-1.500z"/>',
  metronome: '<path d="M7.500 3.500h5l2.500 13H5zM10 12l4.500-6.500"/>'
}
export const icon = (name, size = 20) => svg(ICONS[name] ?? ICONS.dot, size)

// ---- tooltip, waits a little the first time, then follows quickly
let tip = null
let tipTimer = 0
let tipWarm = 0
let pressed = null

function hideTip() {
  clearTimeout(tipTimer)
  if (!tip) return
  const el = tip
  tip = null
  tipWarm = performance.now()
  animate(el, [{ opacity: 1 }, { opacity: 0 }], motion.fast).finished.then(() => el.remove(), () => {})
}

function showTip(el, text, keys) {
  hideTip()
  tip = h('div.tip', { role: 'tooltip' }, text, keys ? h('b', keys) : null)
  layer().append(tip)
  const r = el.getBoundingClientRect()
  const t = tip.getBoundingClientRect()
  const above = r.top > innerHeight / 2
  tip.style.left = clamp(r.left + r.width / 2 - t.width / 2, 8, innerWidth - t.width - 8) + 'px'
  tip.style.top = (above ? r.top - t.height - 8 : r.bottom + 8) + 'px'
  animate(tip, [{ opacity: 0, transform: `translateY(${above ? 5 : -5}px) scale(.96)` }, { opacity: 1, transform: 'none' }])
}

document.addEventListener('pointerover', e => {
  const el = e.target.closest?.('[data-tip]')
  if (!el || e.buttons || el === pressed) return
  clearTimeout(tipTimer)
  const wait = performance.now() - tipWarm < 400 ? 40 : 520
  tipTimer = setTimeout(() => el.isConnected && showTip(el, el.dataset.tip, el.dataset.keys), wait)
  el.addEventListener('pointerleave', hideTip, { once: true })
})
document.addEventListener('pointerdown', e => {
  hideTip()
  // stays away until the pointer leaves, the icon swap would bring it back
  pressed = e.target.closest?.('[data-tip]') ?? null
  pressed?.addEventListener('pointerleave', () => { pressed = null }, { once: true })
}, true)
// a closing menu gives the focus back, no need to explain the button again
let hush = false
document.addEventListener('focusin', e => {
  const el = e.target.closest?.('[data-tip]')
  if (el?.matches(':focus-visible') && !hush) showTip(el, el.dataset.tip, el.dataset.keys)
  else hideTip()
})

// ---- the pill that glides from one thing to the next
export function glide(host, selector, extra = '') {
  const pill = h('div.glide' + extra, { 'aria-hidden': 'true' })
  host.prepend(pill)
  const to = el => {
    if (!el) { pill.classList.remove('on'); return }
    if (!pill.classList.contains('on')) pill.classList.remove('moving')
    pill.style.width = el.offsetWidth + 'px'
    pill.style.height = el.offsetHeight + 'px'
    pill.style.transform = `translate(${el.offsetLeft}px,${el.offsetTop}px)`
    pill.offsetWidth
    pill.classList.add('on', 'moving')
  }
  if (selector) {
    host.addEventListener('pointerover', e => { const el = e.target.closest(selector); if (el && host.contains(el)) to(el) })
    host.addEventListener('pointerleave', () => to(null))
  }
  return to
}

// ---- a short word whose letters roll over to the next one, up or down by where it stands
export function roll(get, order = () => 0) {
  const el = h('span.roll', { 'aria-hidden': 'true' })
  let had = null, stood = 0
  effect(() => {
    const now = get() ?? '', at = untracked(order)
    if (now === had) return
    const all = [...el.children].filter(b => !('gone' in b.dataset)), d = at < stood ? -1 : 1
    let same = 0
    while (had !== null && same < now.length && all[same]?.textContent === now[same]) same++
    all.slice(same).map(b => [b, b.offsetLeft]).forEach(([b, x], i) => {
      b.dataset.gone = ''
      b.style.left = x + 'px'
      animate(b, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translateY(${-.62 * d}em) rotate(${-7 * d}deg)` }], 170, { delay: i * 26, easing: 'cubic-bezier(.3,.2,.7,.9)', fill: 'both' }).finished.then(() => b.remove(), () => b.remove())
    })
    ;[...now].slice(same).forEach((c, i) => {
      const b = h('b', c)
      el.append(b)
      if (had !== null) animate(b, [{ opacity: 0, transform: `translateY(${.72 * d}em) rotate(${8 * d}deg)` }, { opacity: 1, transform: `translateY(${-.07 * d}em)`, offset: .62 }, { opacity: 1, transform: 'none' }], 460, { delay: 100 + i * 45, fill: 'backwards' })
    })
    had = now; stood = at
  })
  return el
}

// ---- the pull of a spring as a curve, so the browser can run it by itself at the full rate of the screen
const TIME = 520
const SPRING = (() => {
  const a = 14.4, b = 9.4, at = t => 1 - Math.exp(-a * t) * (Math.cos(b * t) + a / b * Math.sin(b * t))
  return `linear(${Array.from({ length: 41 }, (_, i) => i === 40 ? 1 : +at(i / 40 * TIME / 1000).toFixed(4)).join(',')})`
})()

// everything that changes at once goes the same way, up or down by what was just chosen
let way = 1, chosen = -1e9
export const headed = d => { if (d) { way = d < 0 ? -1 : 1; chosen = performance.now() } }
const wayOr = d => performance.now() - chosen < 900 ? way : d

// ---- words that roll over to the next ones, what is around them takes its new width along
let turning = 0
const wide = el => parseFloat(getComputedStyle(el).width)
export function words(get, { order = () => 0, around } = {}) {
  const el = h('span.swaps')
  let face = null, stood = 0
  effect(() => {
    const now = String(get() ?? ''), at = untracked(order), d = wayOr(at < stood ? -1 : 1)
    stood = at
    if (face?.textContent === now) return
    const old = face, moves = old && el.offsetWidth && !still.peek(), box = moves && around?.(), from = box ? wide(box) : 0
    face = h('b', now)
    if (!moves) return el.replaceChildren(face)
    const { opacity, transform } = getComputedStyle(old)
    old.style.width = wide(old) + 'px'
    old.dataset.gone = ''
    el.append(face)
    // one after the other, from the top down
    if (!turning) requestAnimationFrame(() => { turning = 0 })
    const wait = Math.min(turning++, 7) * 24
    const gone = () => old.remove()
    animate(old, [{ opacity, transform }, { opacity: 0, transform: `translateY(${-.6 * d}em)` }], 110, { delay: wait, easing: 'cubic-bezier(.3,0,.8,.7)', fill: 'both' }).finished.then(gone, gone)
    animate(face, [{ opacity: 0, transform: `translateY(${.8 * d}em)` }, { opacity: 1, offset: .4 }, { opacity: 1, transform: 'none' }], TIME, { delay: wait + 85, easing: SPRING, fill: 'backwards' })
    if (!box) return
    box.$wide?.cancel()
    const to = wide(box)
    if (Math.abs(to - from) < .5) return
    box.classList.add('flows')
    const run = box.$wide = animate(box, [{ width: from + 'px' }, { width: to + 'px' }], TIME, { delay: wait, easing: SPRING, fill: 'backwards' })
    const done = () => { if (box.$wide === run) { box.$wide = null; box.classList.remove('flows') } }
    run.finished.then(done, done)
  })
  return el
}

// ---- rows that come and go, the rest glides to its new place, on top of the glide it may still be in
const PIECES = '.items > :not(.glide), .part, .part > h2, .entry', HOLDS = '.part, .items > *'
const looks = new Map()
export function stir(el, change) {
  const root = el.isConnected && !still.peek() ? el.closest('.menu, .sheet > .body, .ask') : null
  if (!root) return change(null)
  let look = looks.get(root)
  if (!look) {
    looks.set(root, look = { tops: new Map(), top: root.getBoundingClientRect().top, height: root.offsetHeight })
    for (const p of root.querySelectorAll(PIECES)) { const r = p.getBoundingClientRect(); if (r.height && !p.$ghost) look.tops.set(p, r.top) }
    // all changes of one go are in by then, nothing was painted yet
    queueMicrotask(() => { looks.delete(root); if (root.isConnected) glideOn(root, look) })
  }
  change(look)
}

function glideOn(root, { tops, top, height }) {
  root.$tall?.cancel()
  root.$tall = null
  const all = [...root.querySelectorAll(PIECES)].filter(p => !p.$ghost).map(p => [p, p.getBoundingClientRect()]).filter(([, r]) => r.height)
  const lift = top - root.getBoundingClientRect().top, now = root.offsetHeight, by = new Map()
  let late = 0
  for (const [p, r] of all) {
    if (!tops.has(p)) {
      const d = wayOr(1)
      animate(p, [{ opacity: 0, transform: `translateY(${16 * d}px)` }, { opacity: 1, offset: .5 }, { opacity: 1, transform: 'none' }], TIME, { delay: 120 + late++ * 34, easing: SPRING, fill: 'backwards' })
      continue
    }
    const d = tops.get(p) - r.top - lift, rest = d - (by.get(p.parentElement.closest(HOLDS)) ?? 0)
    by.set(p, d)
    if (Math.abs(rest) > .3) animate(p, [{ transform: `translateY(${rest}px)` }, { transform: 'translateY(0)' }], TIME, { easing: SPRING, composite: 'add' })
  }
  if (now !== height && !root.matches('.body')) root.$tall = animate(root, [{ height: height + 'px' }, { height: now + 'px' }], TIME, { easing: SPRING })
}

// fades out where it stood, the others close up under it
export function goes(el, look, end) {
  const part = el.parentElement?.closest('.part'), at = look?.tops.get(el)
  if (at === undefined || !look.tops.has(part)) return end()
  Object.assign(el.style, { position: 'absolute', left: 0, right: 0, top: at - look.tops.get(part) - part.clientTop + 'px' })
  el.dataset.gone = ''
  el.inert = true
  const run = el.$ghost = animate(el, [{ opacity: 1 }, { opacity: 0, transform: `translateY(${-10 * wayOr(1)}px)` }], 150, { easing: 'cubic-bezier(.4,0,.9,.6)', fill: 'forwards' })
  run.finished.then(() => { comes(el); end() }, () => {})
}
export function comes(el) {
  if (!el.$ghost) return
  el.$ghost.cancel()
  el.$ghost = null
  el.inert = false
  delete el.dataset.gone
  Object.assign(el.style, { position: '', left: '', right: '', top: '' })
}

// ---- a digit that turns over to the next one, too quick for the eye it only changes
export function turn(cell, c, up = true) {
  const now = performance.now(), since = now - (cell.$turned ?? -1e9)
  let face = cell.$face
  if (!face) { face = cell.$face = h('i', cell.textContent); cell.replaceChildren(face) }
  if (face.textContent === c) return
  cell.$turned = now
  if (since < 85 || still.peek() || !cell.isConnected) { face.textContent = c; return }
  const old = face, d = up ? 1 : -1, time = since < 240 ? 95 : 300
  for (const x of cell.querySelectorAll('[data-gone]')) x.remove()
  old.dataset.gone = ''
  cell.$face = face = h('i', c)
  cell.append(face)
  animate(old, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translateY(${-.42 * d}em)` }], time * .45, { easing: 'linear', fill: 'both' }).finished.then(() => old.remove(), () => old.remove())
  animate(face, time < 100 ? [{ opacity: .1, transform: `translateY(${.6 * d}em)` }, { opacity: 1, transform: 'none' }]
    : [{ opacity: 0, transform: `translateY(${.5 * d}em)` }, { opacity: 0, transform: `translateY(${.36 * d}em)`, offset: .14 }, { opacity: 1, transform: `translateY(${-.05 * d}em)`, offset: .66 }, { opacity: 1, transform: 'none' }], time, time < 100 ? { easing: 'linear' } : {})
}

// ---- a card that grows out of a ball and goes back into one, it keeps its speed when it turns around
export function bloom(el, from) {
  const own = getComputedStyle(el).backgroundColor, round = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 22
  let r, tint = from.tint ?? own, d = from.d, landed = null, goal = null
  const measure = () => { el.style.transform = 'none'; r = el.getBoundingClientRect() }
  measure()
  const rest = () => { for (const p of ['transform', 'clipPath', 'backgroundColor', 'borderRadius', 'willChange']) el.style[p] = '' }
  const along = (mid, size, full) => { if (size >= full) return [mid - full / 2, 0]; const at = mid - size / 2, move = Math.min(0, at) + Math.max(0, at + size - full); return [move, at - move] }
  const s = spring({ x: from.x, y: from.y, w: d, h: d }, draw)
  function draw(n) {
    const W = r.width, H = r.height, w = Math.max(4, n.w), t = Math.max(4, n.h)
    const p = clamp((w - d) / (W - d || 1), 0, 1), corner = Math.min(w, t) / 2 * (1 - p) + round * p
    // what is inside stays where it will be, the card only shows more of it, and moves when that isn't enough
    const [mx, left] = along(n.x - r.left, w, W), [my, top] = along(n.y - r.top, t, H)
    el.style.transform = `translate(${mx}px,${my}px) scale(${Math.max(1, w / W)},${Math.max(1, t / H)})`
    el.style.clipPath = `inset(${top}px ${Math.max(0, W - w - left)}px ${Math.max(0, H - t - top)}px ${left}px round ${corner}px)`
    el.style.backgroundColor = `color-mix(in srgb, ${own} ${Math.min(100, p * 170)}%, ${tint})`
    // its own corners would bite into the ball
    el.style.borderRadius = '0'
    if (landed && Math.hypot(n.x - goal.x, n.y - goal.y) < 1.5 && Math.abs(w - d) < 2 && Math.abs(t - d) < 2) { const f = landed; landed = null; f() }
  }
  el.style.willChange = 'transform, clip-path'
  draw(s.now)
  s.speed.x = from.vx ?? 0
  s.speed.y = from.vy ?? 0
  // sideways first, the height follows
  s.to({ x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }, { k: { all: 230, w: 290, h: 215 }, c: { all: 25, w: 25, h: 22 }, then: rest })
  return {
    back(spot, gone, pinned = false) {
      const to = spot(), fresh = { ...s.now }, resting = el.style.clipPath === ''
      if (resting) { measure(); Object.assign(fresh, { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }); s.set(fresh) }
      d = to.d
      tint = to.tint ?? getComputedStyle(document.documentElement).getPropertyValue('--ball')
      for (const x of el.children) animate(x, [{ opacity: 1 }, { opacity: 0 }], 110, { fill: 'forwards' })
      goal = to
      const end = () => { s.stop(); gone({ x: s.speed.x, y: s.speed.y }) }
      landed = () => queueMicrotask(end)
      // gets small first, so it never hangs over the edge of the window, pinned it only folds into its corner
      s.to({ x: to.x, y: to.y, w: d, h: d }, pinned ? { k: 400, c: 37 } : { k: { all: 270, w: 560, h: 520 }, c: { all: 28, w: 45, h: 44 } })
    }
  }
}

// ---- empty places that take the window along
// app-region would do this too, but it makes a native window per button and floods the engine when they move
export function movesWindow(el, where = () => true, big = where) {
  const empty = e => e.button === 0 && !e.target.closest('button,input,a,[role]:not([role=dialog])')
  let grab = null
  el.addEventListener('pointerdown', e => { if (empty(e) && where(e)) { grab = [e.clientX, e.clientY]; el.setPointerCapture(e.pointerId) } })
  el.addEventListener('pointermove', e => {
    if (!grab || !(e.buttons & 1) || Math.hypot(e.clientX - grab[0], e.clientY - grab[1]) < 4) return
    grab = null
    el.releasePointerCapture(e.pointerId)
    emitPage('window.drag')
  })
  el.addEventListener('pointerup', () => { grab = null })
  el.addEventListener('dblclick', e => { if (empty(e) && big(e)) emitPage('window.maximize') })
}

// ---- popups
const open = []

export function closePopups(from = 0) {
  for (const p of open.splice(from)) p.close()
}
export const popupOpen = () => open.length > 0
// a list opened from inside a popup goes on top of it
export const levelOf = el => open.findLastIndex(p => p.el.contains(el)) + 1

document.addEventListener('pointerdown', e => {
  if (!open.length) return
  const at = open.findLastIndex(p => p.el.contains(e.target))
  if (at >= 0) {
    const next = open[at + 1]?.anchor
    closePopups(at + 1)
    // the list of a field in here, the field itself only closes it
    if (next?.matches?.('[aria-haspopup=listbox]') && next.contains(e.target)) { e.stopPropagation(); e.preventDefault(); swallow = next }
    return
  }
  const anchor = open[0].anchor
  closePopups()
  // same button again only closes it
  if (anchor && anchor.contains?.(e.target)) { e.stopPropagation(); e.preventDefault(); swallow = anchor }
}, true)
// menus do this themselves, the other boxes had no way out by key
document.addEventListener('keydown', e => { if (e.key === 'Escape' && open.length) { e.preventDefault(); e.stopPropagation(); closePopups(open.length - 1) } })
let swallow = null
document.addEventListener('click', e => { if (swallow?.contains(e.target)) { e.stopPropagation(); e.preventDefault() } swallow = null }, true)
// one that opens windows of its own stays when they take over
addEventListener('blur', () => closePopups(open.findLastIndex(p => p.keep) + 1))
addEventListener('resize', () => closePopups())

function place(el, at, side, from) {
  const w = el.offsetWidth, t = el.offsetHeight
  let x, y, origin
  if (side === 'beside') {
    // a gap keeps the two apart, they have the same tone
    const card = from?.getBoundingClientRect() ?? at, left = card.left - w - 5
    // goes on the way the one before went, so it doesn't land on the first
    const right = card.right + w + 10 < innerWidth && !(from?.dataset.way === 'left' && left >= 10)
    x = right ? card.right + 5 : Math.max(10, left)
    el.dataset.way = right ? 'right' : 'left'
    y = clamp(at.top - 7, 10, innerHeight - t - 10)
    origin = `${right ? 0 : 100}% ${at.top - y + 16}px`
  } else if (at.width === undefined) {
    x = clamp(at.x, 10, innerWidth - w - 10)
    y = at.y + t + 10 > innerHeight ? Math.max(10, at.y - t) : at.y
    origin = `${at.x - x}px ${at.y - y}px`
  } else {
    const below = at.bottom + t + 16 < innerHeight || at.top < innerHeight / 3
    x = clamp(side === 'end' ? at.right - w : side === 'middle' ? at.left + at.width / 2 - w / 2 : at.left, 10, innerWidth - w - 10)
    y = below ? at.bottom + 7 : Math.max(10, at.top - t - 9)
    // a long list ends inside the window and scrolls
    if (below && y + t > innerHeight - 10) el.style.maxHeight = innerHeight - y - 10 + 'px'
    origin = `${at.left + at.width / 2 - x}px ${below ? 0 : 100}%`
  }
  el.style.left = x + 'px'
  el.style.top = y + 'px'
  el.style.transformOrigin = origin
}

export function popup(el, at, { side = 'start', onclose, dispose, level = 0, enter, leave, keep = false } = {}) {
  closePopups(level)
  hideTip()
  const back = document.activeElement
  const anchor = at.nodeType ? at : null
  layer().append(el)
  if (!enter) place(el, anchor ? at.getBoundingClientRect() : at, side, anchor?.closest('.menu'))
  const mine = side === 'beside' && { l: el.offsetLeft, r: el.offsetLeft + el.offsetWidth }
  const covered = mine ? open.map(p => p.el).filter(m => m.offsetLeft < mine.r && m.offsetLeft + m.offsetWidth > mine.l) : []
  for (const m of covered) m.classList.add('under')
  enter ? enter(el) : animate(el, [{ opacity: 0, transform: `scale(.94) translateY(${side === 'beside' ? 0 : -4}px)` }, { opacity: 1, transform: 'none' }])
  const p = {
    el, anchor, keep,
    close() {
      // a field still being typed in hands its value over first
      const inside = el.contains(document.activeElement)
      if (keep && inside) document.activeElement.blur()
      dispose?.()
      onclose?.()
      el.style.pointerEvents = 'none'
      el.dataset.gone = ''
      for (const m of covered) m.classList.remove('under')
      if (leave) leave(el, () => el.remove())
      else animate(el, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.97)' }], motion.fast, { easing: motion.out }).finished.then(() => el.remove(), () => el.remove())
      if (inside) { hush = true; back?.focus?.({ preventScroll: true }); hush = false }
    }
  }
  open.push(p)
  return p
}

const keyNames = { Return: '↵', Left: '←', Right: '→', Up: '↑', Down: '↓' }
export const prettyKeys = s => (s || '').split(/[;,] ?/)[0].replace(/\b(Return|Left|Right|Up|Down)\b/g, k => keyNames[k])

// marks the engine doesn't know, by action id
export const also = {}

// the engine says checked on some items that can't be, those get no mark
const ticked = i => i?.checkable !== false && i?.checked

// items: engine menu items, or plain { title, run, checked, enabled, subitems }, '-' is a line
export function menu(items, at, { side, pick, level = 0, base = level, onclose, focusFirst = false, arrows, cls = '', enter, leave, keep } = {}) {
  let child = null
  let timer = 0
  const s = scope(() => {
    const list = h('div.items')
    const marks = untracked(() => [...items].some(i => i?.checkable || i?.selectable || ticked(i) || also[i?.id]))
    const el = h((marks ? 'div.menu.marks' : 'div.menu') + cls, { role: 'menu', tabindex: -1 }, list)
    const to = glide(list)
    const rows = []

    const openChild = (row, focus) => {
      clearTimeout(timer)
      if (child?.row === row) { if (focus) child.menu.first(); return }
      closePopups(level + 1)
      child = { row }
      row.el.setAttribute('aria-expanded', 'true')
      child.menu = menu(row.item.subitems, row.el, {
        side: 'beside', pick, level: level + 1, base, focusFirst: focus, arrows,
        onclose: () => { row.el.setAttribute('aria-expanded', 'false'); if (child?.row === row) child = null }
      })
      // got there, the rows it crossed on the way don't count
      child.menu.el.addEventListener('pointerenter', () => { if (child?.row === row) { clearTimeout(timer); to(row.el) } })
    }

    let lastLine = true
    for (const item of [...items]) {
      if (!item) continue
      if (item === '-' || (!item.title && !item.id && !item.node)) {
        if (!lastLine) list.append(h('hr'))
        lastLine = true
        continue
      }
      lastLine = false
      if (item.node) { list.append(item.node); continue }
      if (item.head) { list.append(h('div.head', item.title)); continue }
      const parent = () => (item.subitems?.length ?? 0) > 0
      const row = { item }
      row.el = h('button.item', {
        role: () => item.checkable || item.selectable || item.checkable === undefined && item.checked !== undefined ? 'menuitemcheckbox' : 'menuitem', tabindex: -1,
        'aria-checked': () => item.checkable || item.selectable ? String(!!(item.checked || item.selected)) : item.checkable === false || item.checked === undefined || item.checked === false && !item.run ? null : String(!!item.checked),
        'aria-disabled': () => String(item.enabled === false),
        'aria-haspopup': () => parent() ? 'menu' : null
      }, h('span.mark'), h('span', () => item.title), h('span.key', () => parent() ? '' : item.note ?? prettyKeys(item.shortcuts)))
      const mark = row.el.firstChild
      effect(() => {
        const is = ticked(item) || also[item.id]?.() || item.selectable && item.selected
        mark.replaceChildren(...(is ? [icon(item.selectable ? 'dot' : 'check', 14)] : []))
      })
      if (untracked(parent)) row.el.append(icon('right', 14))
      const choose = () => {
        if (item.enabled === false) return
        if (untracked(parent)) return openChild(row, false)
        closePopups(base)
        item.run ? item.run() : pick?.(item)
      }
      row.choose = choose
      row.el.addEventListener('click', choose)
      row.el.addEventListener('pointerenter', () => {
        // a name being typed keeps its place
        if (!el.contains(document.activeElement) || !document.activeElement.matches('input')) row.el.focus({ preventScroll: true })
        else to(row.el)
        clearTimeout(timer)
        timer = setTimeout(() => untracked(parent) && item.enabled !== false ? openChild(row, false) : closePopups(level + 1), child ? 260 : 130)
      })
      row.el.addEventListener('focus', () => to(row.el))
      rows.push(row)
      list.append(row.el)
    }
    if (list.lastChild?.tagName === 'HR') list.lastChild.remove()
    // over something that is no entry, none is marked
    if (cls) list.addEventListener('pointerover', e => { if (!e.target.closest('.item')) { clearTimeout(timer); to(null) } })

    let typed = '', typedAt = 0
    el.addEventListener('keydown', e => {
      const i = rows.findIndex(r => r.el === document.activeElement)
      const go = n => rows[(n + rows.length) % rows.length]?.el.focus()
      const row = rows[i]
      e.stopPropagation()
      if (i < 0 && e.key !== 'Escape' && el.contains(e.target) && e.target !== el) return
      if (e.key === 'ArrowDown') go(i + 1)
      else if (e.key === 'ArrowUp') go(i < 0 ? rows.length - 1 : i - 1)
      else if (e.key === 'Home') go(0)
      else if (e.key === 'End') go(rows.length - 1)
      else if (e.key === 'ArrowRight') row && row.item.subitems?.length ? openChild(row, true) : arrows?.(1)
      else if (e.key === 'ArrowLeft') level ? closePopups(level) : arrows?.(-1)
      else if (e.key === 'Enter' || e.key === ' ') row && (row.item.subitems?.length ? openChild(row, true) : row.choose())
      else if (e.key === 'Escape') closePopups(level)
      else if (e.key === 'Tab') closePopups(base)
      else if (e.key.length === 1 && !e.ctrlKey) {
        const now = performance.now()
        typed = now - typedAt > 700 ? e.key : typed + e.key
        typedAt = now
        const hit = rows.findIndex(r => r.item.title.toLowerCase().startsWith(typed.toLowerCase()))
        if (hit >= 0) go(hit)
      } else return
      e.preventDefault()
    })
    return { el, first: () => rows[0]?.el.focus() }
  })

  const p = popup(s.value.el, at, { side, level, enter, leave, keep, dispose: s.dispose, onclose: () => { clearTimeout(timer); onclose?.() } })
  focusFirst ? s.value.first() : p.el.focus({ preventScroll: true })
  return { ...p, first: s.value.first }
}

// menus the engine builds, loaded right before they show
export async function engineMenu(name, at, prepare, options = {}) {
  const model = engine(name)
  if (!model) return
  prepare?.(model)
  await model.$call('load')
  const items = model.items ?? []
  if (items.length) menu(items, at, { pick: item => model.$do('handleMenuItem', item.id), ...options })
}

// ---- parts
export function button(name, label, run, { cls = '', keys, on, enabled, size = 20, text = false, ...props } = {}) {
  return h('button.btn' + (text ? '' : '.icon-only') + cls, {
    'aria-label': label, 'data-tip': text ? null : label, 'data-keys': keys ?? null, onclick: run,
    ...(on ? { class: () => on() ? 'on' : '', 'aria-pressed': () => String(!!on()) } : {}),
    ...(enabled ? { disabled: () => !enabled() } : {}), ...props
  }, name ? icon(name, size) : null, text ? h('span', label) : null)
}

export function toggle(label, get, set) {
  return h('button.switch', { role: 'switch', 'aria-label': label, 'aria-checked': () => String(!!get()), onclick: e => { e.stopPropagation(); set(!untracked(get)) } })
}

// drag, wheel and arrows, double click puts it back to its default
export function slider({ label, min, max, get, set, done, reset, zero = min, step = 1, show = v => v, curve = 1 }) {
  const to = v => Math.pow(clamp((v - min) / (max - min), 0, 1), curve)
  const from = p => min + Math.pow(p, 1 / curve) * (max - min)
  let held = false
  const local = signal(null)
  const value = () => local() ?? get()
  const el = h('div.slider', {
    role: 'slider', tabindex: 0, 'aria-label': label, 'aria-valuemin': min, 'aria-valuemax': max,
    'aria-valuenow': () => Math.round(value() * 10) / 10, 'aria-valuetext': () => String(show(value())), style: () => ({ '--v': to(value()), '--z': to(zero) }),
    onpointerdown(e) {
      if (e.button) return
      e.stopPropagation()
      held = true
      el.setPointerCapture(e.pointerId)
      el.classList.add('held')
      move(e)
    },
    onpointermove(e) { if (held) move(e) },
    onpointerup: end, onpointercancel: end,
    ondblclick(e) { e.stopPropagation(); if (reset !== undefined) commit(reset) },
    onwheel(e) { e.preventDefault(); e.stopPropagation(); commit(value() - Math.sign(e.deltaY) * step) },
    onkeydown(e) {
      const d = { ArrowRight: step, ArrowUp: step, ArrowLeft: -step, ArrowDown: -step, PageUp: step * 5, PageDown: -step * 5 }[e.key]
      if (d) commit(untracked(value) + d)
      else if (e.key === 'Home') commit(min)
      else if (e.key === 'End') commit(max)
      else return
      e.preventDefault(); e.stopPropagation()
    }
  }, h('div.rail'), h('div.fill'), h('div.knob'))
  function move(e) {
    const r = el.getBoundingClientRect()
    let v = from(clamp((e.clientX - r.left) / r.width, 0, 1))
    if (Math.abs(to(v) - to(zero)) < .025) v = zero
    local(v)
    set(v)
  }
  function end() {
    if (!held) return
    held = false
    el.classList.remove('held')
    const v = local.peek()
    if (v !== null) (done ?? set)(v)
    setTimeout(() => local(null), 60)
  }
  function commit(v) { (done ?? set)(clamp(v, min, max)) }
  return el
}

// text that turns into a field
export function textField(value, { onset, oncancel, cls = '', label, select = true }) {
  let over = false
  const finish = ok => { if (over) return; over = true; ok ? onset(input.value) : oncancel?.() }
  const input = h('input' + cls, {
    value, spellcheck: false, 'aria-label': label ?? null,
    onkeydown(e) { e.stopPropagation(); if (e.key === 'Enter') finish(true); if (e.key === 'Escape') finish(false) },
    onblur() { finish(true) }, onpointerdown: e => e.stopPropagation(), ondblclick: e => e.stopPropagation()
  })
  requestAnimationFrame(() => { input.focus(); if (select) input.select() })
  return input
}

// ---- time, same formats and order as the engine
const F = (name, parts, extra = {}) => ({ name, parts, ...extra })
const HMS = [['h', 3600], ['m', 60], ['s', 1]]
export const TIME_FORMATS = [
  F('seconds', [], { sec: 0 }), F('seconds + milliseconds', [], { sec: 3 }),
  F('hh:mm:ss', HMS), F('dd:hh:mm:ss', [['d', 86400], ...HMS]),
  F('hh:mm:ss + hundredths', HMS, { frac: 100 }), F('hh:mm:ss + milliseconds', HMS, { frac: 1000 }),
  F('hh:mm:ss + samples', HMS, { frames: 'rate', unit: 'samples' }), F('samples', [], { count: 'rate', unit: 'samples' }),
  F('hh:mm:ss + film frames (24 fps)', HMS, { frames: 24, unit: 'frames' }), F('Film frames (24 fps)', [], { count: 24, unit: 'frames' }),
  F('hh:mm:ss + NTSC drop frames', HMS, { frames: 30, unit: 'frames', drop: true }),
  F('hh:mm:ss + NTSC non-drop frames', HMS, { frames: 30, unit: 'frames', scale: .999000999 }), F('NTSC frames', [], { count: 29.97002997, unit: 'frames' }),
  F('hh:mm:ss + PAL frames (25 fps)', HMS, { frames: 25, unit: 'frames' }), F('PAL frames (25 fps)', [], { count: 25, unit: 'frames' }),
  F('hh:mm:ss + CDDA frames (75 fps)', HMS, { frames: 75, unit: 'frames' }), F('CDDA frames (75 fps)', [], { count: 75, unit: 'frames' }),
  F('bar:beat', [], { beats: 0 }), F('bar:beat:tick', [], { beats: 16 })
]

// -> [[digits, unit], ...]
export function timeParts(t, format, o) {
  const f = TIME_FORMATS[format] ?? TIME_FORMATS[5]
  const rate = o.sampleRate || 44100
  t = Math.max(0, t || 0)
  const e = 1 + Math.max(1, t) * 2.3e-16
  const p2 = (v, n = 2) => String(Math.floor(v)).padStart(n, '0')
  if (f.beats !== undefined) {
    const beat = 60 / (o.tempo || 120) * 4 / (o.lowerTimeSignature || 4)
    const bar = beat * (o.upperTimeSignature || 4)
    const bars = Math.floor(t * e / bar), rest = t - bars * bar, beats = Math.floor(rest * e / beat + 1e-9)
    const out = [[p2(bars + 1, 3), ':'], [p2(beats + 1), f.beats ? ':' : '']]
    if (f.beats) out.push([p2((rest - beats * beat) / (beat * (o.lowerTimeSignature || 4) / f.beats) + 1 + 1e-9), ''])
    return out
  }
  if (f.count) return [[Math.floor(t * (f.count === 'rate' ? rate : f.count) + .5).toLocaleString('en-US'), f.unit]]
  if (f.sec !== undefined) return [[(f.sec ? t : Math.floor(t)).toLocaleString('en-US', { minimumFractionDigits: f.sec, maximumFractionDigits: f.sec, minimumIntegerDigits: 3 }), 's']]
  if (f.scale) t *= f.scale
  if (f.drop) {
    // two frame numbers skipped each minute, not on every tenth
    let n = Math.floor(t * 29.97002997 + 1e-6)
    const d = Math.floor(n / 17982), m = n % 17982
    n += 18 * d + (m > 1 ? 2 * Math.floor((m - 2) / 1798) : 0)
    const s = Math.floor(n / 30)
    return [[p2(s / 3600), 'h'], [p2(s / 60 % 60), 'm'], [p2(s % 60), 's'], [p2(n % 30), 'frames']]
  }
  if (f.frac) t = Math.floor(t * f.frac * e + 1e-6) / f.frac
  const out = []
  let rest = t
  for (const [unit, size] of f.parts) {
    const v = Math.floor(rest * e / size + 1e-9)
    rest = Math.max(0, rest - v * size)
    out.push([p2(v), unit])
  }
  if (f.frac) { out.at(-1)[1] = '.'; out.push([p2(rest * f.frac + .5, String(f.frac).length - 1), 's']) }
  if (f.frames) out.push([p2(rest * (f.frames === 'rate' ? rate : f.frames) + 1e-6, f.frames === 'rate' ? 5 : 2), f.unit])
  return out
}
export const timeText = (t, format, o) => timeParts(t, format, o).map(([d, u]) => d + (u === '.' || u === ':' ? u : u ? ' ' + u + ' ' : '')).join('').trim()

// '1:02.5', '62.5', '1h 2m 3s', '1 2 3' or bar:beat, whatever fits the format
export function readTime(text, format, o) {
  const f = TIME_FORMATS[format] ?? TIME_FORMATS[5]
  const units = [...text.matchAll(/([\d.,]+)\s*([dhms])(?![a-z])/gi)]
  if (units.length && !f.frames) return units.reduce((s, [, v, u]) => s + parseFloat(v) * { d: 86400, h: 3600, m: 60, s: 1 }[u.toLowerCase()], 0)
  const n = text.replace(/(\d),(?=\d{3})/g, '$1').match(/\d+(\.\d+)?/g)?.map(Number)
  if (!n?.length) return null
  if (f.count) return n[0] / (f.count === 'rate' ? o.sampleRate || 44100 : f.count)
  if (f.beats !== undefined) {
    const beat = 60 / (o.tempo || 120) * 4 / (o.lowerTimeSignature || 4)
    return Math.max(0, n[0] - 1) * beat * (o.upperTimeSignature || 4) + Math.max(0, (n[1] ?? 1) - 1) * beat + Math.max(0, (n[2] ?? 1) - 1) * beat * (o.lowerTimeSignature || 4) / 16
  }
  let extra = 0
  if (f.frames && n.length > f.parts.length) extra = n.pop() / (f.frames === 'rate' ? o.sampleRate || 44100 : f.frames)
  return n.reduce((s, v) => s * 60 + v, 0) + extra
}
