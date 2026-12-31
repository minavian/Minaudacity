import { h, svg, effect, scope, animate, motion, engine, signal, untracked, spring, still, onCleanup, emitPage } from './core.js'

const layer = () => document.getElementById('layer')
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v))

// a level bar goes after its value on every frame, up at once and down a bit softer, a css fade started over w/ every value and stayed behind
export function follow(el, value) {
  let at = 0, to = 0, last = 0, frame = 0
  const step = now => {
    at += (to - at) * (still.peek() ? 1 : 1 - Math.exp(-clamp(now - last, 1, 50) / (to > at ? 10 : 40)))
    last = now
    if (Math.abs(to - at) < .002) at = to
    el.style.setProperty('--l', at.toFixed(4))
    frame = at === to ? 0 : requestAnimationFrame(step)
  }
  effect(() => {
    to = value()
    if (to !== at && !frame) { last = performance.now(); frame = requestAnimationFrame(step) }
  })
  onCleanup(() => cancelAnimationFrame(frame))
  return el
}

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
  screen: '<rect x="3" y="4" width="14" height="9.500" rx="2.200"/><path d="M7.500 16.800h5"/>',
  sound: '<path d="M3.500 8v4H6l3.500 3V5L6 8zM12.500 7.500a3.500 3.500 0 0 1 0 5M14.800 5.200a6.700 6.700 0 0 1 0 9.600"/>',
  muted: '<path d="M3.500 8v4H6l3.500 3V5L6 8zM13 8l4 4M17 8l-4 4"/>',
  ears: '<path d="M3.500 13v-2.500a6.500 6.500 0 0 1 13 0V13"/><rect x="3.500" y="11.500" width="3.200" height="5" rx="1.600"/><rect x="13.300" y="11.500" width="3.200" height="5" rx="1.600"/>',
  orb: '<circle cx="10" cy="10" r="6"/><circle cx="10" cy="10" r="2.200" class="solid"/>',
  folder: '<path d="M3.500 14.500v-9A1.500 1.500 0 0 1 5 4h2.800l1.700 2H15a1.500 1.500 0 0 1 1.500 1.500v7A1.500 1.500 0 0 1 15 16H5a1.500 1.500 0 0 1-1.500-1.500z"/>',
  metronome: '<path d="M7.500 3.500h5l2.500 13H5zM10 12l4.500-6.500"/>'
}
export const icon = (name, size = 20) => svg(ICONS[name] ?? ICONS.dot, size)

const SHAPES = {
  play: ['M6.500 4.200 L11 7 L11 13 L6.500 15.800 Z', 'M11 7 L15.800 10 L15.800 10 L11 13 Z'],
  pause: ['M5.500 4.500 L8.500 4.500 L8.500 15.500 L5.500 15.500 Z', 'M11.500 4.500 L14.500 4.500 L14.500 15.500 L11.500 15.500 Z']
}
export function playGlyph(goes) {
  const glyph = icon('dot', 26)
  glyph.innerHTML = '<path/><path/>'
  glyph.style.cssText = 'fill:currentColor;stroke-width:1.300'
  effect(() => {
    const going = goes()
    SHAPES[going ? 'pause' : 'play'].forEach((d, i) => { glyph.children[i].style.d = `path("${d}")` })
  })
  return glyph
}

// three strokes that turn from one sign into the next, a stroke w/o length is a dot
const MID = 'M10 10L10 10L10.01 10'
const SIGNS = {
  dots: [2.8, 'M5 10L5 10L5.01 10', MID, 'M15 10L15 10L15.01 10'],
  away: [1.7, 'M5 10L7.5 10L10 10', MID, 'M15 10L12.5 10L10 10'],
  big: [1.7, 'M5.5 10.5L5.5 14.5L9.5 14.5', '', 'M10.5 5.5L14.5 5.5L14.5 9.5'],
  back: [1.7, 'M4.5 11L9 11L9 15.5', '', 'M15.5 9L11 9L11 4.5'],
  off: [1.7, 'M5.5 5.5L10 10L14.5 14.5', MID, 'M14.5 5.5L10 10L5.5 14.5'],
  done: [1.9, 'M5 10.6L8.3 13.9L8.31 13.9', '', 'M15.2 6.3L8.3 13.9L8.31 13.9']
}
export function face() {
  const el = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  el.setAttribute('viewBox', '0 0 20 20')
  el.setAttribute('aria-hidden', 'true')
  const lines = [0, 1, 2].map(() => el.appendChild(document.createElementNS('http://www.w3.org/2000/svg', 'path')))
  const show = name => {
    const [width, ...d] = SIGNS[name]
    lines.forEach((l, i) => { l.style.d = `path("${d[i] || MID}")`; l.style.strokeWidth = width; l.style.opacity = d[i] ? 1 : 0 })
    el.dataset.sign = name
  }
  show('dots')
  return { el, show }
}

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
  tipTimer = setTimeout(() => el.isConnected && !open.some(p => p.anchor === el) && showTip(el, el.dataset.tip, el.dataset.keys), wait)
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

const EDGES = ['l', 't', 'r', 'b']
// what rests between two pixels of the screen gets drawn a bit off as soon as it moves, and jumps back at the end
export const whole = v => Math.round(v * devicePixelRatio) / devicePixelRatio
export function snug(el) {
  const r = el.getBoundingClientRect(), x = whole(r.left) - r.left, y = whole(r.top) - r.top
  // not by a transform, that would lose the fraction again
  if (Math.abs(x) + Math.abs(y) > .01 && getComputedStyle(el).position === 'static') Object.assign(el.style, { position: 'relative', left: x + 'px', top: y + 'px' })
}
const measurePixel = () => document.documentElement.style.setProperty('--dp', 1 / devicePixelRatio + 'px')
measurePixel()
addEventListener('resize', measurePixel)

// ---- the pill that glides from one thing to the next
export function glide(host, selector, extra = '') {
  const pill = h('div.glide' + extra, { 'aria-hidden': 'true' }), st = pill.style
  host.prepend(pill)
  let size = null, own = 0, bend = null, ridden = null, timer = 0
  // every edge keeps its speed when it gets a new goal, the front pulls and the back is dragged along, so a fast sweep flows
  const s = spring({ l: 0, t: 0, r: 0, b: 0 }, draw)
  function draw(n) {
    if (!size) return
    const w = Math.max(1, n.r - n.l), t = Math.max(1, n.b - n.t), x = w / size.w, y = t / size.h, c = Math.min(bend ?? own, w / 2, t / 2)
    st.transform = `translate(${n.l}px,${n.t}px) scale(${x},${y})`
    st.borderRadius = `${c / x}px / ${c / y}px`
  }
  // where it lies in here once it has come to rest, it may still be on its way in
  function boxIn(el) {
    const a = host.getBoundingClientRect(), r = el.getBoundingClientRect(), c = getComputedStyle(el).transform, m = c && c !== 'none' ? new DOMMatrixReadOnly(c) : { a: 1, d: 1, e: 0, f: 0 }
    // in something that is shown smaller it would be made smaller twice
    const big = a.width / host.offsetWidth, k = Math.abs(big - 1) > .02 && big < Infinity ? big : 1
    const w = r.width / m.a / k, t = r.height / m.d / k, x = (r.left + r.width / 2 - a.left) / k - m.e - w / 2 - host.clientLeft + host.scrollLeft, y = (r.top + r.height / 2 - a.top) / k - m.f - t / 2 - host.clientTop + host.scrollTop
    const fine = v => Math.round(v * 64) / 64
    return { l: fine(x), t: fine(y), r: fine(x + w), b: fine(y + t) }
  }
  function fit(at) {
    size = { w: at.r - at.l, h: at.b - at.t }
    if (!own) { const was = st.borderRadius; st.borderRadius = ''; own = parseFloat(getComputedStyle(pill).borderTopLeftRadius) || 0; st.borderRadius = was }
    st.width = size.w + 'px'
    st.height = size.h + 'px'
  }
  const plain = () => { ridden = bend = null; st.backgroundColor = st.opacity = st.transition = '' }
  const to = el => {
    clearTimeout(timer)
    if (!el) { pill.classList.remove('on'); return }
    if (el === ridden) return
    const at = boxIn(el), seen = size && +getComputedStyle(pill).opacity > .04
    plain()
    if (at.r - at.l < 1) { size = null; pill.classList.remove('on'); return }
    fit(at)
    if (seen) {
      const k = {}, c = {}
      for (const e of EDGES) { const by = at[e] - s.now[e], ahead = (e === 'r' || e === 'b' ? by : -by) > 0; k[e] = ahead ? 1100 : 620; c[e] = 2 * Math.sqrt(k[e]) * (ahead ? .9 : 1) }
      s.to(at, { k, c })
      draw(s.now)
    } else { s.stop(); s.set(at) }
    pill.classList.add('on')
  }
  // for a hand that pulls it, see byHand()
  to.box = boxIn
  to.point = e => { const a = host.getBoundingClientRect(), k = a.width / host.offsetWidth || 1; return { x: (e.clientX - a.left) / k - host.clientLeft + host.scrollLeft, y: (e.clientY - a.top) / k - host.clientTop + host.scrollTop } }
  to.grip = () => { if (!size) return null; clearTimeout(timer); s.stop(); plain(); return { ...s.now } }
  to.put = (at, speed) => { s.set(at); for (const e of EDGES) s.speed[e] = speed }
  // a line or a gap between two of them is no reason to go away
  to.leave = () => { clearTimeout(timer); timer = setTimeout(() => to(null), 110) }
  // a list that opens or closes takes it along, until something else is pointed at
  to.ride = (what, at, corner, colour, shown = 1) => {
    if (!size) fit(boxIn(what))
    s.stop()
    ridden = what
    bend = corner
    Object.assign(st, { backgroundColor: colour, opacity: shown, transition: 'none' })
    pill.classList.add('on')
    s.set(at)
  }
  to.free = () => { if (ridden) { plain(); draw(s.now) } }
  to.rides = () => ridden
  to.at = () => size && pill.classList.contains('on') ? { ...s.now } : null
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
    // one that's still coming in leaves from right where it is
    all.slice(same).map(b => { const c = getComputedStyle(b); return [b, b.offsetLeft, { opacity: c.opacity, transform: c.transform }] }).forEach(([b, x, is], i) => {
      for (const a of b.getAnimations()) a.cancel()
      b.dataset.gone = ''
      b.style.left = x + 'px'
      animate(b, [is, { opacity: 0, transform: `translateY(${-.62 * d}em) rotate(${-7 * d}deg)` }], 170, { delay: i * 26, easing: 'cubic-bezier(.3,.2,.7,.9)', fill: 'both' }).finished.then(() => b.remove(), () => b.remove())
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
export const SPRING = (() => {
  const a = 14.4, b = 9.4, at = t => 1 - Math.exp(-a * t) * (Math.cos(b * t) + a / b * Math.sin(b * t))
  return `linear(${Array.from({ length: 41 }, (_, i) => i === 40 ? 1 : +at(i / 40 * TIME / 1000).toFixed(4)).join(',')})`
})()

// ---- round colours in a row, only the size says which one is on. the gaps stay the same, so the others make room for the big one.
// every button has one i in it, that is the blob. pull is for a page w/ a spring of its own
export function blobs(dots, pull = spring) {
  const ON = 32, OFF = 18, NEAR = 24, GAP = 14, all = dots.map((d, i) => i), key = (n, v) => Object.fromEntries(all.map(i => [n + i, v(i)]))
  let on = -1, over = -1, held = -1
  const s = pull({ ...key('size', () => OFF), ...key('room', () => OFF) }, now => {
    let x = 0
    for (const i of all) {
      dots[i].style.transform = `translateX(${(x + (now['room' + i] - ON) / 2).toFixed(2)}px)`
      dots[i].firstChild.style.transform = `scale(${(now['size' + i] / ON).toFixed(4)})`
      x += now['room' + i] + GAP
    }
  }, { k: 420, c: 25 })
  // pointed at it only grows where it is, or it would slip away under the pointer
  const goal = () => ({ ...key('size', i => (i === on ? ON : i === over ? NEAR : OFF) * (i === held ? .86 : 1)), ...key('room', i => i === on ? ON : OFF) })
  dots.forEach((d, i) => {
    const lose = () => { if (over === i) over = -1; if (held === i) held = -1; s.to(goal()) }
    d.addEventListener('pointerenter', e => { if (e.pointerType !== 'touch') { over = i; s.to(goal()) } })
    d.addEventListener('pointerleave', lose)
    d.addEventListener('pointercancel', lose)
    d.addEventListener('pointerdown', e => { if (!e.button) { held = i; s.to(goal()) } })
    d.addEventListener('pointerup', () => { held = -1; s.to(goal()) })
  })
  return i => { const first = on < 0; on = i; first ? s.set(goal()) : s.to(goal()) }
}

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
    const old = face, host = old && around?.(), moves = old && el.offsetWidth && !still.peek() && !host?.$held, box = moves && host, from = box ? wide(box) : 0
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

// rows that are still on their way would jump if their card came to rest before them
export const settled = el => Promise.allSettled(el.getAnimations({ subtree: true }).filter(a => !(a instanceof CSSTransition) && a.effect.getComputedTiming().endTime < Infinity).map(a => a.finished))

// where a card shows a part of itself, and how far it has to move for that
const along = (mid, size, full) => { if (size >= full) return [mid - full / 2, 0]; const at = mid - size / 2, move = whole(Math.min(0, at) + Math.max(0, at + size - full)); return [move, Math.max(0, at - move)] }

// what swings past its place near the edge of the window only leans against it, half of the gap at most, or it would be cut off out there. free is
// how close to the edge its sides are anyway, where it rests and where it comes from
const GAP = 10
export function within(n, W, H, free) {
  const lean = (v, end, own) => { const line = Math.max(end - GAP, own), over = v - line, room = Math.max(0, end - line) / 2; return over <= 0 ? v : room ? line + room * (1 - Math.exp(-over / room)) : line }
  return { l: -lean(-n.l, 0, -free.l), t: -lean(-n.t, 0, -free.t), r: lean(n.r, W, free.r), b: lean(n.b, H, free.b) }
}

// ---- a card that grows out of a ball and goes back into one, it keeps its speed when it turns around
export function bloom(el, from) {
  const own = getComputedStyle(el).backgroundColor, round = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 22
  let r, full, tint = from.tint ?? own, d = from.d, landed = null, goal = null, kept = null
  const measure = () => { el.style.transform = 'none'; r = full = el.getBoundingClientRect() }
  // room to swing into, else what is written on it would be stretched and stay soft till the end
  function widen() {
    const c = getComputedStyle(el), room = whole(24), st = el.style
    kept = Object.fromEntries(['border', 'margin', 'width', 'height', 'maxWidth', 'maxHeight', 'boxSizing'].map(k => [k, st[k]]))
    el.$box = full
    Object.assign(st, { boxSizing: 'border-box', width: full.width + room * 2 + 'px', height: full.height + room * 2 + 'px', maxWidth: 'none', maxHeight: 'none',
      margin: ['Top', 'Right', 'Bottom', 'Left'].map(k => (parseFloat(c['margin' + k]) || 0) - room + 'px').join(' '), border: `${room}px solid transparent` })
    r = el.getBoundingClientRect()
  }
  measure()
  widen()
  const rest = () => { if (!kept) return; for (const p of ['transform', 'clipPath', 'backgroundColor', 'borderRadius', 'willChange']) el.style[p] = ''; Object.assign(el.style, kept); kept = el.$box = el.$land = null }
  const s = spring({ x: from.x, y: from.y, w: d, h: d }, draw)
  function draw(n) {
    const W = r.width, H = r.height, at = goal ?? from
    const e = within({ l: n.x - n.w / 2, t: n.y - n.h / 2, r: n.x + n.w / 2, b: n.y + n.h / 2 }, innerWidth, innerHeight,
      { l: Math.min(full.left, at.x - d / 2), t: Math.min(full.top, at.y - d / 2), r: Math.max(full.right, at.x + d / 2), b: Math.max(full.bottom, at.y + d / 2) })
    const w = Math.max(4, e.r - e.l), t = Math.max(4, e.b - e.t)
    const p = clamp((n.w - d) / (full.width - d || 1), 0, 1), corner = Math.min(w, t) / 2 * (1 - p) + round * p
    // what is inside stays where it will be, the card only shows more of it, and moves when that isn't enough
    const [mx, left] = along((e.l + e.r) / 2 - r.left, w, W), [my, top] = along((e.t + e.b) / 2 - r.top, t, H)
    el.style.transform = `translate(${mx}px,${my}px) scale(${Math.max(1, w / W)},${Math.max(1, t / H)})`
    el.style.clipPath = `inset(${top}px ${Math.max(0, W - w - left)}px ${Math.max(0, H - t - top)}px ${left}px round ${corner}px)`
    // grown it has its own colour again, light and dark may change while it still swings
    el.style.backgroundColor = p * 170 < 100 ? `color-mix(in srgb, ${own} ${p * 170}%, ${tint})` : ''
    // its own corners would bite into the ball
    el.style.borderRadius = '0'
    if (landed && Math.hypot(n.x - goal.x, n.y - goal.y) < 1.5 && Math.abs(w - d) < 2 && Math.abs(t - d) < 2) { const f = landed; landed = null; f() }
  }
  el.style.willChange = 'transform, clip-path'
  // something in it needs it to stand still
  el.$land = () => { s.stop(); rest() }
  draw(s.now)
  s.speed.x = from.vx ?? 0
  s.speed.y = from.vy ?? 0
  // sideways first, the height follows
  s.to({ x: full.left + full.width / 2, y: full.top + full.height / 2, w: full.width, h: full.height }, { k: { all: 230, w: 290, h: 215 }, c: { all: 25, w: 25, h: 22 }, then: () => settled(el).then(() => { if (!goal) rest() }) })
  return {
    back(spot, gone, pinned = false) {
      const less = el.$fold?.() ?? 0, to = spot(), fresh = { ...s.now }, resting = el.style.clipPath === ''
      if (resting) { measure(); const high = r.height - less; Object.assign(fresh, { x: r.left + r.width / 2, y: r.top + high / 2, w: r.width, h: high }); s.set(fresh) }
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

// ---- a part of a card that folds out, one thing after the other: what is under it makes room, the lowest first, then what is in it comes in
// right behind the edge, each one while the last is still on its way. all of it hangs on one time that runs forth and back,
// so closing is the same backwards, it turns around anywhere and nothing gets cut through
const FOLDS = .68, ROOMY = .5, LAG = .07, COMES = .4     // seconds for all of it, the others are parts of that
const soft = v => .5 - .5 * Math.cos(Math.PI * clamp(v, 0, 1))
export function fold(part) {
  let run = null
  function start() {
    const box = part.closest('.menu, .ask'), was = part.classList.contains('open')
    box.$land?.()
    let roll = part.parentElement
    while (roll !== box && !/auto|scroll/.test(getComputedStyle(roll).overflowY)) roll = roll.parentElement
    const from = roll.scrollTop, k = box.getBoundingClientRect().width / box.offsetWidth || 1, round = getComputedStyle(box).borderTopLeftRadius, around = []
    for (let x = part; x !== box; x = x.parentElement) for (const y of x.parentElement.children) if (y !== x && !y.matches('.glide, [data-gone]')) around.push(y)
    const see = on => {
      part.classList.toggle('open', on)
      const r = box.getBoundingClientRect(), y = roll.scrollTop
      return { t: r.top / k, b: r.bottom / k, most: roll.scrollHeight - roll.clientHeight, at: around.map(x => x.getBoundingClientRect().top / k + y) }
    }
    const shut = see(false), wide = see(true)
    roll.scrollTop = from
    const moves = around.map((el, i) => ({ el, d: shut.at[i] - wide.at[i], at: wide.at[i] })).filter(m => Math.abs(m.d) > .3).sort((a, b) => b.at - a.at)
    const rise = Math.max(0, shut.t - wide.t), grow = Math.max(0, wide.b - shut.b), low = was ? Math.min(from, shut.most) : from
    // a card that stands at the bottom goes up, what is in it comes from below then
    const up = !moves.some(m => m.d < 0), far = Math.max(1, rise, ...moves.map(m => Math.abs(m.d))), own = part.getBoundingClientRect()
    moves.forEach((m, i) => { m.late = moves.length > 1 ? LAG * i / (moves.length - 1) : 0 })
    const rows = [...part.querySelectorAll('.part, .part > *')].map(el => {
      const r = el.getBoundingClientRect(), line = el.matches('.part'), at = (up ? own.bottom - r.top : (line ? r.top : r.bottom) - own.top) / k - (line ? 0 : 14)
      // the moment its place is free
      return { el, line, seen: r.top / k < wide.b, when: Math.min(1 - COMES, (up ? 0 : LAG) + ROOMY * Math.acos(1 - 2 * clamp(at / far, 0, 1)) / Math.PI) }
    })
    box.style.willChange = 'clip-path'
    // a row that fades on its own would come late
    for (const { el, line } of [...moves, ...rows]) if (!line) { el.style.willChange = 'translate, opacity'; el.style.transition = 'none' }
    // nobody waits for what is further down than one can see
    let u = was ? Math.min(1, COMES * .96 + Math.max(0, ...rows.filter(r => r.seen).map(r => r.when))) : 0, v = (was ? -1 : 1) / FOLDS, goal = was, frame = 0, last = 0
    function draw() {
      const room = 1 - soft(u / (ROOMY + (up ? 0 : LAG)))
      box.style.clipPath = `inset(${rise * room}px 0 ${grow * room}px round ${round})`
      for (const { el, d, late } of moves) el.style.translate = `0 ${d * (1 - soft((u - late) / ROOMY))}px`
      for (const { el, line, when } of rows) {
        const a = (u - when) / COMES
        if (line) el.style.setProperty('--in', soft(a))
        else { el.style.opacity = soft(a); el.style.translate = `0 ${(up ? 20 : -20) * (1 - soft(a))}px` }
      }
      if (from !== low) roll.scrollTop = low + (from - low) * (1 - room)
      return room
    }
    const clear = () => {
      cancelAnimationFrame(frame)
      run = box.$fold = null
      box.style.clipPath = box.style.willChange = ''
      for (const { el, line } of [...moves, ...rows]) { if (line) el.style.removeProperty('--in'); else el.style.opacity = el.style.translate = el.style.willChange = el.style.transition = '' }
      if (!goal) { part.classList.remove('open'); roll.scrollTop = low }
    }
    function step(now) {
      const dt = clamp((now - last) / 1000, .001, .034), to = (goal ? 1 : -1) / FOLDS, slip = Math.exp(-dt / .04)
      last = now
      // it never turns on the spot
      const next = to + (v - to) * slip
      u += (v + next) / 2 * dt
      v = next
      if (goal ? u >= 1 : u <= 0) return clear()
      draw()
      frame = requestAnimationFrame(step)
    }
    // the card goes away meanwhile, how much of it was still missing
    box.$fold = () => { cancelAnimationFrame(frame); const left = grow * draw(); box.style.clipPath = ''; return left }
    draw()
    return { clear, to(on) { goal = on; if (still.peek()) return clear(); if (!frame) { last = performance.now(); frame = requestAnimationFrame(step) } } }
  }
  const turn = on => { if (run || on !== part.classList.contains('open')) (run ??= start()).to(on) }
  // it is over at once, for one that is used again
  turn.drop = () => run?.clear()
  return turn
}

// ---- lists and small boxes swell out of what was pressed and get pulled back into it, every edge is a spring of its own
// halfway from one colour to another the browser counts in oklab, a pixel knows better
const pixel = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true })
const nums = c => {
  if (!/^(rgb|color\(srgb )/.test(c)) { pixel.clearRect(0, 0, 1, 1); pixel.fillStyle = c; pixel.fillRect(0, 0, 1, 1); const [r, g, b, a] = pixel.getImageData(0, 0, 1, 1).data; return [r, g, b, a / 255] }
  const n = (c.match(/-?[\d.]+(?:e-?\d+)?/g) ?? [0, 0, 0, 0]).map(Number), by = c.startsWith('color(') ? 255 : 1
  return [n[0] * by, n[1] * by, n[2] * by, n[3] ?? 1]
}
// the colour something see-through really has where it is
function tone(el, pressed) {
  const all = []
  for (let x = el; x; x = x.parentElement) {
    const c = nums(getComputedStyle(x).backgroundColor)
    if (c[3]) all.push(c)
    else if (x === el && pressed) all.push([...nums(getComputedStyle(el).color).slice(0, 3), .07])
    if (c[3] > .99) break
    // the window is see-through, its ground is drawn here
    if (!x.parentElement) all.push(nums(getComputedStyle(x, '::before').backgroundColor))
  }
  return `rgb(${all.reduceRight((under, c) => under ? under.map((v, i) => v + (c[i] - v) * c[3]) : c.slice(0, 3), null)?.map(v => v.toFixed(2)).join(' ') ?? '0 0 0'})`
}
// a copy of what is written on it, so the card can pass under it
const WRITTEN = ['color', 'font', 'letterSpacing', 'textDecorationLine', 'opacity', 'margin']
export function copyOf(el) {
  const c = getComputedStyle(el), lid = el.cloneNode(true), kids = [...lid.querySelectorAll(':not(svg *)')]
  ;[...el.querySelectorAll(':not(svg *)')].forEach((x, i) => { const s = getComputedStyle(x); for (const k of WRITTEN) kids[i].style[k] = s[k]; if (s.display === 'none') kids[i].style.display = 'none' })
  for (const k of ['color', 'font', 'letterSpacing', 'display', 'alignItems', 'justifyContent', 'gap', 'padding', 'textAlign', 'whiteSpace', 'borderRadius']) lid.style[k] = c[k]
  Object.assign(lid.style, { position: 'fixed', margin: 0, minWidth: 0, maxWidth: 'none', opacity: 1, background: 'none', boxShadow: 'none', transition: 'none', transform: 'none', pointerEvents: 'none' })
  lid.inert = true
  lid.setAttribute('aria-hidden', 'true')
  return lid
}
export const wordIn = el => el?.querySelector('.swaps > b:not([data-gone]), b')
export const inkOf = el => { const r = el.getBoundingClientRect(), c = getComputedStyle(el); return { x: r.left, y: r.top + r.height / 2, size: parseFloat(c.fontSize), ink: c.color } }

const ROOM = 24
// what can be seen of a row, the edge must not cut through it
export function inkBox(x) {
  const r = x.getBoundingClientRect(), box = { l: r.left, t: r.top, r: r.right, b: r.bottom }
  if (!x.matches('.item')) return box
  const kids = [...x.children].filter(c => c.textContent || c.firstElementChild || c.matches('svg'))
  if (!kids.length) return box
  box.l = kids[0].getBoundingClientRect().left
  const last = kids.at(-1), text = document.createRange()
  text.selectNodeContents(last)
  box.r = (last === x.children[1] ? text : last).getBoundingClientRect().right
  return box
}
const boxOf = el => el.$box ?? el.getBoundingClientRect()
function swell(el, spot, { take, anchor, word, over, lid, faint } = {}) {
  const look = getComputedStyle(el), own = look.backgroundColor, round = parseFloat(look.borderTopLeftRadius) || 16, st = el.style
  const pill = over ? el.$pill : null
  let R, home = spot(), goal = null, end = null, resting = false, text = null, cover = null, said = '', lies = null, fades = [], off = 0, far = 0, dead = false
  // spare room on every side, so the edges can swing and what is in it is never stretched
  const OWN = ['left', 'top', 'width', 'height', 'maxWidth', 'maxHeight', 'padding'], FREE = ['transform', 'clipPath', 'backgroundColor', 'borderRadius', 'willChange', 'transition', 'opacity']
  let kept = null
  function widen(at) {
    if (kept) return
    st.transform = 'none'
    const r = el.getBoundingClientRect(), own = getComputedStyle(el), scrolled = el.scrollTop
    // every side has its own, or what is in it jumps when it settles
    const [top, right, bottom, left] = ['Top', 'Right', 'Bottom', 'Left'].map(k => parseFloat(own['padding' + k]))
    kept = Object.fromEntries(OWN.map(k => [k, st[k]]))
    el.$box = { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }
    const more = Math.max(0, at.r - at.l - r.width), deep = Math.max(0, at.b - at.t - r.height), ROOM = whole(24)
    Object.assign(st, {
      left: r.left - ROOM + 'px', top: r.top - ROOM + 'px', width: r.width + ROOM * 2 + more + 'px', height: r.height + ROOM * 2 + deep + 'px', maxWidth: 'none', maxHeight: 'none',
      padding: `${top + ROOM}px ${right + ROOM + more}px ${bottom + ROOM + deep}px ${left + ROOM}px`, transformOrigin: '50% 50%', transition: 'none', willChange: 'transform, clip-path', borderRadius: '0'
    })
    el.scrollTop = scrolled
  }
  function calm() {
    if (!kept) return
    const scrolled = el.scrollTop
    for (const k of FREE) st[k] = ''
    Object.assign(st, kept)
    kept = el.$box = null
    el.scrollTop = scrolled
  }
  function measure() {
    st.transform = 'none'
    if (text) text.el.style.transform = 'none'
    R = el.getBoundingClientRect()
    if (text) Object.assign(text, inkOf(text.el))
    if (pill) { const i = el.querySelector('.items').getBoundingClientRect(); lies = { x: i.left, y: i.top, from: pillAt(i) } }
  }
  // the mark under the chosen row is what the box turns into, and the other way round
  function pillAt(i) {
    const n = end || goal ? pill.at() : null, r = text?.el.parentElement.getBoundingClientRect()
    return n ? { l: n.l + i.left, t: n.t + i.top, r: n.r + i.left, b: n.b + i.top } : r && { l: r.left, t: r.top, r: r.right, b: r.bottom }
  }
  function writes(row) {
    if (text) text.el.style.transform = text.el.style.color = text.el.style.opacity = ''
    text = row && anchor && wordIn(anchor) ? { el: row.children[1] } : null
    if (text) text.el.style.transformOrigin = '0 50%'
  }
  function covers() {
    cover?.remove()
    cover = null
    if (!lid || !anchor?.isConnected) return
    said = anchor.textContent
    cover = copyOf(anchor)
    const w = text && wordIn(cover), host = w && (w.closest('.swaps') ?? w), real = [...anchor.querySelectorAll('svg')]
    cover.$word = host
    // everything on it but the word itself, a second line under it too
    cover.$rest = []
    if (over) for (let x = host || cover.firstElementChild; x && x !== cover; x = x.parentElement) cover.$rest.push(...[...x.parentElement.children].filter(y => y !== x || !host))
    cover.$icons = [...cover.querySelectorAll('svg')].map((x, i) => [x, real[i]])
    for (const [x] of cover.$icons) x.style.transition = 'none'
    const own = [...anchor.querySelectorAll(':not(svg *)')]
    cover.$inks = [[cover, anchor], ...[...cover.querySelectorAll(':not(svg *)')].map((x, i) => [x, own[i]])]
    layer().append(cover)
  }
  function draw(raw, speed) {
    if (end) follow()
    const rests = boxOf(el), n = { ...raw, ...within(raw, innerWidth, innerHeight, { l: Math.min(rests.left, home.l), t: Math.min(rests.top, home.t), r: Math.max(rests.right, home.r), b: Math.max(rests.bottom, home.b) }) }
    const W = R.width, H = R.height, w = Math.max(6, n.r - n.l), t = Math.max(6, n.b - n.t), p = n.p / 100, q = clamp(p, 0, 1)
    const [mx, left] = along((n.l + n.r) / 2 - R.left, w, W), [my, top] = along((n.t + n.b) / 2 - R.top, t, H), sx = Math.max(1, w / W), sy = Math.max(1, t / H)
    st.transform = `translate(${mx}px,${my}px) scale(${sx},${sy})`
    // rounder on its way, like a drop
    const corner = Math.min(w / 2, t / 2, home.round + (round - home.round) * q + 44 * q * (1 - q))
    st.clipPath = `inset(${top}px ${Math.max(0, W - w - left)}px ${Math.max(0, H - t - top)}px ${left}px round ${corner}px)`
    st.backgroundColor = `color-mix(in srgb, ${own} ${Math.min(100, q * 180)}%, ${home.tint ?? own})`
    if (faint || end && !over) st.opacity = clamp(n.p / 20, 0, 1)
    if (pill && lies.from && pill.rides()) {
      // both lie in the same card, the outer one never cuts the inner one
      const f = lies.from, cx = R.left + W / 2, cy = R.top + H / 2, gap = whole(6) * q, z = {}
      for (const e of EDGES) z[e] = home[e] + (f[e] - home[e]) * p
      z.l = Math.max(z.l, n.l + gap); z.r = Math.min(z.r, n.r - gap); z.t = Math.max(z.t, n.t + gap); z.b = Math.min(z.b, n.b - gap)
      pill.ride(pill.rides(), { l: (z.l - mx - cx) / sx + cx - lies.x, r: (z.r - mx - cx) / sx + cx - lies.x, t: (z.t - my - cy) / sy + cy - lies.y, b: (z.b - my - cy) / sy + cy - lies.y },
        home.round + (10 - home.round) * q, `color-mix(in srgb, var(--hover) ${Math.min(100, q * 160)}%, ${home.tint ?? own})`, lies.dark ? clamp(2 - q * 2, 0, 1) : 1)
    }
    // words are gone before the edge gets to them, on the right all at once, they end at different places
    for (const f of fades) f.el.style.opacity = f.was * clamp(n.f / 100, 0, 1) * clamp(Math.min((f.l + mx - n.l - 1) / 12, (n.r - far - mx + 28) / 40, (f.t + my - n.t + 9) / 14, (n.b - f.b - my + 9) / 14), 0, 1)
    if (text) {
      const at = word ? inkOf(wordIn(anchor) ?? anchor) : text, cx = R.left + W / 2, cy = R.top + H / 2
      const x = (at.x + (text.x - at.x) * p - mx - cx) / sx + cx - text.x, high = Math.min(t / 2, at.size * .8), y = (clamp(at.y + (text.y - at.y) * p, n.t + high, n.b - high) - my - cy) / sy + cy - text.y
      text.el.style.transform = `translate(${x}px,${y}px) scale(${at.size / text.size + (1 - at.size / text.size) * q})`
      // light on dark or dark on light, it turns over right when the card does
      text.el.style.color = `color-mix(in srgb, ${text.ink} ${clamp((q * 1.8 - .45) * 10, 0, 1) * 100}%, ${at.ink})`
      // the last bit is the real word in its real place
      off = Math.hypot(text.x - at.x, text.y - at.y) * Math.abs(p) + Math.abs(at.size - text.size) * q * 4
      if (cover?.$word) text.el.style.opacity = clamp((off - .4) / .8, 0, 1)
    }
    if (cover) {
      const c = cover.style, real = home.real ?? home
      Object.assign(c, { left: real.l + 'px', top: real.t + 'px', width: real.r - real.l + 'px', height: real.b - real.t + 'px' })
      // only where the card lies on it, else it would be there twice
      c.clipPath = `inset(${Math.max(0, n.t - home.t)}px ${Math.max(0, home.r - n.r)}px ${Math.max(0, home.b - n.b)}px ${Math.max(0, n.l - home.l)}px)`
      if (cover.$word) cover.$word.style.opacity = clamp((1.5 - off) / .8, 0, 1)
      for (const x of cover.$rest) x.style.opacity = clamp(1 - q * 2.8, 0, 1)
      for (const [x, real] of cover.$icons) if (real) x.style.transform = getComputedStyle(real).transform
      // the real one changes its color meanwhile, it jumped when the copy went
      for (const [x, real] of cover.$inks) if (real?.isConnected) x.style.color = getComputedStyle(real).color
    }
    // the box itself only comes back when there is nothing left to see of the change
    if (end && EDGES.every(e => Math.abs(raw[e] - goal[e]) < (over ? .15 : 5) && (!over || Math.abs(speed?.[e] ?? 0) < 8)) && n.p < (over ? .5 : 6)) { const f = end; end = null; s.stop(); f({ ...raw }) }
  }
  // what it goes back to may move or change its width meanwhile
  function follow() {
    home = spot()
    if (cover && anchor.isConnected && anchor.textContent !== said) covers()
    if (still.peek() || !EDGES.some(e => Math.abs(home[e] - goal[e]) > .3)) return
    for (const e of EDGES) goal[e] = home[e]
    s.to(goal)
  }
  // the edges in front pull, the others are dragged along, the bounce is a few pixels at any size
  function tune(to, quick) {
    const k = { p: quick ? 480 : 400, f: 1500 }, c = { p: quick ? 42 : 37, f: 78 }
    for (const e of EDGES) {
      const by = to[e] - s.now[e], far = Math.abs(by), ahead = (e === 'r' || e === 'b' ? by : -by) > 0, wide = Math.log(clamp(11 / (far + 1), .014, .13))
      k[e] = quick ? ahead ? 520 : 430 : (260 + 170 * Math.exp(-far / 150)) * (ahead ? 1 : .7)
      const soft = Math.log(clamp(2.4 / (far + 1), .003, .16))
      c[e] = 2 * Math.sqrt(k[e]) * (quick ? over ? -soft / Math.hypot(Math.PI, soft) : .86 : ahead ? -wide / Math.hypot(Math.PI, wide) : .92)
    }
    return { k, c }
  }
  // f is what is written on it, gone well before the edges get there
  const start = { ...(take?.now ?? { l: home.l, t: home.t, r: home.r, b: home.b, p: 0 }), f: 100 }
  widen(start)
  writes(word)
  measure()
  const s = spring(start, draw)
  if (take) Object.assign(s.speed, take.speed)
  covers()
  if (pill && text) pill.ride(word, { l: 0, t: 0, r: 0, b: 0 }, 0, 'transparent')
  draw(s.now)
  const { $box: b } = el, box = { l: b.left, t: b.top, r: b.right, b: b.bottom, p: 100, f: 100 }
  s.to(box, { ...tune(box), then() {
    if (text) text.el.style.transform = text.el.style.color = text.el.style.opacity = ''
    pill?.free()
    cover?.remove()
    cover = null
    settled(el).then(() => { if (!goal && !dead) { resting = true; calm() } })
  } })
  const now = () => { if (!resting) return { ...s.now }; const r = el.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, p: 100, f: 100 } }
  const quit = () => { dead = true; s.stop(); end = null; cover?.remove(); cover = null }
  return {
    quit, state: () => ({ now: now(), speed: { ...s.speed } }),
    back(row, done) {
      const at = now()
      widen(at)
      word = over && (row ?? word)
      writes(word)
      home = spot()
      goal = { l: home.l, t: home.t, r: home.r, b: home.b, p: 0, f: 0 }
      const lit = pill && pill.at()
      measure()
      // it may close before it was all there, everything goes on from what it shows now
      const p0 = clamp(at.p / 100, .05, 1)
      const parts = partsOf(el).flatMap(x => x.matches('.glide') ? pill ? [] : [x] : word && x === word ? [x.children[0], ...[...x.children].slice(2)] : [x])
      fades = parts.map(x => ({ el: x, ...inkBox(x), was: +getComputedStyle(x).opacity })).filter(f => f.b > at.t && f.t < at.b)
      far = Math.max(...fades.map(f => f.r))
      for (const f of fades) { f.el.$fade?.cancel(); f.el.style.transition = 'none' }
      if (pill) {
        const from = lies.from
        if (from) { lies.from = Object.fromEntries(EDGES.map(e => [e, home[e] + (from[e] - home[e]) / p0])); pill.ride(word || el, { l: from.l - lies.x, t: from.t - lies.y, r: from.r - lies.x, b: from.b - lies.y }, 10, 'var(--hover)') }
        lies.dark = !lit
      }
      if (resting) s.set(at)
      resting = false
      covers()
      const more = tune(goal, true)
      end = n => { quit(); done(n, home) }
      s.to(goal, more)
    }
  }
}

// the website moves them in another way, a phone needs that
export const movers = { glide, swell }

// not quite nothing, so it is drawn while it still stands on whole pixels, drawn on its way it stays soft till the end
export const FAINT = .01
// what is in it comes in from where it opened, the nearest first, words never change their size, they'd sharpen up at the end
export const partsOf = el => el.matches('.menu') ? [...el.querySelectorAll(':scope > .items > *')] : [...el.children]
function unfold(el, y, but, sideways = 0, wait = 0) {
  const card = boxOf(el)
  // all measured before the first one moves, a long list would be measured again for each
  const seen = partsOf(el).filter(x => !x.matches('.glide')).map(x => [x, x.getBoundingClientRect(), getComputedStyle(x).opacity]).filter(([, r]) => r.bottom >= card.top && r.top <= card.bottom)
  for (const [x, r, o] of seen) {
    const d = r.top + r.height / 2 - y
    if (x === but) { for (const m of [x.firstChild, x.children[2]]) if (m) m.$fade = animate(m, [{ opacity: 0 }, { opacity: 1 }], 200, { delay: 120, fill: 'backwards' }); continue }
    const how = { delay: sideways ? 60 : wait + (but ? 60 : 25) + Math.min(Math.abs(d) * .3, 190), easing: SPRING, fill: 'backwards' }
    animate(x, [{ transform: sideways ? `translateX(${whole(sideways)}px)` : `translateY(${-whole(clamp(d * .16, -22, 22))}px)` }, { transform: 'none' }], TIME, how)
    // on its own, a list that closes early takes only this one over. greyed out ones stay grey
    x.$fade = animate(x, [{ opacity: FAINT }, { opacity: o, offset: .45 }, { opacity: o }], TIME, how)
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
  // only the first one goes back, what hung on it fades
  open.splice(from).forEach((p, i) => p.close(i > 0))
}
export const popupOpen = () => open.length > 0
// a list opened from inside a popup goes on top of it
export const levelOf = el => open.findLastIndex(p => p.el.contains(el)) + 1

// what a menu at the pointer was for, the same thing pressed again only closes it
let again = null, quiet = false
document.addEventListener('pointerdown', e => {
  again = swallow = null
  quiet = false
  if (!open.length) return
  const { anchor, spot } = open[0]
  const at = open.findLastIndex(p => p.el.contains(e.target))
  // the second right click on the menu itself, it goes and nothing under it answers
  if (at >= 0 && spot && e.button === 2) { quiet = true; return closePopups() }
  // it grows out of its button and still lies on it for a moment, a fast second press meant the button
  const { from, born } = open[at] ?? {}, r = e.timeStamp - born < 400 && from?.getBoundingClientRect()
  if (r && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) { closePopups(at); e.stopPropagation(); e.preventDefault(); swallow = document; return }
  if (at >= 0) {
    const next = open[at + 1]?.anchor, own = next?.contains?.(e.target)
    // an entry opens and closes its list by itself, see choose()
    if (own && next.matches('.item')) return
    closePopups(at + 1)
    // what a button in here opened, itself it only closes it
    if (own) { e.stopPropagation(); e.preventDefault(); swallow = next }
    return
  }
  // the one next to it takes this one over, see popup()
  const other = e.button ? null : e.target.closest?.('[aria-haspopup]')
  if (other && other !== anchor && other.parentElement === anchor?.parentElement && other.parentElement.matches('.ends')) return closePopups(1)
  closePopups()
  if (spot) again = spot.of ?? null
  // same button again only closes it
  if (anchor && anchor.contains?.(e.target)) { e.stopPropagation(); e.preventDefault(); swallow = anchor }
}, true)
// menus do this themselves, the other boxes had no way out by key
document.addEventListener('keydown', e => { if (e.key === 'Escape' && open.length) { e.preventDefault(); e.stopPropagation(); closePopups(open.length - 1) } })
document.addEventListener('keydown', () => { again = null; quiet = false }, true)
document.addEventListener('contextmenu', e => { if (quiet) { e.preventDefault(); e.stopPropagation() } }, true)
let swallow = null
document.addEventListener('click', e => { if (swallow?.contains(e.target)) { e.stopPropagation(); e.preventDefault() } swallow = null }, true)
// one that opens windows of its own stays when they take over
addEventListener('blur', () => closePopups(open.findLastIndex(p => p.keep) + 1))
addEventListener('resize', () => closePopups())

function place(el, at, side, from, word, anchor) {
  // the list lies around the box, else the boxes under it look out at the side
  // to the pixel, the engine's own numbers are whole and up to one too big
  const { width: wide, height: high } = layer().getBoundingClientRect()
  const rim = 12, room = wide - 20
  if (side === 'over') el.style.minWidth = `min(${room}px, max(216px, ${at.width + rim * 2}px))`
  el.style.minWidth = Math.ceil(el.getBoundingClientRect().width * devicePixelRatio - .02) / devicePixelRatio + 'px'
  const { width: w, height: t } = el.getBoundingClientRect()
  let x, y
  if (side === 'over') {
    // the chosen one lies right on the box, the others open up around it
    const card = el.getBoundingClientRect(), row = (word ?? el.querySelector('.item') ?? el).getBoundingClientRect(), mid = at.top + at.height / 2, down = row.top + row.height / 2 - card.top
    const tall = Math.min(t, high - 20)
    y = clamp(mid - down, 10, high - tall - 10)
    const over = word && !anchor.matches('.pick') && wordIn(anchor) ? wordIn(anchor).getBoundingClientRect().left - (word.children[1].getBoundingClientRect().left - card.left) : at.right - w + rim
    x = clamp(over, 10, wide - w - 10)
    el.style.left = whole(x) + 'px'
    el.style.top = whole(y) + 'px'
    el.scrollTop = down - (mid - y)
    return
  }
  if (side === 'beside') {
    // a gap keeps the two apart, they have the same tone
    const card = from ? boxOf(from) : at, left = card.left - w - 5
    // goes on the way the one before went, so it doesn't land on the first
    const right = card.right + w + 10 < wide && !(from?.dataset.way === 'left' && left >= 10)
    x = right ? card.right + 5 : Math.max(10, left)
    el.dataset.way = right ? 'right' : 'left'
    y = clamp(at.top - 7, 10, high - t - 10)
  } else if (at.width === undefined) {
    x = clamp(at.x, 10, wide - w - 10)
    y = at.y + t + 10 > high ? Math.max(10, at.y - t) : at.y
  } else {
    const below = at.bottom + t + 16 < high || at.top < high / 3
    x = clamp(side === 'end' ? at.right - w : side === 'middle' ? at.left + at.width / 2 - w / 2 : at.left, 10, wide - w - 10)
    y = below ? at.bottom + 7 : Math.max(10, at.top - t - 9)
    // a long list ends inside the window and scrolls
    if (below && y + t > high - 10) el.style.maxHeight = high - y - 10 + 'px'
  }
  el.style.left = whole(x) + 'px'
  el.style.top = whole(y) + 'px'
}

// where it comes from and goes back to: a button, the edge of the list next to it or just the pointer
function source(el, at, anchor, side) {
  let last = null
  const own = getComputedStyle(el).backgroundColor
  return () => {
    if (!anchor) return last ??= at.width === undefined ? { l: at.x - 7, t: at.y - 7, r: at.x + 7, b: at.y + 7, round: 7, tint: own } : { l: at.left, t: at.top, r: at.right, b: at.bottom, round: 12, tint: own }
    const r = anchor.getBoundingClientRect()
    // gone or folded away meanwhile
    if (last && (!anchor.isConnected || !r.width)) return last
    if (side === 'beside') {
      const card = boxOf(anchor.closest('.menu')), right = el.dataset.way !== 'left', x = right ? card.right : card.left
      return last = { l: x - (right ? 14 : 2), r: x + (right ? 2 : 14), t: r.top + 6, b: r.bottom - 6, round: 8, tint: tone(anchor.closest('.menu')) }
    }
    return last = { l: whole(r.left), t: whole(r.top), r: whole(r.right), b: whole(r.bottom), real: { l: r.left, t: r.top, r: r.right, b: r.bottom }, round: Math.min(r.height / 2, parseFloat(getComputedStyle(anchor).borderTopLeftRadius) || 0), tint: tone(anchor, !last) }
  }
}
// a box is gone while its list is open, the list is the box
const hold = (el, on) => {
  el.$held = on
  const slow = /opacity|all/.test(getComputedStyle(el).transitionProperty)
  if (slow) el.style.transition = 'none'
  el.style.opacity = on ? 0 : ''
  if (slow) { getComputedStyle(el).opacity; el.style.transition = '' }
}
const leaving = new Set()

export function popup(el, at, { side = 'start', onclose, dispose, level = 0, enter, leave, keep = false, word, asks = false } = {}) {
  closePopups(level)
  hideTip()
  const back = document.activeElement
  const anchor = at.nodeType ? at : null
  layer().append(el)
  // one that is still on its way back or makes room for the one next to it, this goes on from there
  const heir = anchor && !enter ? [...leaving].find(g => g.anchor === anchor) ?? [...leaving].find(g => g.fresh && g.level === level && g.side === side && g.anchor?.parentElement === anchor.parentElement) : null
  const next = heir && heir.anchor !== anchor, over = side === 'over'
  if (!enter) place(el, anchor ? at.getBoundingClientRect() : at, side, anchor?.closest('.menu'), word, anchor)
  const mine = !enter && el.getBoundingClientRect()
  const covered = mine && (over || side === 'beside' || level) ? open.map(p => p.el).filter(m => { const r = boxOf(m); return r.left < mine.right && r.right > mine.left && r.top < mine.bottom && r.bottom > mine.top }) : []
  let morph = null
  if (enter) enter(el)
  else {
    const spot = source(el, at, anchor, side), from = spot(), take = heir?.morph.state(), first = next && heir.el.firstElementChild?.getBoundingClientRect()
    heir?.kill()
    morph = movers.swell(el, spot, { take: next ? { ...take, now: { ...take.now, p: 100 } } : take, anchor, over, word: over && word, lid: !!anchor && side !== 'beside' && !next, faint: !anchor })
    const d = next ? anchor.getBoundingClientRect().left - heir.anchor.getBoundingClientRect().left : 0
    unfold(el, next && !d ? mine.top : (from.t + from.b) / 2, over && word, next && d ? 26 * Math.sign(d) : 0, asks ? 90 : 0)
    if (next) {
      let old = heir.el.querySelector('.items')
      const was = boxOf(heir.el), wideOld = was.width
      // another kind of box, what was in it keeps its look while it goes
      if (heir.el.className !== el.className) {
        const all = h('div', { class: heir.el.className }, ...heir.el.childNodes), f = () => all.remove()
        Object.assign(all.style, { position: 'absolute', left: ROOM + 'px', bottom: ROOM + 'px', width: wideOld + 'px', height: was.height + 'px', background: 'none', maxHeight: 'none' })
        all.dataset.gone = ''
        all.inert = true
        el.append(all)
        // it goes on from where it was
        const now = all.firstElementChild?.getBoundingClientRect()
        if (first && now) { all.style.left = ROOM + first.left - now.left + 'px'; all.style.bottom = ROOM - first.top + now.top + 'px' }
        animate(all, [{ opacity: 1 }, { opacity: 0 }], 90, { easing: 'linear', fill: 'forwards' }).finished.then(f, f)
        old = null
      }
      if (old) {
        Object.assign(old.style, { position: 'absolute', left: ROOM + 6 + 'px', top: ROOM + 6 + 'px', width: wideOld - 12 + 'px' })
        old.dataset.gone = ''
        old.inert = true
        el.append(old)
        const now = old.getBoundingClientRect()
        if (first) { old.style.left = ROOM + 6 + first.left - now.left + 'px'; old.style.top = ROOM + 6 + first.top - now.top + 'px' }
        const f = () => old.remove()
        animate(old, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translateX(${-16 * Math.sign(d)}px)` }], 80, { easing: 'linear', fill: 'forwards' }).finished.then(f, f)
      }
    }
    if (over) hold(anchor, true)
  }
  for (const m of covered) { m.classList.add('under'); m.classList.toggle('hushed', asks) }
  const p = {
    el, anchor, keep, spot: anchor ? null : at, from: over || side === 'beside' ? null : anchor, born: performance.now(),
    close(swept) {
      // a field still being typed in hands its value over first
      const inside = el.contains(document.activeElement)
      if (keep && inside) document.activeElement.blur()
      dispose?.()
      onclose?.()
      el.style.pointerEvents = 'none'
      el.dataset.gone = ''
      for (const m of covered) m.classList.remove('under', 'hushed')
      // a list still on its way back into a box in here stayed floating there, the box was gone first
      for (const g of [...leaving]) if (g.anchor && el.contains(g.anchor)) g.fade()
      const gone = () => el.remove(), free = () => { if (over) hold(anchor, false) }
      const fade = () => { morph.quit(); free(); animate(el, [{ opacity: 0 }], 110, { fill: 'forwards' }).finished.then(gone, gone) }
      if (leave) leave(el, gone)
      else if (swept) fade()
      else {
        const g = { anchor, level, side, el, morph, fresh: true, fade() { leaving.delete(g); fade() }, kill() { leaving.delete(g); morph.quit(); free(); el.style.visibility = 'hidden'; queueMicrotask(gone) } }
        const chosen = over ? el.$chosen : null
        leaving.add(g)
        queueMicrotask(() => { g.fresh = false })
        morph.back(chosen, (n, home) => {
          leaving.delete(g)
          free()
          gone()
          if (anchor?.isConnected && side !== 'beside' && !over) lands(anchor, home)
        })
      }
      if (inside) { hush = true; back?.focus?.({ preventScroll: true }); hush = false }
    }
  }
  open.push(p)
  return p
}

// takes the push over from the card, only signs do, words would shake
function lands(el, home) {
  if (el.textContent.trim()) return
  const w = home.r - home.l, t = home.b - home.t
  animate(el, [{ transform: 'none' }, { transform: `scale(${1 + 3 / w},${1 - 2.4 / t})`, offset: .3 }, { transform: `scale(${1 - 1 / w},${1 + 1 / t})`, offset: .62 }, { transform: 'none' }], 300, { easing: 'ease-out' })
}

const keyNames = { Return: '↵', Left: '←', Right: '→', Up: '↑', Down: '↓' }
export const prettyKeys = s => (s || '').split(/[;,] ?/)[0].replace(/\b(Return|Left|Right|Up|Down)\b/g, k => keyNames[k])

// marks the engine doesn't know, by action id
export const also = {}

// the engine says checked on some items that can't be, those get no mark
const ticked = i => i?.checkable !== false && i?.checked

// the row that was chosen last, what it opens can come out of it
export const tapped = { time: -1e9 }

// items: engine menu items, or plain { title, run, checked, enabled, subitems }, '-' is a line
// asks: a question, tab goes through its answers too and one of them closes all there is
export function menu(items, at, { side, pick, level = 0, base = level, onclose, focusFirst = false, arrows, cls = '', enter, leave, keep, asks = false } = {}) {
  if (again !== null && at.of === again) return
  let child = null
  let timer = 0
  const born = performance.now()
  const s = scope(() => {
    const list = h('div.items')
    const marks = untracked(() => [...items].some(i => i?.checkable || i?.selectable || ticked(i) || also[i?.id]))
    const el = h((marks ? 'div.menu.marks' : 'div.menu') + cls, { role: 'menu', tabindex: -1 }, list)
    const to = el.$pill = movers.glide(list)
    const rows = []

    const openChild = (row, focus) => {
      clearTimeout(timer)
      if (child?.row === row) { if (focus) child.menu.first(); return }
      closePopups(level + 1)
      child = { row, since: performance.now() }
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
      }, h('span.mark'), h('span', () => item.title), h('span.key', item.note?.nodeType ? item.note : () => parent() ? '' : item.note ?? prettyKeys(item.shortcuts)))
      const mark = row.el.firstChild
      effect(() => {
        const is = ticked(item) || also[item.id]?.() || item.selectable && item.selected
        mark.replaceChildren(...(is ? [icon(item.selectable ? 'dot' : 'check', 14)] : []))
      })
      if (untracked(parent)) row.el.append(icon('right', 14))
      const choose = () => {
        if (item.enabled === false) return
        if (untracked(parent)) {
          // the pointer opened it on its way here, a press right after that meant the same
          if (child?.row === row && (child.pressed || performance.now() - child.since > 450)) { clearTimeout(timer); return closePopups(level + 1) }
          openChild(row, false)
          child.pressed = true
          return
        }
        // it answers right there
        if (item.stay) return item.run()
        el.$chosen = row.el
        Object.assign(tapped, { time: performance.now(), el: row.el, text: row.item.title, at: row.el.getBoundingClientRect(), word: row.el.children[1].getBoundingClientRect() })
        closePopups(asks ? 0 : base)
        item.run ? item.run() : pick?.(item)
      }
      row.choose = choose
      // the second half of a double click, it was meant for the box below
      row.el.addEventListener('click', e => { if (!e.detail || performance.now() - born > 240) choose() })
      row.el.addEventListener('pointerenter', e => {
        // it came to the pointer, not the other way round
        if (performance.now() - born < 400 && !e.movementX && !e.movementY) return
        // a name being typed keeps its place
        if (!el.contains(document.activeElement) || !document.activeElement.matches('input')) row.el.focus({ preventScroll: true })
        else to(row.el)
        clearTimeout(timer)
        timer = setTimeout(() => untracked(parent) && item.enabled !== false ? openChild(row, false) : closePopups(level + 1), child ? 260 : 130)
      })
      row.el.addEventListener('focus', () => to(row.el))
      item.dress?.(row.el)
      rows.push(row)
      list.append(row.el)
    }
    if (list.lastChild?.tagName === 'HR') list.lastChild.remove()
    // over something that is no entry, none is marked
    if (cls) list.addEventListener('pointerover', e => { if (!e.target.closest('.item')) { clearTimeout(timer); to.leave() } })

    let typed = '', typedAt = 0
    el.addEventListener('keydown', e => {
      const i = rows.findIndex(r => r.el === document.activeElement)
      const go = n => rows[(n + rows.length) % rows.length]?.el.focus()
      const row = rows[i]
      e.stopPropagation()
      if (i < 0 && e.key !== 'Escape' && el.contains(e.target) && e.target !== el) return
      if (e.key === 'ArrowDown' || asks && e.key === 'Tab' && !e.shiftKey) go(i + 1)
      else if (e.key === 'ArrowUp' || asks && e.key === 'Tab') go(i < 0 ? rows.length - 1 : i - 1)
      else if (e.key === 'Home') go(0)
      else if (e.key === 'End') go(rows.length - 1)
      else if (e.key === 'ArrowRight') row && row.item.subitems?.length ? openChild(row, true) : arrows?.(1)
      else if (e.key === 'ArrowLeft') level ? closePopups(level) : arrows?.(-1)
      // still held down from before, that is no answer
      else if (e.key === 'Enter' || e.key === ' ') !e.repeat && row && (row.item.subitems?.length ? openChild(row, true) : row.choose())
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
    return { el, first: () => rows[0]?.el.focus(), chosen: () => rows.find(r => r.item.checked || r.item.selected)?.el ?? null }
  })

  const word = side === 'over' ? s.value.chosen() : null
  const p = popup(s.value.el, at, { side, level, enter, leave, keep, word, asks, dispose: s.dispose, onclose: () => { clearTimeout(timer); onclose?.() } })
  focusFirst ? s.value.first() : (word ?? p.el).focus({ preventScroll: true })
  return { ...p, first: s.value.first }
}

// pressed again while it still loads, that takes it back
let coming = null
export async function loads(key, load) {
  if (coming === key) { coming = null; return false }
  // or it got there while the button was still held down
  const there = open.findIndex(p => p.anchor === key || p.spot?.of === key)
  if (there >= 0) { closePopups(there); return false }
  coming = key
  let wanted
  try { await load() } finally { wanted = coming === key; if (wanted) coming = null }
  return wanted
}

// menus the engine builds, loaded right before they show
export async function engineMenu(name, at, prepare, options = {}) {
  const model = engine(name)
  if (!model) return
  prepare?.(model)
  if (!await loads(at.of ?? at, () => model.$call('load'))) return
  const items = model.items ?? []
  if (items.length) menu(items, at, { pick: item => model.$do('handleMenuItem', item.id), ...options })
}

// the pill of glide() lies under one of a few buttons, here a hand pulls it to another one. it's right under the hand, as wide as what it's over,
// and falls into the nearest one when it's let go, w/ the speed it has. pick(i) takes that one, back() lays it where it belongs
export function byHand(host, slide, stops, pick, back) {
  let grab = null, frame = 0, timer = 0, swallow = false
  const mid = b => (b.l + b.r) / 2, high = b => (b.t + b.b) / 2
  function free() { clearTimeout(timer); if (grab?.on) return; host.classList.remove('pulled'); for (const b of stops) b.classList.remove('over') }
  // where it is for a hand at x and y, on more than one line it's on the nearest
  function under(x, y) {
    const { boxes } = grab, near = boxes.reduce((a, b) => Math.abs(high(b) - y) < Math.abs(high(a) - y) - 1 ? b : a), row = boxes.filter(b => Math.abs(b.t - near.t) < 2)
    x = clamp(x, mid(row[0]), mid(row.at(-1)))
    const i = Math.max(0, row.findIndex((b, n) => n === row.length - 1 || x <= mid(row[n + 1]))), a = row[i], b = row[i + 1] ?? a, u = a === b ? 0 : (x - mid(a)) / (mid(b) - mid(a))
    return { l: a.l + (b.l - a.l) * u, r: a.r + (b.r - a.r) * u, t: a.t, b: a.b }
  }
  // the nearest one that can be taken
  function lands(at, ahead = 0) {
    let best = -1, far = Infinity
    grab.boxes.forEach((b, i) => { const d = Math.hypot(mid(b) - mid(at) - ahead, (high(b) - high(at)) * 4); if (!stops[i].disabled && d < far) { best = i; far = d } })
    return best
  }
  function move(time) {
    const dt = clamp((time - grab.last) / 1000, .001, .034), to = under(grab.now.x + grab.off, grab.now.y), at = {}
    // onto another line, or it wasn't under the hand yet: what's missing runs out
    if (grab.to && Math.abs(to.t - grab.to.t) > 1) for (const e in to) grab.rest[e] += grab.to[e] - to[e]
    for (const e in to) at[e] = to[e] + (grab.rest[e] *= Math.exp(-dt / .05))
    grab.speed += ((mid(at) - mid(grab.at)) / dt - grab.speed) * (1 - Math.exp(-dt / .03))
    Object.assign(grab, { last: time, to, at })
    slide.put(at, grab.speed)
    const over = lands(at)
    stops.forEach((b, i) => b.classList.toggle('over', i === over))
    frame = requestAnimationFrame(move)
  }
  function lets(take) {
    const g = grab
    if (g?.on) {
      cancelAnimationFrame(frame)
      const i = take ? lands(g.at, clamp(g.speed * .06, -40, 40)) : -1
      grab = null
      swallow = true
      setTimeout(() => { swallow = false })
      if (i < 0) { free(); back(); return }
      stops.forEach((b, n) => b.classList.toggle('over', n === i))
      slide(stops[i])
      // the engine says yes a moment later, or it doesn't
      timer = setTimeout(() => { free(); back() }, 600)
      pick(i)
    }
    grab = null
  }
  host.addEventListener('pointerdown', e => {
    const b = e.target.closest?.('button')
    if (e.button || grab || !stops.includes(b)) return
    grab = { id: e.pointerId, x: e.clientX, y: e.clientY, from: slide.point(e), on: false }
    // a quick hand is out of it at once
    b.setPointerCapture(e.pointerId)
  })
  host.addEventListener('pointermove', e => {
    if (grab?.id !== e.pointerId) return
    if (!(e.buttons & 1)) return lets(true)
    grab.now = slide.point(e)
    if (grab.on || Math.hypot(e.clientX - grab.x, e.clientY - grab.y) < 4) return
    const at = slide.grip()
    if (!at) { grab = null; return }
    clearTimeout(timer)
    const { x, y } = grab.from, own = x > at.l && x < at.r && y > at.t && y < at.b
    Object.assign(grab, { on: true, boxes: stops.map(slide.box), off: own ? mid(at) - x : 0, at, to: null, speed: 0, last: performance.now() })
    const to = under(grab.now.x + grab.off, grab.now.y)
    grab.rest = Object.fromEntries(Object.keys(to).map(k => [k, at[k] - to[k]]))
    host.classList.add('pulled')
    frame = requestAnimationFrame(move)
  })
  host.addEventListener('pointerup', e => grab?.id === e.pointerId && lets(true))
  for (const n of ['pointercancel', 'lostpointercapture']) host.addEventListener(n, e => grab?.id === e.pointerId && lets(false))
  // pulling isn't pressing
  host.addEventListener('click', e => { if (swallow) { swallow = false; e.stopPropagation(); e.preventDefault() } }, true)
  onCleanup(() => { cancelAnimationFrame(frame); clearTimeout(timer) })
  return { get on() { return !!grab?.on }, free }
}

// ---- parts
export function button(name, label, run, { cls = '', keys, on, enabled, size = 20, text = false, ...props } = {}) {
  return h('button.btn' + (text ? '' : '.icon-only') + cls, {
    'aria-label': label, 'data-tip': text ? null : label, 'data-keys': keys ?? null, onclick: run,
    ...(on ? { class: () => on() ? 'on' : '', 'aria-pressed': () => String(!!on()) } : {}),
    ...(enabled ? { disabled: () => !enabled() } : {}), ...props
  }, name ? icon(name, size) : null, text ? h('span', label) : null)
}

const WAY = 12   // how far its round part goes while it's held
export function toggle(label, get, set) {
  let grab = null, pulled = false, timer = 0
  const el = h('button.switch', { role: 'switch', 'aria-label': label, 'aria-checked': () => String(!!get()), onclick: e => { e.stopPropagation(); if (pulled) { pulled = false; return } set(!untracked(get)) } })
  const free = () => { clearTimeout(timer); if (!grab?.on) el.classList.remove('pulled', 'far') }
  const lets = take => {
    const g = grab
    grab = null
    if (!g?.on) return
    pulled = true
    setTimeout(() => { pulled = false })
    if (!take || g.far === !!untracked(get)) return free()
    // it lies there already, the engine says yes a moment later
    el.style.setProperty('--at', (g.far ? WAY : 0) + 'px')
    timer = setTimeout(free, 600)
    set(g.far)
  }
  el.addEventListener('pointerdown', e => { if (e.button || grab) return; el.setPointerCapture(e.pointerId); grab = { id: e.pointerId, x: e.clientX, from: untracked(get) ? WAY : 0, on: false, far: false } })
  el.addEventListener('pointermove', e => {
    if (grab?.id !== e.pointerId) return
    const by = (e.clientX - grab.x) / (el.getBoundingClientRect().width / el.offsetWidth || 1)
    if (!grab.on) { if (Math.abs(by) < 3) return; grab.on = true; clearTimeout(timer); el.classList.add('pulled') }
    const at = clamp(grab.from + by, 0, WAY)
    grab.far = at > WAY / 2
    el.style.setProperty('--at', at.toFixed(2) + 'px')
    el.classList.toggle('far', grab.far)
  })
  el.addEventListener('pointerup', e => grab?.id === e.pointerId && lets(true))
  for (const n of ['pointercancel', 'lostpointercapture']) el.addEventListener(n, e => grab?.id === e.pointerId && lets(false))
  effect(() => { get(); free() })
  return el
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
