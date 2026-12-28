import { h, animate } from './core.js'
import { clamp, textField } from './kit.js'

// the eq, the sound itself from deep to high. a part of it is pulled bigger to hear more of it and pushed smaller to hear less,
// what was added is pink. ten parts an octave apart, or all 31 when asked

export const BANDS = 31, MOST = 25            // how far one band goes, dB
const NEAR = 12, FINE = .5                    // how far a hand gets when nothing is above that, and in which steps, dB
const TOP = 48, UNDER = 40                    // px over it for the numbers and under it for the names
const BARS = 62, QUIET = 50                   // two for every band, and how far down it is still drawn, dB
const NAMES = '20 25 31 40 50 63 80 100 125 160 200 250 315 400 500 630 800 1k 1.3k 1.6k 2k 2.5k 3.2k 4k 5k 6.3k 8k 10k 12.5k 16k 20k'.split(' ')
const FIRST = 2, LAST = 29, EVERY = 3
const octave = i => i >= FIRST && i <= LAST && (i - FIRST) % EVERY === 0
const nearest = i => clamp(Math.round((i - FIRST) / EVERY) * EVERY + FIRST, FIRST, LAST)
// what one hears there, 31 hz to 16 khz
const CALLED = ['Rumble', 'Deep bass', 'Bass', 'Warmth', 'Body', 'Voice', 'Voice', 'Clarity', 'S sounds', 'Air']
const called = i => CALLED[(nearest(i) - FIRST) / EVERY]
const lerp = (a, b, v) => a + (b - a) * v
const long = i => NAMES[i].endsWith('k') ? NAMES[i].slice(0, -1) + ' kHz' : NAMES[i] + ' Hz'
export const signed = (v, n = 0) => (+v.toFixed(n) > 0 ? '+' : +v.toFixed(n) < 0 ? '−' : '') + Math.abs(v).toFixed(n)

// with ten of them the bands in between come along, less the further away they are. what was set band by band stays in it
export function setBand(i, db, base, goals, alone) {
  const d = clamp(db, -MOST, MOST) - base[i]
  for (let j = 0; j < BANDS; ++j) {
    const share = alone ? +(j === i) : i === FIRST && j < i || i === LAST && j > i ? 1 : Math.max(0, 1 - Math.abs(j - i) / EVERY)
    goals[j] = clamp(base[j] + d * share, -MOST, MOST)
  }
}

export function shaper({ goals, colors, wake, ready, onset, onlit }) {
  let W = 0, tall = 0, half = 1, mid = 0, dpr = 1, on = false, full = false, count = BANDS, ends = null, held = null, last = 17, over = -1, reads = NEAR
  let loudest = null, plays = false, grown = 0
  const canvas = h('canvas', { 'aria-hidden': 'true' }), g = canvas.getContext('2d')
  const units = h('div.units', { 'aria-hidden': 'true' }, h('span', 'dB'), h('span', 'Hz'))
  const all = NAMES.map((name, i) => {
    const tag = h('button.tag.num', { tabindex: -1, 'aria-label': 'Type a value for ' + long(i) }), tagged = h('div.tagged', tag)
    const grip = h('div.grip', { role: 'slider', tabindex: 0, 'aria-label': called(i) + ', ' + long(i), 'aria-orientation': 'vertical', 'aria-valuemin': -MOST, 'aria-valuemax': MOST })
    const o = { i, el: h('div.band', grip, tagged, h('b.num', name)), grip, tag, tagged, x: 0, vx: 0, here: false, said: null }
    tag.onclick = () => type(o)
    grip.addEventListener('focus', () => { last = i; if (grip.matches(':focus-visible')) over = i; mark() })
    grip.addEventListener('blur', () => { if (over === i) over = -1; mark() })
    return o
  })
  const el = h('div.bands', canvas, units, all.map(o => o.el))
  // base is how loud it is there, was is how high that is drawn, high is what it will be, all of them move on their own
  const bars = Array.from({ length: BARS }, (_, i) => ({ at: (i + .5) / 2 - .5, base: 0, live: 0, was: 0, vwas: 0, high: 0, vhigh: 0, lit: 1 }))

  const shown = o => (full || octave(o.i)) && o.i < count
  const row = () => all.filter(shown)
  const place = o => (o.i + .5) * W / BANDS
  const at = x => row().reduce((a, b) => Math.abs(place(b) - x) < Math.abs(place(a) - x) ? b : a)
  const set = (o, db, base, done = true) => { last = o.i; onset(o.i, clamp(db, -MOST, MOST), base ?? goals.slice(), done, full); mark() }
  const step = v => Math.round(v / FINE) * FINE

  // the one that is meant, the rest of the sound steps back. when they are close together only that one shows its number
  function mark() {
    const lit = held?.o.i ?? over, now = lit < 0 ? last : lit
    for (const o of all) { o.el.classList.toggle('lit', o.i === lit); o.el.classList.toggle('near', o.i === now); o.el.classList.toggle('beside', Math.abs(o.i - now) === 1) }
    onlit(lit < 0 ? '' : called(lit))
    wake()
  }

  // ---- the hand on the sound, away from the middle is more of it
  const spot = e => { const r = el.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top - mid] }
  el.addEventListener('pointerdown', e => {
    if (e.button || !on || ends || !ready() || e.target.closest('.tag, input')) return
    e.stopPropagation()
    const [x, y] = spot(e), o = at(x)
    el.setPointerCapture(e.pointerId)
    held = { o, side: y > 14 ? -1 : 1, db: goals[o.i], from: y, before: y, base: goals.slice(), now: goals[o.i], moved: false }
    el.classList.add('held')
    mark()
  })
  el.addEventListener('pointermove', e => {
    const [x, y] = spot(e)
    if (!held) { const i = at(x).i; if (i !== over) { over = i; mark() } return }
    if (!held.moved && Math.abs(y - held.from) < 2) return
    held.moved = true
    // w/ shift it goes in small steps
    held.db = clamp(held.db + (held.before - y) * held.side * (e.shiftKey ? .15 : 1) * reads / half, -reads, reads)
    held.before = y
    held.now = e.shiftKey ? Math.round(held.db * 10) / 10 : Math.abs(held.db) < .4 ? 0 : step(held.db)
    set(held.o, held.now, held.base, false)
  })
  el.addEventListener('pointerleave', () => { if (!held && over >= 0) { over = -1; mark() } })
  const up = e => {
    if (!held) return
    const { o, now, base, moved } = held, [x, y] = spot(e)
    held = null
    over = e.pointerType === 'mouse' && x >= 0 && x <= W && y > -mid && y < tall - mid ? at(x).i : -1
    el.classList.remove('held')
    moved ? set(o, now, base) : mark()
  }
  el.addEventListener('pointerup', up)
  el.addEventListener('pointercancel', up)
  el.addEventListener('dblclick', e => { if (ready() && !e.target.closest('.tag, input')) set(at(spot(e)[0]), 0) })
  el.addEventListener('wheel', e => {
    e.preventDefault()
    if (!ready() || held) return
    const o = at(spot(e)[0])
    set(o, step(goals[o.i]) - Math.sign(e.deltaY) * FINE)
  }, { passive: false })
  // the number itself can be typed
  function type(o) {
    if (o.el.querySelector('input') || !ready()) return
    last = o.i; mark()
    const close = () => { field.remove(); o.tag.style.display = ''; wake() }
    const field = textField(String(+goals[o.i].toFixed(1)), { cls: '.edit.num', label: long(o.i) + ', dB', onset(v) { close(); const n = parseFloat(v.replace(',', '.').replace('−', '-')); if (Number.isFinite(n)) set(o, Math.round(n * 10) / 10) }, oncancel: close })
    o.tag.style.display = 'none'
    o.tagged.append(field)
  }

  // ---- the sound
  const db = at => { const a = clamp(Math.floor(at), 0, BANDS - 1), b = Math.min(a + 1, BANDS - 1); return lerp(goals[a], goals[b], clamp(at - a, 0, 1)) }
  function wave(dt, calm, left = 1) {
    let moves = false
    const lit = held?.o.i ?? over, room = half, n = Math.ceil(dt / .008), d = dt / n
    bars.forEach((b, i) => {
      // it grows out of the line where the ball came down
      const there = loudest !== null && (calm || grown > Math.abs(i - BARS / 2) * .0085), v = there ? clamp(db(b.at) / reads, -1, 1) : 0
      const was = there ? (2.5 + (plays ? b.live : b.base) ** 1.15 * room * .68) * left : 0
      const high = v > 0 ? lerp(was, room * left, v) : was * (1 + v * .93)
      const [f, c] = plays || held ? [900, 54] : [330, 31]
      for (let s = 0; s < n; ++s) {
        b.vwas += ((was - b.was) * f - b.vwas * c) * d; b.was += b.vwas * d
        b.vhigh += ((high - b.high) * f - b.vhigh * c) * d; b.high += b.vhigh * d
      }
      if (calm || left < 1) { b.was = was; b.high = high; b.vwas = b.vhigh = 0 }
      const to = lit < 0 ? 1 : .26 + .74 * clamp((full ? 1.3 : 2.6) - Math.abs(b.at - lit), 0, 1)
      b.lit = calm ? to : lerp(b.lit, to, 1 - Math.exp(-dt * 15))
      if (loudest !== null && (!there || Math.abs(high - b.high) > .04 || Math.abs(was - b.was) > .04 || Math.abs(b.vhigh) > 1 || Math.abs(to - b.lit) > .004)) moves = true
    })
    return moves
  }
  function draw() {
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    g.clearRect(0, 0, W, tall)
    const gap = W / BARS, w = Math.min(8, gap * .62)
    const pill = (x, high, color, a) => { if (high < .3) return; g.globalAlpha = a; g.fillStyle = color; g.beginPath(); g.roundRect(x - w / 2, mid - high, w, high * 2, w / 2); g.fill() }
    bars.forEach((b, i) => {
      const x = (i + .5) * gap, was = Math.max(0, b.was), high = Math.max(0, b.high)
      if (high > was + .5) {
        pill(x, high, colors.pastel, b.lit)
        // grey over pink turns into a dirty rose on white, so the pink is only what sticks out
        if (colors.light) { g.globalCompositeOperation = 'destination-out'; pill(x, was, '#000', 1); g.globalCompositeOperation = 'source-over' }
      }
      else if (was > high + .5) pill(x, was, colors.full, b.lit * .16)
      pill(x, Math.min(was, high), colors.full, b.lit)
    })
    g.globalAlpha = 1
  }

  return {
    el,
    get held() { return !!held },
    size(w, high) {
      W = w; tall = high; half = Math.max(20, (tall - TOP - UNDER) / 2); mid = TOP + half; dpr = devicePixelRatio || 1
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(tall * dpr)
      canvas.style.width = canvas.width / dpr + 'px'; canvas.style.height = canvas.height / dpr + 'px'
      el.style.setProperty('--mid', mid + 'px'); el.style.setProperty('--half', half + 'px')
      el.classList.toggle('tight', W / row().length < 40)
      for (const o of all) o.el.style.transform = `translateX(${place(o).toFixed(2)}px)`
      return mid
    },
    mark,
    count(n) { if (n && n !== count) { count = n; wake() } },
    // ten or all 31
    show(v) {
      if (v === full) return
      full = v
      if (!shown(all[last])) last = nearest(last)
      el.classList.toggle('tight', W / row().length < 40)
      mark()
    },
    // what it sounds like, all of it or what is heard right now
    sound(list, live = false) {
      if (!list?.length) return
      if (!live) loudest = Math.max(...list)
      if (loudest === null) return
      bars.forEach((b, i) => { b.live = clamp((list[i] - loudest + QUIET) / QUIET, 0, 1.15); if (!live) b.base = b.live })
      wake()
    },
    plays(v) { plays = v; wake() },
    grow() { on = true; grown = 0; mark() },
    shrink(then) { ends = { t: 0, then }; for (const o of all) o.el.classList.remove('here'); animate(units, [{ opacity: 1 }, { opacity: 0 }], 110, { fill: 'forwards' }) },
    nudge(name) {
      const r = row(), o = r.find(o => o.grip === document.activeElement) ?? r.find(o => o.i === last) ?? r[0], side = { ArrowRight: 1, ArrowLeft: -1 }[name], d = { ArrowUp: FINE, ArrowDown: -FINE, PageUp: 3, PageDown: -3 }[name]
      if (side) return r[clamp(r.indexOf(o) + side, 0, r.length - 1)].grip.focus()
      o.grip.focus()
      if (d) set(o, step(goals[o.i]) + d)
      else if (name === 'Home' || name === 'End') set(o, name === 'Home' ? -NEAR : NEAR)
      else if (name === 'Delete' || name === 'Backspace') set(o, 0)
    },
    step(dt, calm) {
      if (ends) {
        const u = Math.min(1, (ends.t += dt) / .17)
        wave(dt, calm, 1 - u * u)
        if (u >= 1) { const { then } = ends; ends = null; on = false; then() }
        return true
      }
      if (!on) return false
      grown += dt
      // typed above 12 dB everything makes room, so the highest one still fits
      if (!held) reads = all.some(o => shown(o) && Math.abs(goals[o.i]) > NEAR + .01) ? MOST : NEAR
      let moves = wave(dt, calm)
      for (const o of all) {
        const is = shown(o)
        if (is === o.here) continue
        if (is && !calm && grown < .12 + Math.abs(place(o) - W / 2) / W * .55) { moves = true; continue }
        o.here = is
        o.el.classList.toggle('here', is)
      }
      return moves
    },
    paint() {
      draw()
      for (const o of all) {
        const v = Math.round(goals[o.i] * 10) / 10
        if (v === o.said) continue
        o.said = v
        o.tag.textContent = v ? signed(v, 1) : '0'
        o.el.classList.toggle('none', !v)
        o.grip.setAttribute('aria-valuenow', v); o.grip.setAttribute('aria-valuetext', signed(v, 1) + ' dB')
      }
    }
  }
}
