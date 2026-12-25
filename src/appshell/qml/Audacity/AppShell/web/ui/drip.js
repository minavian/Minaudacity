import { h, still } from './core.js'
import { clamp } from './kit.js'

// the play button is a drop of the record button. it is squeezed out when there is something to hear,
// hangs on by a neck that gets thinner until it snaps, and is swallowed again when a recording starts

const REC = 36, R = 26, OUT = 80        // sizes of both and how far apart they rest
const FILL = 14, THIN = .8, REACH = 8   // roundness of the neck, where it snaps, how close they have to be to reach for each other
const STEP = .004

const f = v => v.toFixed(2)

// a circle that rests against both drops, its inner side is the edge of the neck
function rests(ra, rb, d, k) {
  const x = ((ra + k) ** 2 - (rb + k) ** 2 + d * d) / (2 * d), yy = (ra + k) ** 2 - x * x
  return yy > 0 ? { x, y: Math.sqrt(yy), thin: Math.sqrt(yy) - k } : null
}
// the least round one that still gives a thread
function thread(ra, rb, d) {
  if (d <= ra + rb) return 0
  let lo = (d - ra - rb) / 2, hi = 60
  for (let i = 0; i < 14; ++i) { const k = (lo + hi) / 2; (rests(ra, rb, d, k)?.thin ?? -1) < THIN ? lo = k : hi = k }
  return hi
}
function neckPath(a, ra, b, rb, k) {
  const c = rests(ra, rb, b - a, k)
  if (!c || k < .2) return ''
  const p = [a + c.x * ra / (ra + k), c.y * ra / (ra + k)], q = [b + (c.x - b + a) * rb / (rb + k), c.y * rb / (rb + k)]
  return `M${f(a)} 0L${f(p[0])} ${f(p[1])}A${f(k)} ${f(k)} 0 0 1 ${f(q[0])} ${f(q[1])}L${f(b)} 0L${f(q[0])} ${f(-q[1])}A${f(k)} ${f(k)} 0 0 1 ${f(p[0])} ${f(-p[1])}Z`
}
// what is left of it on one of them, way is 1 or -1
function spike(at, r, way, long) {
  if (long < .4) return ''
  const a = .27 * Math.min(1, long / 11) ** .5, x = r * Math.cos(a), y = r * Math.sin(a), bend = at + way * r / Math.cos(a), tip = at + way * (r + long), t = Math.min(THIN, long / 4)
  return `M${f(at)} 0L${f(at + way * x)} ${f(y)}Q${f(bend)} ${f(t)} ${f(tip)} ${f(t)}A${f(t)} ${f(t)} 0 0 ${way > 0 ? 0 : 1} ${f(tip)} ${f(-t)}Q${f(bend)} ${f(-t)} ${f(at + way * x)} ${f(-y)}Z`
}

// push moves and squeezes the record button, wide is how big it is right now, it grows under the mouse
export function drip(button, push, wide = () => 1) {
  const NS = 'http://www.w3.org/2000/svg'
  const goo = document.createElementNS(NS, 'svg'), path = () => goo.appendChild(document.createElementNS(NS, 'path'))
  const neck = path(), tail = path(), stub = path()
  goo.setAttribute('aria-hidden', 'true')
  stub.classList.add('stub')
  const bead = h('div.bead', button), el = h('div.drip', goo, bead), sign = button.firstElementChild

  // x is the drop, r the record button it shoves about, w and q how much each is out of shape, tail and stub what is left of the neck,
  // hold how far they have grown together
  const now = { x: 0, r: 0, w: 0, q: 0, tail: 0, stub: 0, tint: 1, sign: 0, hold: 1, free: 0 }, speed = { x: 0, r: 0, w: 0, q: 0, tail: 0, stub: 0, sign: 0 }
  let out = false, tied = true, full = true, frame = 0, last = 0, big = REC
  const pull = (n, to, k, c, d) => { speed[n] += ((to - now[n]) * k - speed[n] * c) * d; now[n] += speed[n] * d }
  const fade = (n, to, time, d) => { now[n] += (to - now[n]) * (1 - Math.exp(-d / time)) }
  const size = () => 13 + (R - 13) * clamp(now.x / 60, 0, 1) ** .8

  function move(d) {
    // the neck holds it back, let go it jumps, near the other one it is drawn in
    if (out) pull('x', tied ? OUT + 24 : OUT, tied ? 125 : 230, tied ? 21 : 13, d)
    else pull('x', tied ? -14 : 0, tied ? 100 : 95, tied ? 17 : 8, d)
    const far = now.x - now.r, gap = far - big - size()
    if (tied && gap > 0 && (rests(big, size(), far, FILL)?.thin ?? 0) < THIN) {
      tied = false
      now.tail = now.stub = gap / 2
      speed.tail = speed.stub = 0
      speed.x += 90; speed.r -= 95; speed.w += 2.6; speed.q -= 1.15
    }
    if (!out && !tied && gap <= REACH) { tied = true; now.hold = 0; speed.r += 60 }
    if (!out && !full && now.x < 24) { full = true; speed.r -= 90; speed.q += 1.7 }
    if (!out && now.x < 0) { now.x = 0; speed.x = 0 }
    pull('r', tied && out ? 5 * clamp(now.x / OUT, 0, 1) ** 2 : 0, 430, 13, d)
    pull('w', 0, 520, 13, d)
    pull('q', 0, 430, 13, d)
    pull('tail', 0, 620, 30, d)
    pull('stub', 0, 620, 30, d)
    const dry = out && !tied
    fade('tint', dry ? 0 : 1, dry ? .1 : .016, d)
    fade('hold', 1, .05, d)
    fade('free', tied ? 0 : 1, tied ? .02 : .05, d)
    // the sign comes once it isn't pink anymore
    const shows = dry && now.tint < .45
    pull('sign', shows ? 1 : 0, shows ? 260 : 900, shows ? 15 : 60, d)
  }

  function draw() {
    const { x, r } = now, s = size(), inside = !out && tied && x < .5
    // pulled along it gets longer, but only on its own, held it is the neck that gives
    const long = now.w + Math.min(.16, Math.abs(speed.x) / 3200) * now.free
    big = REC * wide()
    bead.style.visibility = inside ? 'hidden' : ''
    bead.style.transform = `translateX(${f(x)}px) scale(${(s / R * (1 + long)).toFixed(4)},${(s / R * (1 - long * .8)).toFixed(4)})`
    bead.style.setProperty('--tint', now.tint.toFixed(3))
    bead.classList.toggle('wet', now.tint > .45)
    sign.style.transform = `scale(${Math.max(0, now.sign).toFixed(3)})`
    // a hair inside both, two soft edges on top of each other show as a step
    const a = big * Math.min(1, 1 + now.q, 1 - now.q * .8) - .4, b = s * (1 - Math.max(0, long) * .8) - .4, least = thread(a, b, x - r)
    neck.setAttribute('d', tied && !inside ? neckPath(r, a, x, b, least + Math.max(0, FILL - least) * now.hold) : '')
    tail.setAttribute('d', spike(x, s * (1 + long) - .4, -1, now.tail))
    stub.setAttribute('d', spike(r, big * (1 + now.q) - .4, 1, now.stub))
    goo.style.setProperty('--tint', now.tint.toFixed(3))
    push(r, 1 + now.q, 1 - now.q * .8)
  }

  function rest() {
    Object.assign(now, { x: out ? OUT : 0, r: 0, w: 0, q: 0, tail: 0, stub: 0, tint: out ? 0 : 1, sign: out ? 1 : 0, hold: 1, free: out ? 1 : 0 })
    for (const n in speed) speed[n] = 0
    tied = full = !out
    draw()
  }
  function run(time) {
    frame = 0
    const dt = clamp((time - last) / 1000, .001, .034), n = Math.ceil(dt / STEP)
    last = time
    for (let i = 0; i < n; ++i) move(dt / n)
    const calm = tied !== out && Math.abs(now.x - (out ? OUT : 0)) < .08 && Math.abs(speed.x) < 3 && Math.abs(speed.r) + Math.abs(now.r) < .3
      && Math.abs(now.w) + Math.abs(now.q) + Math.abs(speed.w) + Math.abs(speed.q) < .02 && Math.abs(now.sign - (out ? 1 : 0)) < .01 && Math.abs(now.tint - (out ? 0 : 1)) < .02
    if (calm) return rest()
    draw()
    frame = requestAnimationFrame(run)
  }

  rest()
  button.inert = true
  return {
    el,
    // at once: it is there or not, w/o the way
    show(on, atOnce = false) {
      if (on === out && !atOnce) return
      out = on
      button.inert = !on
      if (!on) full = false
      if (atOnce || still.peek()) { cancelAnimationFrame(frame); frame = 0; return rest() }
      if (!frame) { last = performance.now(); frame = requestAnimationFrame(run) }
    },
    stop() { cancelAnimationFrame(frame); frame = 0 }
  }
}
