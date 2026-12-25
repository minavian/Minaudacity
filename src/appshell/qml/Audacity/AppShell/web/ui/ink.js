import { animate, motion } from './core.js'
import { clamp } from './kit.js'
import { spell } from './letters.js'

// the record button is a drop of thick ink. it lets go of the sentence and sinks into the bar, a part of it stays behind
// on a neck until that snaps, flows to where the recording starts and runs out up and down into the line there.
// the rest of that part soaks into the first sound, see wet in stage.js

const BIT = 17, FAT = 34              // what stays behind, and how much more it is before that has drained
const REACH = 150                     // how far apart they are when the neck snaps
const LINE = 1, HAIR = .4             // half the width of the line, and of the thinnest thread
const SETTLED = 1100, HOME = 850      // ms, the button lies still, and is back in the sentence

const f = v => v.toFixed(2)
const part = (v, a, b) => { const p = clamp((v - a) / (b - a), 0, 1); return p * p * (3 - 2 * p) }
// slow to let go, flows, then its speed runs out. more n is more reluctant
const honey = (n, x) => {
  if (x <= 0) return 0
  let sum = 1, term = 1
  for (let i = 1; i < n; ++i) sum += term *= x / i
  return 1 - Math.exp(-x) * sum
}

// ---- outlines, only round arcs that touch each other

// from p to q around c, nearly straight ones are too large for a circle and drawn as a curve
function bow(p, q, c, k, turn) {
  if (k < 900) return `A${f(k)} ${f(k)} 0 0 ${turn} ${f(q.x)} ${f(q.y)}`
  const mx = (p.x + q.x) / 2 - c.x, my = (p.y + q.y) / 2 - c.y, m = mx * mx + my * my
  return m > 1 ? `Q${f(c.x + mx * k * k / m)} ${f(c.y + my * k * k / m)} ${f(q.x)} ${f(q.y)}` : `L${f(q.x)} ${f(q.y)}`
}
// a circle that rests against two drops, its inner side is the edge of the neck
function rests(ra, rb, d, k) {
  const x = ((ra + k) ** 2 - (rb + k) ** 2 + d * d) / (2 * d), yy = (ra + k) ** 2 - x * x
  return yy > 0 ? { x, y: Math.sqrt(yy), thin: Math.sqrt(yy) - k, k } : null
}
// in a small window the button is small too, then a rounder neck is needed to reach from one to the other
function reaches(ra, rb, d, k) {
  const c = rests(ra, rb, d, k)
  if (c && c.thin > HAIR / 2) return c
  let lo = Math.max(k, (d - ra - rb) / 2), hi = lo + 900
  for (let i = 0; i < 30; ++i) { const m = (lo + hi) / 2; (rests(ra, rb, d, m)?.thin ?? -1) < HAIR ? lo = m : hi = m }
  return rests(ra, rb, d, hi)
}
const joined = (a, ra, b, rb, c) => c ? pair(a, ra, b, rb, c) : ring(a.x, a.y, ra)
// how round the last thread is, when they are so far apart that it is about to snap
function brink(ra, rb) {
  let lo = (REACH - ra - rb) / 2, hi = 240
  for (let i = 0; i < 30; ++i) { const k = (lo + hi) / 2; (rests(ra, rb, REACH, k)?.thin ?? -1) < HAIR ? lo = k : hi = k }
  return hi
}
const ring = (x, y, r) => `M${f(x - r)} ${f(y)}A${f(r)} ${f(r)} 0 1 1 ${f(x + r)} ${f(y)}A${f(r)} ${f(r)} 0 1 1 ${f(x - r)} ${f(y)}Z`

function pair(a, ra, b, rb, c) {
  const d = Math.hypot(b.x - a.x, b.y - a.y), ux = (b.x - a.x) / d, uy = (b.y - a.y) / d
  const at = (x, y) => ({ x: a.x + ux * x - uy * y, y: a.y + uy * x + ux * y })
  const pa = c.x * ra / (ra + c.k), qa = c.y * ra / (ra + c.k), pb = d + (c.x - d) * rb / (rb + c.k), qb = c.y * rb / (rb + c.k)
  const a1 = at(pa, qa), a0 = at(pa, -qa), b0 = at(pb, -qb), b1 = at(pb, qb)
  return `M${f(a1.x)} ${f(a1.y)}A${f(ra)} ${f(ra)} 0 ${pa > 0 ? 1 : 0} 1 ${f(a0.x)} ${f(a0.y)}${bow(a0, b0, at(c.x, -c.y), c.k, 0)}A${f(rb)} ${f(rb)} 0 ${pb < d ? 1 : 0} 1 ${f(b1.x)} ${f(b1.y)}${bow(b1, a1, at(c.x, c.y), c.k, 0)}Z`
}

// a drop w/ threads running out of it, { a: which way, l: how far, e: half as wide at its end }, where two of them come close they flow together
function star(o, r, threads, fill = 14) {
  const all = threads.filter(t => t.l > r + .05).sort((p, q) => p.a - q.a)
  if (!all.length) return ring(o.x, o.y, r)
  for (const t of all) {
    const e = Math.min(t.e, r - .01), k = (t.l ** 2 + e * e - r * r) / (2 * (r - e)), ux = Math.cos(t.a), uy = Math.sin(t.a), g = r / (r + k), w = Math.atan2(e + k, t.l)
    const side = s => { const c = { x: o.x + ux * t.l - uy * s * (e + k), y: o.y + uy * t.l + ux * s * (e + k) }; return { c, k, tip: { x: o.x + ux * t.l - uy * s * e, y: o.y + uy * t.l + ux * s * e }, base: { x: o.x + (c.x - o.x) * g, y: o.y + (c.y - o.y) * g }, at: t.a + s * w } }
    Object.assign(t, { cap: e, one: side(-1), two: side(1) })
  }
  let d = ''
  for (const [i, t] of all.entries()) {
    const next = all[(i + 1) % all.length], a = t.two, b = next.one
    let gap = b.at - a.at
    if (i === all.length - 1) gap += Math.PI * 2
    // the edges of both cross, a ball between them rounds the corner
    a.ball = null
    if (gap < 0) {
      const D = Math.hypot(b.c.x - a.c.x, b.c.y - a.c.y)
      const k = Math.min(fill * part(-gap, 0, .5), Math.max(.2, (Math.min(t.l, next.l) - r * .8) / 1.7), a.k * .9, b.k * .9, (a.k + b.k - D) / 2 * .98)
      if (k > .05) {
        const p = a.k - k, q = b.k - k, x = (p * p - q * q + D * D) / (2 * D), y = Math.sqrt(Math.max(0, p * p - x * x)), ux = (b.c.x - a.c.x) / D, uy = (b.c.y - a.c.y) / D
        const c = [1, -1].map(s => ({ x: a.c.x + ux * x - uy * y * s, y: a.c.y + uy * x + ux * y * s })).sort((m, n) => Math.hypot(m.x - o.x, m.y - o.y) - Math.hypot(n.x - o.x, n.y - o.y))[0]
        const on = m => ({ x: m.c.x + (c.x - m.c.x) * m.k / (m.k - k), y: m.c.y + (c.y - m.c.y) * m.k / (m.k - k) })
        a.ball = { c, k, p: on(a), q: on(b) }
      }
    }
    a.gap = gap
  }
  for (const [i, t] of all.entries()) {
    const before = all[(i + all.length - 1) % all.length].two, start = before.ball?.q ?? t.one.base, end = t.two.ball?.p ?? t.two.base
    d += (i ? '' : `M${f(start.x)} ${f(start.y)}`) + bow(start, t.one.tip, t.one.c, t.one.k, 0) + `A${f(t.cap)} ${f(t.cap)} 0 0 1 ${f(t.two.tip.x)} ${f(t.two.tip.y)}` + bow(t.two.tip, end, t.two.c, t.two.k, 0)
    const next = all[(i + 1) % all.length], go = t.two.ball
    d += go ? bow(go.p, go.q, go.c, go.k, 0) : `A${f(r)} ${f(r)} 0 ${t.two.gap > Math.PI ? 1 : 0} 1 ${f(next.one.base.x)} ${f(next.one.base.y)}`
  }
  return d + 'Z'
}
// how much ink a thread holds outside of its drop, and how large the drop is w/ what is left
const holds = (r, l, e) => l > r ? 2 * (l - r) * (e + Math.max(0, r - e) / 3) : 0
function sized(area, threads) {
  let lo = LINE, hi = 60
  for (let i = 0; i < 24; ++i) { const r = (lo + hi) / 2; Math.PI * r * r + threads.reduce((s, t) => s + holds(r, t.l, t.e), 0) < area ? lo = r : hi = r }
  return hi
}

// put moves the button, floor is what opens around the line, stage tells where the line is, wide is told once it is all open
function goo({ put, floor, stage, wide }) {
  const NS = 'http://www.w3.org/2000/svg', el = document.createElementNS(NS, 'svg'), path = c => { const p = el.appendChild(document.createElementNS(NS, 'path')); p.setAttribute('class', c); return p }
  el.setAttribute('class', 'ink')
  el.setAttribute('aria-hidden', 'true')
  const body = path('body'), bit = path('bit'), bead = path('bit')

  let way = 0, t = 0, frame = 0, last = 0, box = null, done = null
  let from, to, push = { x: 0, y: 0, s: 0 }       // the button, and the speed it had when it was sent off again
  const at = { x: 0, y: 0, s: 1 }, was = { x: 0, y: 0, s: 0 }
  let out = false, tied = false, lined = false    // there is a second drop, it hangs on the button, it has become the line
  const h = { x: 0, y: 0 }, tail = { x: 0, y: 0 }, h0 = { x: 0, y: 0 }, stub = { ux: 0, uy: 0, l: 0, r: 0, k: 0 }
  let come = 0, r = 0, area = 0, whole = 0, long = 0, long0 = 0, open = 0, open0 = 0, rb = BIT

  const lineX = () => box.x + stage.at()
  // from is when it starts, by end the last bit of it is done too
  const wait = (n, from, speed, end = SETTLED) => 1 - (1 - honey(n, (t - from) * speed / 1000)) * (1 - part(t, end - 200, end))
  const reach = () => { h.x = h0.x + (lineX() - h0.x) * come }

  function follow(d) {
    const k = 1 - Math.exp(-d / (way > 0 ? 140 - 105 * part(t, 420, 640) : tied ? 45 : 90))
    tail.x += (h.x - tail.x) * k; tail.y += (h.y - tail.y) * k
  }
  function step(d) {
    t += d
    const left = 1 - (way > 0 ? wait(4, 0, 12.5) : wait(4, 0, 15, HOME)), carry = t * Math.exp(-t / 60)
    for (const n of ['x', 'y', 's']) { const v = to[n] + (from[n] - to[n]) * left + push[n] * carry; was[n] = (v - at[n]) / d; at[n] = v }
    if (!out) return
    const ra = at.s * 100
    if (way > 0) {
      come = wait(5, 130, 27, 800)
      reach()
      h.y = h0.y + (box.y - h0.y) * wait(4, 130, 30, 700)
      long = long0 + (box.half - long0) * wait(3, 440, 22, 800)
      open = open0 + (1 - open0) * wait(3, 440, 23, 850)
    } else {
      long = long0 * (1 - wait(3, 0, 32, 500))
      open = open0 * (1 - wait(3, 0, 26, 500))
      const p = wait(4, 90, 22, HOME)
      h.x = h0.x + (at.x - h0.x) * p
      h.y = h0.y + (at.y - h0.y) * p
    }
    const dx = h.x - at.x, dy = h.y - at.y, far = Math.hypot(dx, dy)
    if (tied) {
      const full = BIT + FAT * (1 - part(far, 0, 130))
      rb = way > 0 ? full : rb + (full - rb) * (1 - Math.exp(-d / 45))
      if (far > REACH) {
        const c = neck(ra, rb, REACH)
        tied = false
        tail.x = at.x + dx / far * c.x; tail.y = at.y + dy / far * c.x
        Object.assign(stub, { ux: dx / far, uy: dy / far, l: c.x, r: HAIR, k: c.k })
        area = Math.PI * rb * rb + holds(rb, far - c.x, HAIR)
      }
    } else {
      follow(d)
      stub.l += (ra - 30 - stub.l) * (1 - Math.exp(-d / 26))
      stub.r += (24 - stub.r) * (1 - Math.exp(-d / 60))
      stub.k += (150 - stub.k) * (1 - Math.exp(-d / 60))
      // coming home it is swallowed again
      if (way < 0 && far < REACH) { tied = true; rb = r }
    }
    if (way < 0 && tied) follow(d)
    if (way < 0 && tied && far < ra - rb - 2) out = tied = false
  }

  // both drops and what is between them, one long drop at first that gets hollow at its waist
  const neck = (ra, rb, far) => reaches(ra, rb, Math.min(far, REACH), brink(ra, rb) / clamp((far - ra + rb) / (REACH - ra + rb), .05, 1) ** 1.5)

  function draw() {
    if (way > 0 && out) reach()
    put(at.x, at.y, at.s)
    const ra = at.s * 100
    let big = '', small = '', dot = ''
    if (out && tied) {
      const far = Math.hypot(h.x - at.x, h.y - at.y)
      big = far > ra - rb + .3 ? joined(at, ra, h, rb, neck(ra, rb, far)) : ring(at.x, at.y, ra)
    } else big = stub.l > ra - stub.r + .1 ? joined(at, ra, { x: at.x + stub.ux * stub.l, y: at.y + stub.uy * stub.l }, stub.r, reaches(ra, stub.r, stub.l, stub.k)) : ring(at.x, at.y, ra)
    const back = { a: Math.atan2(tail.y - h.y, tail.x - h.x), l: Math.hypot(tail.x - h.x, tail.y - h.y), e: HAIR }
    if (out && tied && way < 0) small = star(h, rb, [back])
    if (out && !tied && !lined) {
      const up = { a: -Math.PI / 2, l: long, e: LINE }, down = { a: Math.PI / 2, l: long, e: LINE }
      r = sized(area + (whole - area) * part(long, 0, box.half), [back, up, down])
      small = star(h, r, [back, up, down])
      const b = 5.5 * part(long / box.half, .45, 1)
      if (b > LINE) dot = ring(h.x, Math.max(box.bead, h.y - long), b)
    }
    body.setAttribute('d', big)
    bit.setAttribute('d', small)
    bead.setAttribute('d', dot)
    el.style.setProperty('--deep-in', (part(long / (box?.half || 1), 0, .7) * 100).toFixed(1) + '%')
    if (box) {
      const cx = clamp(h.x - box.left, 0, box.width), v = Math.max(0, box.tall / 2 - long * 1.02), e = open
      floor.style.clipPath = open >= .999 ? '' : `inset(${f(v)}px ${f((box.width - cx) * (1 - e))}px ${f(v)}px ${f(cx * (1 - e) ** 3)}px round ${f(22 + (box.tall / 2 - v) * (1 - e) ** 2)}px)`
      floor.style.opacity = way > 0 ? open > 0 ? '' : 0 : part(open, 0, .5).toFixed(3)
      wide(open > .97)
    }
  }

  function run(now) {
    frame = 0
    const dt = clamp(now - last, 1, 34)
    last = now
    for (let i = 0, n = Math.ceil(dt); i < n; ++i) step(dt / n)
    if (way > 0 && out && !lined && long > box.half - .01 && Math.hypot(tail.x - h.x, tail.y - h.y) < 1.2) lined = true
    tell()
    draw()
    if (t < (way > 0 ? SETTLED + 150 : HOME)) { frame = requestAnimationFrame(run); return }
    end()
  }
  // the sound takes its share while the line gets longer, then it thins out into a clip
  function tell() {
    stage.wet({ line: lined || !out, moved: draw, lead: way > 0 && out ? h.x - lineX() : 0, soaks: way > 0 && out, tall: 1 - (1 - clamp(long / box.half / .9, 0, 1)) ** 2.5, least: r, wide: part(long, 0, 180), bend: 3 - 2.5 * part(t, 530, 670), square: part(t, 600, 810), tone: 1 - part(t, 590, 830) })
  }
  function end() {
    cancelAnimationFrame(frame)
    frame = 0
    if (!way) return
    const down = way > 0, f = done
    way = 0
    out = tied = false
    Object.assign(at, to)
    put(at.x, at.y, at.s)
    for (const p of [body, bit, bead]) p.setAttribute('d', '')
    floor.style.clipPath = floor.style.opacity = ''
    stage.wet(null)
    done = null
    f?.(down)
  }

  return {
    el, end,
    get busy() { return way !== 0 },
    // splits: something stays behind for the line
    go(down, a, b, frameOf, splits, then) {
      const moving = way !== 0
      push = moving ? { ...was } : { x: 0, y: 0, s: 0 }
      if (!moving) { Object.assign(at, a); stub.l = stub.r = 0 }
      from = { ...at }; to = b; box = frameOf; done = then
      whole = Math.PI + 4 * (box.half - 1) * LINE
      if (!moving) { lined = down && !splits; out = false; long = down && splits ? 0 : box.half; open = down && splits ? 0 : 1 }
      // it lets go of a new part, or the one that is out goes on from where it is, the line turns back into one
      if (down && splits && !out) { out = tied = true; lined = false; Object.assign(h, at) }
      else if (!down && (moving ? lined && out : splits)) { out = true; tied = lined = false; h.x = tail.x = lineX(); h.y = tail.y = box.y; area = whole }
      Object.assign(h0, h); long0 = long; open0 = open
      way = down ? 1 : -1
      t = 0
      tell()
      last = performance.now()
      draw()
      if (!frame) frame = requestAnimationFrame(run)
    },
    stop() { cancelAnimationFrame(frame); frame = 0 }
  }
}

const SOFT = [{ opacity: 0, filter: 'blur(5px)' }, { opacity: 1, filter: 'blur(0px)' }]
export function ink({ page, floor, dock, orb, fall, spin, disc, say, start, area, others, hooks, landed, place, centre, rest, lies }) {
  const drop = goo({ put: (x, y, s) => rest({ x, y, s }), floor, stage: hooks, wide: lies })
  let letters = [], from = null
  orb.before(drop.el)

  // where the sound goes: the floor, and the middle of the first track on it, all of it inside the page
  function sheet() {
    const p = page.getBoundingClientRect(), k = p.width / page.offsetWidth || 1, r = floor.getBoundingClientRect(), a = area.getBoundingClientRect()
    const top = (r.top - p.top) / k, tall = r.height / k
    return { left: (r.left - p.left) / k, top, width: r.width / k, tall, half: tall / 2, x: (a.left - p.left) / k, y: top + tall / 2, bead: top + 13.5 }
  }
  // it takes the letters along, the nearest first
  function pull({ x, y }) {
    const all = letters.map(el => ({ el, c: centre(el) })), far = Math.max(...all.map(l => Math.hypot(l.c.x - x, l.c.y - y)))
    for (const { el, c } of all) {
      const d = Math.hypot(c.x - x, c.y - y)
      el.style.setProperty('--x', ((x - c.x) / d).toFixed(3))
      el.style.setProperty('--y', ((y - c.y) / d).toFixed(3))
      el.style.setProperty('--d', (d / far).toFixed(3))
    }
  }

  return {
    write() {
      letters = spell([...say.querySelectorAll('.word')])
      for (const all of [letters, spell([...start.querySelectorAll('.go .word')])]) all.forEach((l, i) => l.style.setProperty('--i', i))
    },
    before(up) {
      const now = centre(spin)
      from = { x: now.x, y: now.y, s: centre(disc).w / disc.offsetWidth }
      if (up) pull(from)
    },
    set(up) { drop.end(); fall.classList.remove('flies'); rest(place(up)); lies(up) },
    go(up, { morphed }) {
      fall.classList.add('flies')
      drop.go(up, from, place(up), sheet(), !morphed, down => { fall.classList.remove('flies'); lies(down); landed(down) })
      if (!up) { for (const x of others) animate(x, [{ opacity: 1 }, { opacity: 0 }], motion.fast); return }
      // the bar follows letter by letter, first the time under the line, then the rest
      for (const [n, all] of [dock.querySelectorAll('.time > *'), dock.querySelectorAll('.ends .icon, .ends span, .ends .meter')].entries())
        for (const [i, x] of [...all].entries()) animate(x, SOFT, 340, { delay: 540 + n * 110 + i * 26, easing: 'ease-out', fill: 'backwards' })
    },
    enter() {
      for (const [i, el] of letters.entries()) animate(el, [{ opacity: 0, filter: 'blur(12px)', transform: 'translateY(.12em)' }, { opacity: 1, filter: 'blur(0px)', transform: 'none' }], 460, { delay: 40 + i * 22, fill: 'backwards' })
      animate(spin, [{ opacity: 0, transform: 'scale(.2)' }, { opacity: 1, transform: 'scale(1.12)', offset: .62 }, { opacity: 1, transform: 'none' }], 720, { delay: 330, fill: 'backwards' })
    },
    stop() { drop.end(); drop.stop(); hooks.wet(null); drop.el.remove() }
  }
}
