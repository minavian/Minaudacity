import { h, signal, animate, still, untracked } from './core.js'
import { clamp, textField, SPRING } from './kit.js'
import { number, row } from './form.js'
import { LOOKS } from './wire.js'

// the eq in three words. they sit on the line and are pulled up for more and down for less, all 31 bands are behind the dots

export const BANDS = 31, MOST = 25            // how far one band goes, dB
const FAR = 12                                // how far a word goes by hand, more than that sounds broken
const BALL = 30
const PLACES = [                              // where it sits on the line, on which band that is, and the bands that say how far up it is
  { name: 'Bass', x: .13, at: 4, from: 0, to: 6 },
  { name: 'Voice', x: .5, at: 16.5, from: 13, to: 20 },
  { name: 'Treble', x: .87, at: 28, from: 26, to: 30 }
]
const smooth = v => { v = clamp(v, 0, 1); return v * v * (3 - 2 * v) }
const lerp = (a, b, v) => a + (b - a) * v
export const signed = (v, n = 0) => (+v.toFixed(n) > 0 ? '+' : +v.toFixed(n) < 0 ? '−' : '') + Math.abs(v).toFixed(n)

// up to 90 hz it is all bass, 360 hz to 2.3 khz all voice, from 8 khz on all treble, one runs into the next in between
const low = i => 1 - smooth((i - 6.5) / 6), high = i => smooth((i - 20.5) / 5.5)
const SHARE = [low, i => 1 - low(i) - high(i), high]
export const level = (k, of) => { const { from, to } = PLACES[k]; let s = 0; for (let i = from; i <= to; ++i) s += of[i]; return s / (to - from + 1) }
// what was set band by band stays in it
export function pullTo(k, db, base, goals) {
  const d = db - level(k, base)
  for (let i = 0; i < BANDS; ++i) goals[i] = clamp(base[i] + d * SHARE[k](i), -MOST, MOST)
}

function gainAt(i, of) {
  i = clamp(i, 0, BANDS - 1.0001)
  const n = Math.floor(i), t = i - n, g = j => of[clamp(j, 0, BANDS - 1)], p0 = g(n - 1), p1 = g(n), p2 = g(n + 1), p3 = g(n + 2)
  return p1 + .5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)))
}
const STOPS = [[0, 0], ...PLACES.map(p => [p.x, p.at]), [1, BANDS - 1]]
const bandAt = t => { const n = clamp(STOPS.findIndex(s => s[0] > t), 1, STOPS.length - 1) || 1, [a, i] = STOPS[n - 1], [b, j] = STOPS[t >= 1 ? STOPS.length - 1 : n]; return t >= 1 ? BANDS - 1 : lerp(i, j, (t - a) / (b - a)) }
// past what the hand can do it only hints at it
const squash = v => Math.abs(v) <= 1 ? v : Math.sign(v) * (1 + .12 * (1 - Math.exp(1 - Math.abs(v))))
const bow = (t, of) => -squash(gainAt(bandAt(t), of) / FAR)
// louder there, bigger waves there
export const eqLook = of => (x, w, high) => { const g = gainAt(bandAt(x / w), of); return bow(x / w, of) * high + LOOKS.eq(x, w, 5.5 * clamp(10 ** (g / 22), .1, 2.2)) }
export const eqShade = of => t => Math.abs(gainAt(bandAt(t), of)) / 3

// ---- the three words
export function trio({ gains, goals, wake, onfocus }) {
  let mid = 0, w = 0, joins = null, until = 0, grip = -1
  const all = PLACES.map((p, k) => {
    const amount = h('span.amount', { title: '' }), el = h('div.tone', { role: 'slider', tabindex: 0, 'aria-label': p.name, 'aria-orientation': 'vertical', 'aria-valuemin': -MOST, 'aria-valuemax': MOST, onfocus: () => onfocus(k) }, h('span.who', p.name), amount)
    return { k, el, amount, x: 0, vx: 0, y: 0, over: 0, said: null }
  })
  const CLOSED = `inset(3px calc(50% - ${BALL / 2}px) round ${BALL / 2}px)`, OPEN = 'inset(0px 0px round 18px)'
  const home = p => { const half = p.el.offsetWidth / 2; return clamp(PLACES[p.k].x * w, half - 14, w - half + 14) }
  const me = {
    all, FAR,
    near(x) { let k = 0; for (const p of all) if (Math.abs(p.x - x) < Math.abs(all[k].x - x)) k = p.k; return k },
    size(width) { w = width; mid = w / 2; if (me.on) for (const p of all) p.x = home(p) },
    on: false,
    // the ball that came down was three all along, they roll to their places and open up there
    split() {
      me.on = true
      const calm = still.peek()
      for (const p of all) {
        p.x = calm ? home(p) : mid; p.vx = 0
        if (calm) continue
        const delay = p.k === 1 ? 60 : 230
        animate(p.el, [{ clipPath: CLOSED }, { clipPath: OPEN }], 520, { delay, easing: SPRING, fill: 'backwards' })
        for (const c of p.el.children) animate(c, [{ opacity: 0 }, { opacity: 1 }], 200, { delay: delay + 90, fill: 'backwards' })
      }
    },
    // and one again
    join(then) {
      joins = { t: 0, from: all.map(p => p.x), then }
      for (const p of all) {
        animate(p.el, [{ clipPath: OPEN }, { clipPath: CLOSED }], 130, { easing: 'ease-out', fill: 'forwards' })
        for (const c of p.el.children) animate(c, [{ opacity: 1 }, { opacity: 0 }], 70, { fill: 'forwards' })
      }
    },
    step(dt, calm, string, held) {
      let moves = performance.now() < until
      if (joins) {
        const j = joins, u = Math.min(1, (j.t += dt) / .15)
        all.forEach((p, i) => { p.x = lerp(j.from[i], mid, u * u) })
        moves = true
        if (u >= 1) { joins = null; j.then() }
      } else for (const p of all) {
        const to = home(p)
        for (let n = 6, d = dt / n; n--;) { p.vx += ((to - p.x) * 105 - p.vx * 19) * d; p.x += p.vx * d }
        if (calm || Math.abs(to - p.x) < .1 && Math.abs(p.vx) < 2) { p.x = to; p.vx = 0 } else moves = true
      }
      for (const p of all) {
        const over = held?.k === p.k ? held.over ?? 0 : 0
        p.over += (over - p.over) * (calm ? 1 : 1 - Math.exp(-dt / .045))
        if (Math.abs(over - p.over) < .05) p.over = over; else moves = true
        p.y = bow(p.x / w, gains) * string.high * string.here(p.x) + string.out(p.x) + p.over
      }
      return moves
    },
    paint(top) {
      const dpr = devicePixelRatio, fit = v => Math.round(v * dpr) / dpr
      for (const p of all) {
        // whole steps under the hand, exact when it was typed
        const raw = level(p.k, goals), v = grip === p.k ? Math.round(raw) : Math.round(raw * 10) / 10, text = signed(v, v % 1 ? 1 : 0)
        if (v !== p.said) {
          p.said = v
          p.el.setAttribute('aria-valuenow', v); p.el.setAttribute('aria-valuetext', v ? text + ' dB' : 'unchanged')
          if (v) p.amount.textContent = text
          // only as wide as one or two digits need, so it doesn't twitch while it counts
          const wide = v ? 9 + 9 * text.length + 'px' : ''
          if (p.amount.style.width !== wide) { p.amount.style.width = wide; p.el.classList.toggle('set', !!v); until = performance.now() + 420; wake() }
        }
        p.el.style.transform = `translate(${fit(p.x - p.el.offsetWidth / 2)}px,${fit(top + p.y - p.el.offsetHeight / 2)}px)`
      }
    },
    held(k) { grip = k; all.forEach(p => p.el.classList.toggle('held', p.k === k)) },
    hover(k) { all.forEach(p => p.el.classList.toggle('near', p.k === k)) },
    // the number itself can be typed
    type(k, onset) {
      const p = all[k]
      if (p.el.querySelector('input')) return
      const close = () => { field.remove(); p.el.classList.remove('writes'); until = performance.now() + 60; wake() }
      const field = textField(String(Math.round(level(k, goals) * 10) / 10), { cls: '.edit.num', label: PLACES[k].name, onset(v) { close(); const n = parseFloat(v.replace(',', '.').replace('−', '-')); if (Number.isFinite(n)) onset(clamp(n, -MOST, MOST)) }, oncancel: close })
      p.el.classList.add('writes')
      p.el.append(field)
      wake()
    }
  }
  return me
}

// ---- every band, behind the dots
export function every(f, { goals, drawn, bendAt, send, only }) {
  const here = signal(17)
  const name = i => { const at = String(f.bandsModel?.$rows[i]?.centerFreq ?? ''); return at.endsWith('k') ? at.slice(0, -1) + ' kHz' : at + ' Hz' }
  const get = () => { drawn(); return goals[here()] }
  const bars = Array.from({ length: BANDS }, (_, i) => h('i', { class: () => here() === i ? 'here' : '', style: () => { drawn(); return { '--v': (goals[i] / MOST).toFixed(4) } } }))
  let hand = null
  const at = e => { const r = box.getBoundingClientRect(); return [clamp(Math.floor((e.clientX - r.left) / r.width * BANDS), 0, BANDS - 1), (.5 - (e.clientY - r.top) / r.height) * 2 * MOST] }
  const put = db => { const v = Math.abs(db) < 1 ? 0 : clamp(Math.round(db * 2) / 2, -MOST, MOST); return v }
  const box = h('div.bands', {
    role: 'slider', tabindex: 0, 'aria-label': () => 'Band ' + name(here()), 'aria-valuemin': -MOST, 'aria-valuemax': MOST, 'aria-valuenow': () => +get().toFixed(1), 'aria-valuetext': () => name(here()) + ', ' + signed(get(), 1) + ' dB',
    onpointerdown(e) {
      if (e.button) return
      box.setPointerCapture(e.pointerId)
      const [i, db] = at(e)
      hand = { i, base: goals.slice() }
      here(i)
      bendAt(i, put(db), hand.base)
    },
    onpointermove(e) {
      const [i, db] = at(e)
      if (!hand) return here(i)
      if (!untracked(only)) return bendAt(hand.i, put(db), hand.base)
      // drawn over quickly, none is left out
      const [a, b] = [hand.i, i], from = goals[a], v = put(db)
      for (let n = 1, s = Math.sign(b - a), of = Math.abs(b - a); n <= of; ++n) bendAt(a + s * n, put(lerp(from, v, n / of)), goals.slice())
      if (a === b) bendAt(i, v, goals.slice())
      hand.i = i
      here(i)
    },
    onpointerup: over, onpointercancel: over,
    ondblclick() { bendAt(here.peek(), 0, goals.slice()); send() },
    onkeydown(e) {
      const x = { ArrowLeft: -1, ArrowRight: 1 }[e.key], y = { ArrowUp: 1, ArrowDown: -1, PageUp: 5, PageDown: -5 }[e.key], i = here.peek()
      if (!x && !y) return
      e.preventDefault(); e.stopPropagation()
      if (x) return here(clamp(i + x, 0, BANDS - 1))
      bendAt(i, clamp(Math.round(goals[i]) + y, -MOST, MOST), goals.slice()); send()
    }
  }, bars)
  function over() { if (!hand) return; hand = null; send() }
  return [
    box, h('div.bands-of', { 'aria-hidden': 'true' }, PLACES.map(p => h('span', p.name))),
    row(() => name(here()), number('Band', get, v => { bendAt(here.peek(), v, goals.slice()); send() }, { min: -MOST, max: MOST, step: 1, digits: 1, unit: 'dB' }))
  ]
}
