import { h, animate } from './core.js'
import { clamp } from './kit.js'
import { spell } from './letters.js'

// one soft wave of sound. it leaves the button, runs through the letters to the left edge, turns round there and comes
// back as the line of the first track. the sound area, the lane and the playhead open from that line

// all ms since the press
const NEAR = [30, 6], FAR = [162, 156]    // when the wave is at the last and at the first letter, upper and lower row
const LIFE = 260                          // a letter from its first move till it's gone
const EDGE = 396                          // it turns round, all letters are gone by now
const RUN = 350, OPEN = 470               // over the empty surface, and how long the lane takes to open
const LAG = 36                            // the surface opens a bit behind the line
const REST = 500                          // the line is quiet and gone this long after the wave went by
const SWELL = 780                         // the surface, from a line to its last corner
const END = Math.max(LAG + SWELL, RUN + REST)
const BACK = 2.1                          // going home the surface closes this much faster

const smooth = v => (v = clamp(v, 0, 1), v * v * (3 - 2 * v))
const part = (v, a, b) => clamp((v - a) / (b - a), 0, 1)
// speeds up softly, then the speed just runs out
const outflow = u => u <= 0 ? 0 : u >= 1 ? 1 : 1 - (1 - u) ** 4 * (1 + 4 * u)

// from a to b in time ms w/ v px per ms at the start, late starts to move later than the others and so bends the way
function way(a, b, v, time, late = false) {
  const n = a - b, m = v * time + 4 * n, k = late ? 4 * m - 6 * n : 0, all = u => n + m * u + k * u * u
  return {
    at: t => { const u = clamp(t / time, 0, 1); return b + (1 - u) ** 4 * all(u) },
    speed: t => { const u = clamp(t / time, 0, 1); return (1 - u) ** 3 * ((1 - u) * (m + 2 * k * u) - 4 * all(u)) / time }
  }
}

// puts a canvas over a box, all in css px, so that its pixels are those of the screen. a hair off and everything in it gets soft
function cover(canvas, x0, y0, x1, y1, dpr) {
  let n = 1
  while (n < 8 && Math.abs(n * dpr - Math.round(n * dpr)) > 1e-3) ++n
  const left = Math.floor(x0 / n) * n, top = Math.floor(y0 / n) * n, w = Math.ceil((x1 - left) / n) * n, h = Math.ceil((y1 - top) / n) * n
  canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr)
  Object.assign(canvas.style, { left: left + 'px', top: top + 'px', width: w + 'px', height: h + 'px' })
  return { left, top }
}

// ---- the letters. each one has its own strip of little pictures, there its strokes are worn off step by step and get soft,
// so it never touches a neighbour. under every letter lies the same one in the thinnest cut of the font, that is what is left.
// they are printed while nothing moves, blurring them live made it stutter
const LOOKS = [0, .1, .18, .26, .34, .42, .5, .58, .66, .74, .82, .91, 1], SHARP = 9    // where on the way, the soft ones after these are kept half as big
const worn = u => smooth(part(u, .04, .66)), soft = u => .03 * part(u, .4, 1) ** 1.4

function letters(say) {
  const canvas = h('canvas.air', { 'aria-hidden': 'true' }), g = canvas.getContext('2d'), desk = document.createElement('canvas'), d = desk.getContext('2d')
  let all = [], dpr = 1, stem = 1, wear = 0, base = 0, drawn = false, key = '', kind = null, idle = 0

  // the sentence was written again
  function take(rows) { clearTimeout(idle); for (const a of all) a.strip.width = 0; key = ''; all = rows.flatMap((row, r) => row.map(el => ({ el, r, u: 0, wait: 0, strip: document.createElement('canvas'), done: false }))) }

  // where they stand, to the pixel. measured inside the page, which may be moving in itself
  function measure() {
    dpr = devicePixelRatio || 1
    const c = getComputedStyle(say), size = parseFloat(c.fontSize) * dpr, host = canvas.parentElement, box = host.getBoundingClientRect(), zoom = box.width / host.offsetWidth || 1
    const same = [c.fontWeight, size, c.fontFamily, c.color, dpr, innerWidth, innerHeight].join()
    if (same === key) return
    key = same
    const foot = [...say.querySelectorAll('.foot')].map(el => (el.getBoundingClientRect().bottom - box.top) / zoom), air = size / dpr * .34
    const spots = all.map(l => { const r = l.el.getBoundingClientRect(); return { left: (r.left - box.left) / zoom, right: (r.right - box.left) / zoom, top: (r.top - box.top) / zoom, bottom: (r.bottom - box.top) / zoom } }), of = (fn, side) => fn(...spots.map(s => s[side]))
    const at = cover(canvas, of(Math.min, 'left') - air, of(Math.min, 'top') - air, of(Math.max, 'right') + air, of(Math.max, 'bottom') + air, dpr)
    const left = Math.round(at.left * dpr), top = Math.round(at.top * dpr)
    const cut = weight => `${weight} ${size}px ${c.fontFamily}`, font = cut(c.fontWeight)
    // a plain upright stroke of this font
    const upright = f => { g.font = f; const l = g.measureText('l'); return l.actualBoundingBoxLeft + l.actualBoundingBoxRight }
    const hair = upright(cut(100))
    stem = clamp(upright(font), size * .03, size * .1)
    // a font w/o a thin cut only gets a bit lighter, more would tear it
    const thins = hair < stem * .62
    wear = thins ? stem * .56 : stem * .2
    base = size
    kind = { font, thin: thins ? cut(100) : null, hair, color: c.color }
    const room = Math.ceil(size * soft(1) * 2.6) + 3
    all.forEach((a, i) => {
      const m = g.measureText(a.el.textContent), x = spots[i].left * dpr, y = foot[a.r] * dpr, ox = Math.ceil(m.actualBoundingBoxLeft) + room, oy = Math.ceil(m.actualBoundingBoxAscent) + room
      const even = v => v + v % 2
      Object.assign(a, { m, ox: ox + x - Math.floor(x), oy: oy + y - Math.floor(y), x: Math.floor(x) - ox - left, y: Math.floor(y) - oy - top, w: even(ox + Math.ceil(m.actualBoundingBoxRight) + room), h: even(oy + Math.ceil(m.actualBoundingBoxDescent) + room), done: false, spot: spots[i].left * dpr })
    })
    // the wave gets to them from the right
    const wide = Math.max(...all.map(a => a.spot)) - all[0].spot
    for (const r of [0, 1]) {
      const row = all.filter(a => a.r === r), a = row.at(-1).spot, b = row[0].spot
      for (const l of row) { l.out = NEAR[r] + (FAR[r] - NEAR[r]) * (a - l.spot) / (a - b); l.back = 230 * (l.spot - all[0].spot) / wide + r * 26 }
    }
  }

  // the thinnest cut, laid along the middle of the strokes and never outside of them
  function thinnest({ el, m, ox: x, oy: y, w, h }) {
    const s = document.createElement('canvas'), p = s.getContext('2d'), air = (stem - kind.hair) / 2, char = el.textContent
    s.width = w; s.height = h
    p.font = kind.thin
    const t = p.measureText(char), wide = t.actualBoundingBoxLeft + t.actualBoundingBoxRight, tall = t.actualBoundingBoxAscent + t.actualBoundingBoxDescent
    const left = x - m.actualBoundingBoxLeft + air, right = x + m.actualBoundingBoxRight - air, top = y - m.actualBoundingBoxAscent + air, low = y + m.actualBoundingBoxDescent - air
    const sx = (right - left) / wide, sy = (low - top) / tall
    p.fillStyle = kind.color
    p.setTransform(sx, 0, 0, sy, left + t.actualBoundingBoxLeft * sx, top + t.actualBoundingBoxAscent * sy)
    p.fillText(char, 0, 0)
    p.setTransform(1, 0, 0, 1, 0, 0)
    p.globalCompositeOperation = 'destination-in'
    p.font = kind.font
    p.fillText(char, x, y)
    return s
  }

  const place = (a, i) => i < SHARP ? [i * a.w, a.w, a.h] : [SHARP * a.w + (i - SHARP) * a.w / 2, a.w / 2, a.h / 2]
  function print(a) {
    if (a.done) return
    a.done = true
    a.strip.width = SHARP * a.w + (LOOKS.length - SHARP) * a.w / 2; a.strip.height = a.h
    desk.width = a.w; desk.height = a.h
    const p = a.strip.getContext('2d'), core = kind.thin && thinnest(a), c = a.el.textContent
    for (const [i, u] of LOOKS.entries()) {
      const by = wear * worn(u), blur = base * soft(u), [x, w, h] = place(a, i)
      Object.assign(d, { font: kind.font, fillStyle: kind.color, lineJoin: 'round', lineCap: 'round', textBaseline: 'alphabetic', globalCompositeOperation: 'source-over' })
      d.clearRect(0, 0, a.w, a.h)
      d.fillText(c, a.ox, a.oy)
      if (by) {
        d.globalCompositeOperation = 'destination-out'
        d.lineWidth = by * 2
        d.strokeText(c, a.ox, a.oy)
        d.globalCompositeOperation = 'source-over'
        if (core) d.drawImage(core, 0, 0)
      }
      p.filter = blur > .3 ? `blur(${(blur * w / a.w).toFixed(2)}px)` : 'none'
      p.drawImage(desk, x, 0, w, h)
    }
  }
  // one at a time, whenever there is a moment
  function ready() {
    if (!canvas.isConnected || !all.length) return
    measure()
    clearTimeout(idle)
    const next = () => { const a = all.find(a => !a.done); if (a) { print(a); idle = setTimeout(next, 4) } }
    idle = setTimeout(next, 4)
  }

  function draw(leaving) {
    if (drawn) g.clearRect(0, 0, canvas.width, canvas.height)
    drawn = false
    for (const a of all) {
      const u = a.u, away = u > 0
      const see = away ? 'hidden' : leaving ? 'visible' : ''
      if (see !== a.see) a.el.style.visibility = a.see = see
      if (!away || u >= 1) continue
      const alpha = 1 - smooth(part(u, .46, 1))
      if (alpha < .004) continue
      const size = 1 + .05 * smooth(u)
      let i = 0
      while (u > LOOKS[i + 1]) ++i
      const f = (u - LOOKS[i]) / (LOOKS[i + 1] - LOOKS[i])
      g.setTransform(size, 0, 0, size, a.x + a.w / 2 - base * .05 * u * u, a.y + a.h / 2 - Math.sin(u * 5.3) * smooth(u / .34) * base * .062)
      // both together are as dense as one
      g.globalCompositeOperation = 'lighter'
      for (const [n, v] of [[i, 1 - f], [i + 1, f]]) {
        const [x, w, h] = place(a, n)
        g.globalAlpha = alpha * v
        g.drawImage(a.strip, x, 0, w, h, -a.w / 2, -a.h / 2, a.w, a.h)
      }
      drawn = true
    }
    g.setTransform(1, 0, 0, 1, 0, 0)
  }
  return { canvas, get all() { return all }, take, ready, draw, measure() { measure(); clearTimeout(idle); all.forEach(print) }, stop() { take([]); desk.width = canvas.width = 0; canvas.remove() } }
}

// ---- the surface and its line, lengths in px from the left edge of the surface
const AMP = 24, TALL = 64, HALF = .8, ROUND = 22, UP = 2   // the zero line of a wave is a bit above the middle of its lane

function wave({ floor, say, area, hooks, wide }) {
  const words = letters(say), playhead = hooks.playhead, line = h('canvas.thread', { 'aria-hidden': 'true' }), g = line.getContext('2d')
  let dir = 0, last = 0, frame = 0, t = 0, air = 0, swing = 1, done = null
  let W = 0, H = 0, from = 0, heads = 0, middle = 0, side = 0, tip = 0, dpr = 1, ink = '', dirty = false

  // ms the front needs to get to x, it slows down on its way
  const arrive = x => x < from ? (from - x) * RUN / (1.5 * (W - from)) : RUN * (1 - (1 - clamp((x - from) / (W - from), 0, 1)) ** (1 / 1.5))
  const front = ms => from + (W - from) * (1 - (1 - clamp(ms / RUN, 0, 1)) ** 1.5)

  function measure() {
    dpr = devicePixelRatio || 1
    W = floor.offsetWidth; H = floor.offsetHeight
    heads = area.offsetLeft; from = heads + hooks.zero
    ink = getComputedStyle(say).color
    const x = floor.offsetLeft, y = floor.offsetTop + H / 2 - UP, at = cover(line, x, y - TALL, x + W, y + TALL, dpr)
    middle = y - at.top; side = x - at.left
    words.measure()
  }

  // it swells out of the line, a drop w/ a long round nose that follows the wave, and rounds out to the corners it keeps.
  // it ends a pixel outside, so the edge of the surface itself takes over before this is taken off
  function surface() {
    const a = Math.max(0, air - LAG), y = H / 2, tall = (y + 1) * outflow(a / 570), left = (from - 15) * (1 - outflow(a / 340)) - 1
    tip = from + 8 + (W - from - 7) * outflow(a / 640)
    const long = tip - left
    // full round as long as it runs, then the corners tighten
    const corner = (more, time, share) => [Math.min(long * share, ROUND + more * (1 - outflow(a / time))), tall < ROUND ? tall : ROUND + (tall - ROUND) * (1 - smooth(part(a, time * .2, time * .92)))]
    const [lx, ly] = corner(80, 460, .3), [rx, ry] = corner(W * .6, SWELL, .7), n = v => v.toFixed(2), arc = (rx, ry, x, y) => `A${n(rx)} ${n(ry)} 0 0 1 ${n(x)} ${n(y)}`
    // the line is its middle at first
    const off = UP * Math.max(0, 1 - tall / y), t = y - off - tall, l = y - off + tall
    floor.style.clipPath = `path('M${n(left)} ${n(t + ly)}${arc(lx, ly, left + lx, t)}H${n(tip - rx)}${arc(rx, ry, tip, t + ry)}V${n(l - ry)}${arc(rx, ry, tip - rx, l)}H${n(left + lx)}${arc(lx, ly, left, l - ly)}Z')`
    // going home the last picture of the lane folds up w/ it
    hooks.squeeze(dir < 0 ? open() : 1)
    // the playhead reaches from edge to edge all the time
    const into = clamp((heads + hooks.needle() - tip + rx) / rx, 0, 1)
    wide(a > SWELL * .74)
    playhead.style.setProperty('--o', Math.min(1, (tall - ry * (1 - Math.sqrt(1 - into * into))) / y).toFixed(4))
  }

  function thread() {
    if (dirty) { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, line.width, line.height); dirty = false }
    // from the playhead on, or from where the surface ends if that is further back
    const a = Math.min(heads + hooks.needle(), tip), b = front(air)
    if (air <= 0 || b - a < 1 || air >= RUN + REST) return
    const ups = [], lows = [], turns = s => 2 * Math.PI * (6.2 * (1 - (1 - s) ** 1.45) - air / 620)
    const high = x => {
      const s = clamp((x - from) / (W - from), 0, 1), since = air - arrive(x)
      return swing * AMP * smooth((x - a) / 170) * (1 - .6 * s) * (.8 + .2 * Math.sin(11 * s + 1)) * smooth(since / 130) * (1 - smooth(part(since, 90, 430))) * Math.sin(turns(s))
    }
    for (let x = a; ; x = Math.min(b, x + 4)) {
      const y = high(x), lean = (high(Math.min(b, x + 1)) - y), half = HALF * smooth((b - x) / 60) * Math.hypot(1, lean)
      ups.push([x, middle + y - half]); lows.push([x, middle + y + half])
      if (x >= b) break
    }
    const c = g.createLinearGradient(a, 0, b, 0)
    for (let i = 0; i <= 14; ++i) {
      // it fades where it has come to rest, going home it is what is left of the surface
      const x = a + (b - a) * i / 14, since = air - arrive(x), seen = swing * (1 - smooth(part(since, 200, REST))) + (1 - swing) * (1 - smooth((since - LAG) / OPEN * 2.2))
      c.addColorStop(i / 14, `color-mix(in srgb, ${ink} ${(100 * seen).toFixed(1)}%, transparent)`)
    }
    g.setTransform(dpr, 0, 0, dpr, side * dpr, 0)
    g.fillStyle = c
    g.beginPath()
    for (const p of ups) g.lineTo(...p)
    for (const p of lows.reverse()) g.lineTo(...p)
    g.fill()
    dirty = true
  }

  // the stage may ask first, both see the same moment then
  function step(time) {
    if (!dir || time === last) return
    const dt = clamp(time - last, 0, 60)
    last = time
    t += dt
    for (const l of words.all) l.u = clamp(l.u + dir * clamp(t - l.wait, 0, dt) / LIFE, 0, 1)
    if (dir > 0) { air = Math.max(air, 0) + clamp(t - EDGE, 0, dt); swing = 1 } else { air = Math.max(0, air - dt * BACK); swing *= Math.exp(-dt / 60) }
    words.draw(dir > 0)
    surface()
    thread()
    const over = dir > 0 ? air >= END && words.all.every(l => l.u >= 1) : air <= 0 && words.all.every(l => l.u <= 0)
    if (over) finish()
  }
  const open = () => outflow((air - LAG) / OPEN)

  function run(time) { frame = 0; step(time); if (dir) frame = requestAnimationFrame(run) }
  function finish() {
    if (!dir) return
    const f = done
    for (const l of words.all) l.u = dir > 0 ? 1 : 0
    words.draw(false)
    if (dir > 0) for (const l of words.all) l.el.style.visibility = l.see = ''
    dir = 0; done = null; air = 0
    floor.style.clipPath = ''
    floor.classList.remove('shuts')
    playhead.classList.remove('rises')
    playhead.style.removeProperty('--o')
    hooks.squeeze(1)
    cancelAnimationFrame(frame); frame = 0
    thread()
    f?.()
  }

  // bare: only the letters, there was no surface. mute: only the surface, the letters are gone already
  function go(way, { then, bare, mute } = {}) {
    if (!dir) { measure(); air = way > 0 || bare ? 0 : END; for (const l of words.all) l.u = way > 0 && !mute ? 0 : 1 }
    dir = way; t = 0; done = then ?? null
    // the line is gone when the first one comes back
    for (const l of words.all) l.wait = way > 0 ? l.out : air / BACK + 10 + l.back
    last = performance.now()
    playhead.classList.add('rises')
    words.draw(way > 0)
    surface()
    if (!frame) frame = requestAnimationFrame(run)
  }

  return {
    words, line, go, finish,
    // how far the lane is open at this moment
    open(time) { step(time); return dir ? open() : 1 },
    get busy() { return dir !== 0 },
    // when the wave goes by x px from the left edge of the surface
    passes: x => EDGE + LAG + arrive(x)
  }
}

const DOWN = 800, HOME = 740     // ms, the button on its way
const SOFT = [{ opacity: 0, filter: 'blur(7px)', transform: 'translateY(9px)' }, { opacity: 1, filter: 'blur(0)', transform: 'none' }]
export function breath({ page, floor, dock, orb, fall, spin, disc, say, start, area, head, others, hooks, landed, place, centre, rest, lies }) {
  const air = wave({ floor, say, area, hooks, wide: lies }), [clock, ends] = others
  start.append(air.words.canvas)
  floor.after(air.line)
  disc.addEventListener('pointerenter', air.words.ready)

  // one curve, its speed runs out by itself. sent back on the way it keeps the speed it has
  let flight = [], ways = null
  const calm = () => { const all = flight; flight = []; for (const f of all) f.cancel(); fall.classList.remove('flies') }
  function fly(up) {
    const now = centre(spin), a = { x: now.x, y: now.y, s: centre(disc).w / disc.offsetWidth / new DOMMatrixReadOnly(getComputedStyle(disc).transform).a }, b = place(up), time = up ? DOWN : HOME
    const t = flight[0]?.playState === 'running' ? flight[0].currentTime : Infinity, v = n => ways?.[n].speed(t) ?? 0
    const { x, y, s } = ways = { x: way(a.x, b.x, v('x'), time, true), y: way(a.y, b.y, v('y'), time), s: way(a.s, b.s, v('s'), time) }
    calm()
    rest(b)
    const n = Math.round(time / 8), run = (el, fn) => el.animate(Array.from({ length: n + 1 }, (_, i) => fn(i / n * time)), { duration: time })
    fall.classList.add('flies')
    const mine = flight = [run(orb, t => ({ transform: `translateX(${x.at(t).toFixed(3)}px)` })), run(fall, t => ({ transform: `translateY(${y.at(t).toFixed(3)}px)` })), run(spin, t => ({ scale: s.at(t).toFixed(5) }))]
    mine[1].finished.then(() => { if (mine !== flight) return; fall.classList.remove('flies'); landed(up) }, () => {})
  }

  return {
    write() {
      const rows = [...say.querySelectorAll('.row')]
      for (const r of rows) if (!r.querySelector('.foot')) r.prepend(h('i.foot'))
      air.words.take(rows.map(r => spell([...r.querySelectorAll('.word')])))
      setTimeout(air.words.ready, 60)
    },
    set(up) { calm(); air.finish(); hooks.freeze(false); rest(place(up)); lies(up) },
    go(up, { morphed, files }) {
      fly(up)
      const parts = [...clock.children, ...ends.children]
      if (up) {
        // files have turned into the sound already
        if (morphed) { air.finish(); hooks.freeze(false); lies(true); others.forEach((x, i) => animate(x, SOFT, 420, { delay: 200 + i * 70, fill: 'backwards' })); return }
        hooks.freeze(false)
        air.go(1, { mute: files, then: () => lies(true) })
        // what waits at the bottom comes when the wave goes by above it
        parts.forEach((x, i) => animate(x, SOFT, 420, { delay: air.passes(x.offsetLeft) + (x.parentNode === clock ? i * 18 : 0), fill: 'backwards' }))
        animate(head.querySelector('.list'), [{ opacity: 0 }, { opacity: 1 }], 380, { delay: air.passes(0) + 170, fill: 'backwards' })
        return
      }
      hooks.freeze(true)
      floor.classList.add('shuts')
      air.go(-1, { then: () => { hooks.freeze(false); lies(false) } })
      // each from what is there of it by now
      const now = parts.map(x => { const { opacity, filter, transform } = getComputedStyle(x); return { opacity, filter, transform } })
      parts.forEach((x, i) => { for (const a of x.getAnimations()) a.cancel(); animate(x, [now[i], SOFT[0]], 220, { easing: 'cubic-bezier(.5,0,.8,.5)' }) })
      others.forEach(x => animate(x, [{ opacity: 1 }, { opacity: 1 }], 220))
    },
    // files are held over it, the words have to be there to make room
    held() { if (air.busy) { calm(); air.finish(); rest(place(false)); landed(false) } },
    // the first look, words and button come in w/ the same breath
    enter() {
      animate(spin, [{ opacity: 0, transform: 'scale(.6)' }, { opacity: 1, transform: 'none' }], 620, { delay: 330, fill: 'backwards' })
      air.go(-1, { bare: true })
    },
    // how far the lane is open at this moment
    opens: time => air.open(time),
    stop() {
      calm()
      air.finish()
      hooks.freeze(false)
      disc.removeEventListener('pointerenter', air.words.ready)
      air.words.stop(); air.line.remove()
      for (const f of say.querySelectorAll('.foot')) f.remove()
    }
  }
}
