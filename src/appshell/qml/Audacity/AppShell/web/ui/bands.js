import { h, animate, still } from './core.js'
import { clamp, textField } from './kit.js'

// the eq, ten faders an octave apart, up is louder and down is quieter, 0 is the line in the middle. the same row shows all 31 when asked

export const BANDS = 31, MOST = 25            // how far one band goes, dB
const NEAR = 12, FINE = .5                    // how far the faders go when nothing is above that, and in which steps, dB
const TOP = 48, UNDER = 40                    // px over them for the numbers and under them for the names
const NAMES = '20 25 31 40 50 63 80 100 125 160 200 250 315 400 500 630 800 1k 1.3k 1.6k 2k 2.5k 3.2k 4k 5k 6.3k 8k 10k 12.5k 16k 20k'.split(' ')
const FIRST = 2, LAST = 29, EVERY = 3
const octave = i => i >= FIRST && i <= LAST && (i - FIRST) % EVERY === 0
const nearest = i => clamp(Math.round((i - FIRST) / EVERY) * EVERY + FIRST, FIRST, LAST)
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

export function faders({ goals, wake, ready, onset }) {
  let W = 0, half = 1, mid = 0, on = false, full = false, count = BANDS, joins = null, held = null, last = 17, over = -1, span = NEAR, reads = 0
  const scale = h('div.scale.num', { 'aria-hidden': 'true' }, h('span', 'dB'), h('span'), h('span', '0'), h('span'), h('span', 'Hz'))
  const all = NAMES.map((name, i) => {
    const fill = h('i.fill'), rail = h('div.rail', fill), tag = h('button.tag.num', { tabindex: -1, 'aria-label': 'Type a value for ' + long(i) }), tagged = h('div.tagged', tag), b = h('b.num', name)
    const bob = h('div.bob', { role: 'slider', tabindex: 0, 'aria-label': long(i), 'aria-orientation': 'vertical', 'aria-valuemin': -MOST, 'aria-valuemax': MOST }, h('i'))
    const o = { i, el: h('div.fader', rail, bob, tagged, b), fill, bob, tag, tagged, x: 0, vx: 0, y: 0, vy: 0, here: false, rides: false, there: false, said: null }
    tag.onclick = () => type(o)
    bob.addEventListener('focus', () => { last = i; mark() })
    o.el.style.display = 'none'
    return o
  })
  const el = h('div.faders', scale, all.map(o => o.el))
  const shown = o => (full || octave(o.i)) && o.i < count
  const row = () => all.filter(shown)
  const place = o => { const r = row(), k = r.indexOf(shown(o) ? o : all[nearest(o.i)]); return (k + .5) * W / r.length }
  const goal = o => held?.o === o ? held.y : -goals[shown(o) ? o.i : nearest(o.i)] / span * half
  const at = x => { const r = row(); return r[clamp(Math.floor(x / W * r.length), 0, r.length - 1)] }
  const set = (o, db, base, done = true) => { last = o.i; mark(); onset(o.i, clamp(db, -MOST, MOST), base ?? goals.slice(), done, full); wake() }
  const round = v => Math.abs(v) < .4 ? 0 : Math.round(v / FINE) * FINE

  // the one that is meant, when they are close together only that one shows its number
  function mark() {
    const lit = held?.o.i ?? over, now = lit < 0 ? last : lit
    for (const o of all) { o.el.classList.toggle('lit', o.i === lit); o.el.classList.toggle('near', o.i === now); o.el.classList.toggle('beside', Math.abs(o.i - now) === 1) }
  }
  // above 12 dB they all make room, so the highest one still fits
  function reach() {
    if (held) return
    let most = 0
    for (const o of all) if (shown(o)) most = Math.max(most, Math.abs(goals[o.i]))
    const to = most > NEAR + .01 ? MOST : NEAR
    if (to === reads) return
    reads = to
    scale.children[1].textContent = '+' + to; scale.children[3].textContent = '−' + to
  }

  // ---- the hand on them
  const spot = e => { const r = el.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top - mid] }
  el.addEventListener('pointerdown', e => {
    if (e.button || !on || joins || !ready() || e.target.closest('.tag, input')) return
    e.stopPropagation()
    const [x, y] = spot(e), o = at(x), onit = e.target.closest('.bob') === o.bob
    if (Math.abs(y) > half + 18) return
    el.setPointerCapture(e.pointerId)
    held = { o, y: o.y, to: onit ? o.y : y, from: y, before: y, base: goals.slice(), now: goals[o.i], moved: !onit }
    o.el.classList.add('held')
    el.classList.add('held')
    mark()
    if (!onit) follow()
    wake()
  })
  el.addEventListener('pointermove', e => {
    const [x, y] = spot(e)
    if (!held) { const i = at(x).i; if (i !== over) { over = i; mark() } return }
    if (!held.moved && Math.abs(y - held.from) < 2) return
    held.moved = true
    // w/ shift it goes in small steps
    held.to += (y - held.before) * (e.shiftKey ? .15 : 1)
    held.before = y
    held.fine = e.shiftKey
    follow()
  })
  el.addEventListener('pointerleave', () => { over = -1; mark() })
  function follow() {
    const { o, to, base, fine } = held, db = -clamp(to, -half, half) / half * reads
    held.now = fine ? Math.round(db * 10) / 10 : round(db)
    // past the ends it gives a little
    held.y = Math.abs(to) > half ? Math.sign(to) * (half + 9 * (1 - Math.exp((half - Math.abs(to)) / 40))) : held.now || fine ? to : 0
    set(o, held.now, base, false)
  }
  const up = () => {
    if (!held) return
    const { o, now, base, moved } = held
    held = null
    mark()
    o.el.classList.remove('held')
    el.classList.remove('held')
    moved ? set(o, now, base) : wake()
  }
  el.addEventListener('pointerup', up)
  el.addEventListener('pointercancel', up)
  el.addEventListener('dblclick', e => { if (ready() && !e.target.closest('.tag, input')) set(at(spot(e)[0]), 0) })
  el.addEventListener('wheel', e => {
    e.preventDefault()
    if (!ready() || held) return
    const o = at(spot(e)[0])
    set(o, Math.round(goals[o.i] / FINE) * FINE - Math.sign(e.deltaY) * FINE)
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

  return {
    el,
    get held() { return !!held },
    size(w, tall) {
      W = w; half = Math.max(20, (tall - TOP - UNDER) / 2); mid = TOP + half
      el.style.setProperty('--mid', mid + 'px'); el.style.setProperty('--half', half + 'px')
      el.classList.toggle('tight', W / row().length < 40)
      if (on && !joins) for (const o of all) { o.x = place(o); o.y = goal(o); o.vx = o.vy = 0 }
      return mid
    },
    count(n) { if (n && n !== count) { count = n; wake() } },
    // ten or all 31, the others come out of the one next to them
    show(v) {
      if (v === full) return
      full = v
      if (!shown(all[last])) last = nearest(last)
      el.classList.toggle('tight', W / row().length < 40)
      mark()
      wake()
    },
    split() {
      on = true
      for (const o of all) Object.assign(o, { x: W / 2, vx: 0, y: 0, vy: 0, here: false, rides: true })
      mark()
    },
    join(then) { joins = { t: 0, from: all.map(o => [o.x, o.y]), then }; for (const o of all) o.el.classList.remove('here'); animate(scale, [{ opacity: 1 }, { opacity: 0 }], 110, { fill: 'forwards' }) },
    nudge(name) {
      const r = row(), o = r.find(o => o.bob === document.activeElement) ?? r.find(o => o.i === last) ?? r[0], side = { ArrowRight: 1, ArrowLeft: -1 }[name], d = { ArrowUp: FINE, ArrowDown: -FINE, PageUp: 3, PageDown: -3 }[name]
      if (side) return r[clamp(r.indexOf(o) + side, 0, r.length - 1)].bob.focus()
      o.bob.focus()
      if (d) set(o, Math.round(goals[o.i] / FINE) * FINE + d)
      else if (name === 'Home' || name === 'End') set(o, name === 'Home' ? -NEAR : NEAR)
      else if (name === 'Delete' || name === 'Backspace') set(o, 0)
    },
    step(dt, calm, string) {
      if (joins) {
        const j = joins, u = Math.min(1, (j.t += dt) / .19), e = u * u
        all.forEach((o, i) => { o.x = lerp(j.from[i][0], W / 2, e); o.y = lerp(j.from[i][1], 0, Math.min(1, u * 1.5) ** 2) })
        if (u >= 1) { joins = null; on = false; j.then() }
        return true
      }
      if (!on) return false
      let moves = false
      reach()
      span = calm || Math.abs(reads - span) < .02 ? reads : lerp(span, reads, 1 - Math.exp(-dt * 13))
      if (span !== reads) moves = true
      const n = Math.ceil(dt / .004), d = dt / n
      for (const o of all) {
        const is = shown(o)
        if (!is && !o.there) { o.x = place(o); o.y = goal(o); o.vx = o.vy = 0; if (!o.rides) continue }
        const to = place(o), [f, c] = held?.o === o ? [1500, 74] : [260, 29]
        for (let i = 0; i < n; ++i) {
          o.vx += ((to - o.x) * 150 - o.vx * 23) * d; o.x += o.vx * d
          if (!o.rides) { o.vy += ((goal(o) - o.y) * f - o.vy * c) * d; o.y += o.vy * d }
        }
        if (calm) { o.x = to; o.vx = 0; o.rides = false; o.y = goal(o); o.vy = 0 }
        // on their way out they ride on the line, then every one gets its fader
        if (o.rides) { o.y = string.out(clamp(o.x, 0, W)); moves = true }
        const near = Math.abs(to - o.x) < 9
        if (is && near && !o.here) { o.here = true; o.rides = false; o.el.classList.add('here') }
        if (!is) { if (o.here) { o.here = false; o.el.classList.remove('here') } if (Math.abs(to - o.x) < 1 || o.rides) { o.there = false; o.rides = false; o.el.style.display = 'none'; continue } }
        if (is && !o.there) { o.there = true; o.el.style.display = '' }
        if (Math.abs(to - o.x) < .05 && Math.abs(o.vx) < 2 && !o.rides && Math.abs(goal(o) - o.y) < .05 && Math.abs(o.vy) < 2) { o.x = to; o.y = goal(o); o.vx = o.vy = 0 } else moves = true
      }
      return moves
    },
    paint() {
      for (const o of all) {
        if (!o.there) continue
        const fast = still.peek() ? 0 : Math.min(.2, Math.hypot(o.vx, o.vy) / 7000), turn = Math.atan2(o.vy, o.vx)
        o.el.style.transform = `translateX(${o.x.toFixed(2)}px)`
        o.bob.style.transform = `translateY(${o.y.toFixed(2)}px)` + (fast > .002 ? ` rotate(${turn.toFixed(3)}rad) scale(${(1 + fast).toFixed(4)},${(1 - fast * .7).toFixed(4)}) rotate(${(-turn).toFixed(3)}rad)` : '')
        const y = clamp(o.y, -half, half)
        o.fill.style.transform = `translateY(${Math.min(y, 0).toFixed(2)}px)`
        o.fill.style.height = Math.abs(y).toFixed(2) + 'px'
        const v = Math.round(goals[o.i] * 10) / 10
        if (v === o.said) continue
        o.said = v
        o.tag.textContent = signed(v, v % 1 ? 1 : 0)
        o.tag.classList.toggle('none', !v)
        o.bob.setAttribute('aria-valuenow', v); o.bob.setAttribute('aria-valuetext', signed(v, 1) + ' dB')
      }
    }
  }
}
