import { still } from './core.js'

// typing, deleting and selecting glide in every text field. the field keeps doing the work, a copy of its words is
// drawn right on top of it while it has the focus: letters fade in and out, the cursor and the marked part slide.
// one that is too long for its field keeps the copy, so it has soft ends and doesn't change when it is clicked

const IN = 180, GLIDE = 32, PICK = 28   // ms, how long a letter takes to come and how fast the rest follows
const COPIED = ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'fontStretch', 'fontVariantNumeric', 'fontFeatureSettings', 'fontVariationSettings', 'fontOpticalSizing', 'letterSpacing', 'wordSpacing', 'textTransform', 'textRendering', 'textAlign']
const EDGES = ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth']
const PLAIN = /^(text|search|)$/
const own = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')
// a tag of its own, or the rules for spans in a row or a heading get at it
const make = (name, ...kids) => { const el = document.createElement('type-bit'); el.className = name; el.append(...kids); return el }
const AIR = 8, TALL = 20, SOFT = 24, clamp = (v, a, b) => Math.min(b, Math.max(a, v))   // px around the field, and how long the ends of a long text fade
const letter = c => !!c && /\S/.test(c)
const all = new WeakMap()
let count = 0

function overlay(input) {
  const line = make('t-line'), copy = make('t-line'), hold = make('t-hold', copy), pick = make('t-pick', hold), caret = make('t-caret'), row = make('t-row', line), view = make('t-view', row), sheet = make('t-sheet', view), el = make('typed', sheet, pick, caret), name = '--typing' + ++count
  el.setAttribute('aria-hidden', 'true')
  let value = '', born = [], fresh = false
  let from = 0, off = 0                // the words behind the last change and how far they still have to go
  let tail = null, at = null, height = 0, bar = null, slid = null, base = null, typed = 0
  let hugs = false, wide = null, after = 0    // a field as wide as its words pushes what stands behind it
  let frame = 0, last = 0, on = false, held = false, spot = '', pad = [0, 0]

  // ---- the words
  function spans(host, now) {
    const out = []
    const run = (a, b) => {
      const into = []
      for (let i = a; i < b;) {
        let j = i + 1
        const alive = now - born[i] < IN
        while (j < b && (alive ? born[j] === born[i] : now - born[j] >= IN)) ++j
        const text = value.slice(i, j)
        if (alive) { const s = make('t-in', text); s.style.animationDelay = born[i] - now + 'ms'; into.push(s) } else into.push(text)
        i = j
      }
      return into
    }
    fresh = born.some(b => now - b < IN)
    out.push(...run(0, off ? from : value.length))
    if (off) { tail = make('t-tail', ...run(from, value.length)); tail.style.left = off + 'px'; out.push(tail) } else tail = null
    host.replaceChildren(...out)
  }
  const words = (now = performance.now()) => spans(line, now)

  // where a place between two letters is, from the left edge of the words, w/o what still slides
  function x(i) {
    if (!value.length) return 0
    const range = document.createRange(), walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT)
    const start = i === 0, want = start ? 1 : i
    let n, before = 0
    while ((n = walker.nextNode())) {
      if (want <= before + n.length) {
        range.setStart(n, want - before - 1); range.setEnd(n, want - before)
        const r = range.getBoundingClientRect(), box = line.getBoundingClientRect()
        return (start ? r.left : r.right) - box.left - (off && want > from ? off : 0)
      }
      before += n.length
    }
    return line.getBoundingClientRect().width
  }

  function sync() {
    const next = own.get.call(input)
    if (next === value) return
    const now = performance.now(), calm = still.peek()
    let p = 0, s = 0
    while (p < value.length && p < next.length && value[p] === next[p]) ++p
    while (s < value.length - p && s < next.length - p && value.at(-1 - s) === next.at(-1 - s)) ++s
    // the same letter twice, the one at the cursor is the new one
    const spot = input.selectionEnd
    if (document.activeElement === input && next.length > value.length && spot !== null && spot >= next.length - value.length) {
      const q = spot - (next.length - value.length)
      if (value.slice(0, q) === next.slice(0, q) && value.slice(q) === next.slice(spot)) { p = q; s = value.length - q }
    }
    const cut = value.slice(p, value.length - s), seen = x(value.length - s) + (off && value.length - s > from ? off : 0), left = cut ? x(p) : 0
    // what was marked goes away together w/ its mark
    if (cut && !calm && !(bar && !bar.out)) {
      const g = make('t-out', cut)
      g.style.left = left + 'px'
      row.append(g)
      g.addEventListener('animationend', () => g.remove())
    }
    born = [...born.slice(0, p), ...Array(next.length - p - s).fill(calm ? -1e9 : now), ...born.slice(value.length - s)]
    value = next
    input.classList.toggle('emptied', !value && !calm)
    off = 0
    words(now)
    const behind = value.length - s
    if (s && !calm) { from = behind; off = seen - x(behind); if (Math.abs(off) < .3) off = 0; if (off) words(now) }
    typed = now
    wake()
  }

  // ---- the mark
  function marks() {
    const a = input.selectionStart, b = input.selectionEnd
    if (!on || a === b || a === null) { if (bar && !bar.out) { bar.out = true; pick.classList.remove('on') } return false }
    const air = Math.min(3, height * .1)
    const to = { l: x(a) - (letter(value[a - 1]) ? 0 : air), r: x(b) + (letter(value[b]) ? 0 : air) }
    if (!bar || bar.out) { bar = { ...to, out: false }; pick.classList.add('on') }
    bar.to = to
    if (bar.text !== value) { bar.text = value; copy.textContent = value }
    return true
  }

  const behind = () => { const out = []; for (let n = input.nextElementSibling; n; n = n.nextElementSibling) if (n !== el) out.push(n); return out }

  function draw(now) {
    frame = 0
    if (!input.isConnected) return drop()
    const dt = last ? clamp(now - last, 0, 50) : 6, calm = still.peek(), near = ms => calm ? 1 : 1 - Math.exp(-dt / ms)
    last = now
    sync()
    let moving = false
    const go = (v, to, ms, stop = .1) => { const n = v + (to - v) * near(ms); if (Math.abs(to - n) < stop) return to; moving = true; return n }

    if (off) { off = go(off, 0, GLIDE); if (off) tail.style.left = off + 'px'; else words(now) }
    if (fresh) { moving = true; if (!born.some(b => now - b < IN)) words(now) }

    // a long text scrolls under the field's edge
    if (on) reveal()
    const scroll = input.scrollLeft
    slid = slid === null ? scroll : go(slid, scroll, GLIDE)
    row.style.transform = copy.style.transform = ''
    const box = el.getBoundingClientRect(), words0 = line.getBoundingClientRect(), lead = words0.left - box.left
    // words in the middle of a field move over by half a letter
    base = base === null ? lead : go(base, lead, GLIDE)
    const shift = base - lead - slid
    row.style.transform = copy.style.transform = shift ? `translateX(${shift}px)` : ''
    if (hugs) {
      if (wide !== null && !calm) after += wide - box.width
      wide = box.width
      after = go(after, 0, GLIDE)
      for (const n of behind()) n.style.translate = after ? after + 'px' : ''
    }

    // cut off softly where there is more, and the end moves w/ what stands behind it
    const long = input.scrollWidth > input.clientWidth + 1, right = box.width + after
    const fl = clamp(slid, 0, SOFT), fr = long ? clamp(input.scrollWidth - input.clientWidth - after - slid, 0, SOFT) : 0
    sheet.style.setProperty('--more', Math.max(AIR, after) + 'px')
    const l0 = pad[0] + Math.min(AIR, fl), r0 = AIR + right - pad[1] + AIR - Math.min(AIR, fr)
    // only the words, the mark keeps its round corners
    sheet.style.maskImage = hold.style.maskImage = fl > .5 || fr > .5 ? `linear-gradient(90deg, transparent ${l0}px, #000 ${l0 + fl}px, #000 ${r0 - fr}px, transparent ${r0}px)` : ''

    const some = marks()
    height = words0.height
    const top = words0.top - box.top
    if (bar && !bar.out) {
      bar.l = go(bar.l, bar.to.l, PICK); bar.r = go(bar.r, bar.to.r, PICK)
      // stays as wide as it was once the field gets smaller, so it fades out in one piece
      pick.style.width = box.width + AIR + Math.max(AIR, after) + 'px'
      copy.style.left = AIR + lead + 'px'
      copy.style.top = TALL + top + 'px'
      const air = Math.min(3, height * .1), l = Math.max(lead + shift + bar.l, long ? pad[0] - air : -AIR), r = Math.min(lead + shift + bar.r, long ? right - pad[1] + air : 1e5)
      pick.style.clipPath = `inset(${TALL + top}px calc(100% - ${AIR + r}px) ${TALL + box.height - top - height}px ${AIR + l}px round ${Math.min(7, height / 4)}px)`
    }

    const here = on && !some && !input.readOnly
    if (here) {
      const x0 = clamp(lead + shift + x(input.selectionEnd ?? value.length), 0, long ? right - pad[1] : 1e5)
      if (at === null) at = x0
      at = go(at, x0, GLIDE)
      caret.style.height = height * .8 + 'px'
      caret.style.transform = `translate(${at}px,${top + height * .1}px)`
    } else at = null
    caret.classList.toggle('on', here)
    if (moving || now - typed < 500) { caret.classList.add('busy'); wake() } else {
      caret.classList.remove('busy'); last = 0
      // the field shows its own words again once nothing moves
      if (!on && !long) drop()
    }
  }

  // the cursor stays in sight w/ a few letters around it, not while the mouse is still marking
  function reveal() {
    const a = input.selectionStart, b = input.selectionEnd, key = [a, b, value.length].join()
    if (held || key === spot || a === null) return
    spot = key
    const max = input.scrollWidth - input.clientWidth
    if (max < 1 || a !== b && !a && b === value.length) return
    const at = x(input.selectionDirection === 'backward' ? a : b), room = input.clientWidth - pad[0] - pad[1], keep = SOFT + 4
    if (at - input.scrollLeft > room - keep) input.scrollLeft = Math.min(max, at - room + keep)
    else if (at - input.scrollLeft < keep) input.scrollLeft = Math.max(0, at - keep)
  }
  const wake = () => { if (!frame) frame = requestAnimationFrame(draw) }
  const stir = () => { typed = performance.now(); wake() }

  function look() {
    const s = getComputedStyle(input)
    for (const p of COPIED) el.style[p] = s[p]
    // one that has the colour of what is around it goes along when the theme changes
    const seen = input.classList.contains('typing') ? '' : s.color
    if (seen) el.style.color = seen === getComputedStyle(input.parentElement).color ? '' : seen
    for (const p of EDGES) view.style[p] = s[p]
    pad = [parseFloat(s.paddingLeft) + parseFloat(s.borderLeftWidth), parseFloat(s.paddingRight) + parseFloat(s.borderRightWidth)]
    view.style.justifyContent = { center: 'safe center', right: 'flex-end', end: 'flex-end' }[s.textAlign] ?? ''
    el.style.zIndex = s.zIndex
    hugs = s.fieldSizing === 'content'
    input.style.anchorName = name
    el.style.setProperty('position-anchor', name)
    wake()
  }
  // right away, or it stands at its new place for a frame before it starts to glide
  const size = new ResizeObserver(() => { if (input.isConnected) look(); cancelAnimationFrame(frame); draw(performance.now()) })
  const press = () => { held = true; addEventListener('pointerup', free, true); addEventListener('pointercancel', free, true) }
  const free = () => { held = false; removeEventListener('pointerup', free, true); removeEventListener('pointercancel', free, true); stir() }
  const watched = ['input', 'keydown', 'keyup', 'pointerdown', 'pointerup', 'pointermove', 'select', 'scroll', 'wheel']

  function drop() {
    if (!el.parentNode && !all.has(input)) return
    cancelAnimationFrame(frame); frame = 0
    size.disconnect()
    for (const e of watched) input.removeEventListener(e, stir)
    input.removeEventListener('pointerdown', press)
    for (const n of behind()) n.style.translate = ''
    delete input.value
    input.classList.remove('typing', 'emptied')
    input.style.anchorName = ''
    el.remove()
    all.delete(input)
  }

  return {
    stir,
    start(focused = true) {
      on = focused
      spot = ''
      if (el.isConnected) return stir()
      value = own.get.call(input)
      born = Array(value.length).fill(-1e9)
      look()
      words()
      input.after(el)
      input.classList.add('typing')
      // the app may put something in while it is open
      Object.defineProperty(input, 'value', { configurable: true, enumerable: true, get: () => own.get.call(input), set(v) { own.set.call(input, v); wake() } })
      input.addEventListener('pointerdown', press)
      for (const e of watched) input.addEventListener(e, stir, { passive: true })
      typed = performance.now()
      draw(typed)
      // not from inside of another observer, the browser complains about a loop then
      requestAnimationFrame(() => { if (el.isConnected) size.observe(input) })
    },
    stop() {
      on = false
      if (!input.isConnected) return drop()
      input.scrollLeft = 0
      stir()
    }
  }
}

// ---- text that can only be read, one soft bar per line follows the pointer
function marking() {
  const TEXT = '.rich, .details, .sample, .found small'
  const shown = new Map()
  let frame = 0, last = 0, due = false, jump = false
  const wake = () => { if (!frame) frame = requestAnimationFrame(step) }
  const later = e => { if (e.type === 'scroll' && !shown.size) return; due = true; if (e.type !== 'selectionchange') jump = true; wake() }

  // piece by piece, a paragraph that is marked as a whole would come as one big box
  function* pieces(range) {
    const from = range.commonAncestorContainer, walker = document.createTreeWalker(from, NodeFilter.SHOW_TEXT), r = document.createRange()
    for (let n = from.nodeType === 3 ? from : walker.nextNode(); n; n = walker.nextNode()) {
      if (!range.intersectsNode(n)) continue
      r.setStart(n, n === range.startContainer ? range.startOffset : 0)
      r.setEnd(n, n === range.endContainer ? range.endOffset : n.length)
      if (!r.collapsed) yield* r.getClientRects()
    }
  }
  function lines(range, host) {
    const o = host.getBoundingClientRect(), out = []
    for (const r of pieces(range)) {
      if (r.height < 4 || !r.width || r.bottom < -200 || r.top > innerHeight + 200) continue
      const l = out.find(l => Math.abs(l.t + l.h / 2 - (r.top - o.top + r.height / 2)) < l.h / 2)
      if (!l) out.push({ l: r.left - o.left, r: r.right - o.left, t: r.top - o.top, h: r.height })
      else { l.l = Math.min(l.l, r.left - o.left); l.r = Math.max(l.r, r.right - o.left) }
    }
    return out
  }
  function read() {
    const sel = getSelection(), whole = sel.rangeCount && !sel.isCollapsed ? sel.getRangeAt(0) : null, now = new Set()
    for (const el of whole ? document.querySelectorAll(TEXT) : []) {
      if (!whole.intersectsNode(el) || el.parentElement.closest(TEXT)) continue
      const range = document.createRange()
      range.selectNodeContents(el)
      if (el.contains(whole.startContainer)) range.setStart(whole.startContainer, whole.startOffset)
      if (el.contains(whole.endContainer)) range.setEnd(whole.endContainer, whole.endOffset)
      let s = shown.get(el)
      if (!s) { shown.set(el, s = { host: make('t-marks'), bars: [] }); s.host.setAttribute('aria-hidden', 'true'); el.append(s.host) }
      const free = [...s.bars]
      s.bars = lines(range, s.host).map(to => {
        const i = free.findIndex(b => Math.abs(b.to.t - to.t) < to.h / 2)
        if (i >= 0) { const [b] = free.splice(i, 1); b.to = to; return b }
        const b = { ...to, to, el: make('t-mark') }
        s.host.append(b.el)
        return b
      })
      for (const b of free) fade(b.el)
      now.add(el)
    }
    for (const [el, s] of shown) if (!now.has(el)) { shown.delete(el); for (const b of s.bars) fade(b.el); setTimeout(() => s.host.remove(), 240) }
  }
  function fade(el) { el.classList.add('gone'); setTimeout(() => el.remove(), 220) }
  function step(now) {
    frame = 0
    if (due) { due = false; read() }
    const k = still.peek() || jump ? 1 : 1 - Math.exp(-(last ? Math.min(now - last, 50) : 6) / PICK)
    let moving = false
    jump = false
    last = now
    for (const s of shown.values()) for (const b of s.bars) {
      for (const p of ['l', 'r', 't', 'h']) { const d = b.to[p] - b[p]; if (Math.abs(d) < .2) b[p] = b.to[p]; else { b[p] += d * k; moving = true } }
      const key = [b.l, b.t, b.r, b.h].join()
      if (b.key !== key) { b.key = key; b.el.style.transform = `translate(${b.l - 2}px,${b.t}px)`; b.el.style.width = b.r - b.l + 4 + 'px'; b.el.style.height = b.h + 'px' }
    }
    if (moving) wake(); else last = 0
  }
  document.addEventListener('selectionchange', later)
  document.addEventListener('scroll', later, { capture: true, passive: true })
  addEventListener('resize', later)
}

const able = CSS.supports('left: anchor(left)')
const over = input => { let o = all.get(input); if (!o) all.set(input, o = overlay(input)); return o }

// a field that may be too short for its words gets its soft ends w/o being clicked, call what comes back after each change
export function softEnds(input) {
  if (!able) return () => {}
  const check = () => { if (input.isConnected && input.offsetWidth && !all.has(input) && input.scrollWidth > input.clientWidth + 1) over(input).start(false) }
  new ResizeObserver(check).observe(input)
  return check
}

export function smoothTyping() {
  if (!able) return
  const fits = e => e instanceof HTMLInputElement && PLAIN.test(e.type)
  document.addEventListener('focusin', e => { if (fits(e.target)) over(e.target).start() })
  document.addEventListener('focusout', e => all.get(e.target)?.stop())
  document.addEventListener('selectionchange', () => all.get(document.activeElement)?.stir())
  marking()
}
