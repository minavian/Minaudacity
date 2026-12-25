import { animate, motion, still } from './core.js'
import { clamp } from './kit.js'
import { spell } from './letters.js'

// the record button opens like an aperture until it is the whole sound area. everything follows from its edge:
// the letters it comes near give way, the button sinks out of it below. closing is the same way back

const GROW = 11, SINK = 13, SIDE = 11   // how quick the edge, the button down and the button to the side are
const KICK = .03                        // it is let go like something held down, so it moves on the first frame

const NECK = 26, LAST = 9, THIN = 1.2   // how round the film between the area and the button is at first and at last, and where it tears
const BACK = 1.25, RISE = 1.45          // home it goes a little quicker, the button too, so it is in before the shape is small
const FEEL = .024                       // a letter needs a moment to give way, s

const mix = (a, b, v) => a + (b - a) * v
const soft = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v) }

// four steps in a row, each one runs after the one before it. it starts softly, never swings over and stays smooth
// when the goal changes on the way. the third is the one to look at, the ones before it know where it is about to be, the last where it just was
export function chain(speed) {
  const s = [0, 0, 0, 0]
  return {
    get ahead() { return (s[0] + s[1]) / 2 }, get now() { return s[2] }, get after() { return s[3] },
    set(v) { s.fill(v) },
    kick(v) { s[1] += v * 2; s[0] += v },
    step(goal, dt) {
      const [a, b, c, d] = s.map(v => v - goal), t = speed * dt, e = Math.exp(-t)
      s[0] = goal + a * e
      s[1] = goal + (b + a * t) * e
      s[2] = goal + (c + b * t + a * t * t / 2) * e
      s[3] = goal + (d + c * t + b * t * t / 2 + a * t ** 3 / 6) * e
    },
    calm: (goal, near) => s.every(v => Math.abs(v - goal) < near)
  }
}

// how far a letter is from the edge and which way it would be pushed
function away(s, l) {
  const cx = (s.l + s.r) / 2, cy = (s.t + s.b) / 2, dx = l.x - cx, dy = l.y - cy
  const qx = Math.abs(dx) - (s.r - s.l) / 2 + s.round, qy = Math.abs(dy) - (s.b - s.t) / 2 + s.round
  const ox = Math.max(qx, 0), oy = Math.max(qy, 0), out = Math.hypot(ox, oy)
  const nx = out ? ox / out : qx > qy ? 1 : 0, ny = out ? oy / out : qx > qy ? 0 : 1
  return { d: out + Math.min(Math.max(qx, qy), 0) - s.round - nx * l.w - ny * l.h, nx: nx * Math.sign(dx), ny: ny * Math.sign(dy) }
}

// the area holds on to the button like a film of water: two round corners between its lower edge and the button, the closer they get
// the thinner it is in between. from is how far the button is below the edge, null when it is torn. coming back they only reach
// for each other when they are close
const n = v => v.toFixed(2)
function film(x, edge, y, r, back) {
  const from = y - edge, k = mix(NECK, LAST, soft(0, 56, from)) * soft(-r, 0, from) * (back ? soft(14, 0, from - r) : 1)
  if (k < .3) return ''
  const wide = (r + k) ** 2 - (from - k) ** 2, dx = Math.sqrt(Math.max(0, wide))
  if (dx - k < THIN) return null
  const tx = dx * r / (r + k), ty = y + (edge + k - y) * r / (r + k)
  return `M${n(x - dx)} ${n(edge - 2)}V${n(edge)}A${n(k)} ${n(k)} 0 0 1 ${n(x - tx)} ${n(ty)}H${n(x + tx)}A${n(k)} ${n(k)} 0 0 1 ${n(x + dx)} ${n(edge)}V${n(edge - 2)}Z`
}
// what is left of it on the edge
const tip = (x, edge, long) => long < .3 ? '' : `M${n(x - 15)} ${n(edge - 2)}V${n(edge)}C${n(x - 6)} ${n(edge)} ${n(x - THIN / 2)} ${n(edge + long * .45)} ${n(x)} ${n(edge + long)}C${n(x + THIN / 2)} ${n(edge + long * .45)} ${n(x + 6)} ${n(edge)} ${n(x + 15)} ${n(edge)}V${n(edge - 2)}Z`

// parts: floor the sound area, heat the pink over it, wet the film below it, start and letters the sentence, move(x, y, s) puts the button,
// where(up) tells its place, each(p) hears about every step, done(up) comes at the end
function shutter({ floor, heat, wet, start, letters, move, where, each, done }) {
  const edge = chain(GROW), down = chain(SINK), side = chain(SIDE), all = [edge, down, side]
  let goal = 0, frame = 0, last = 0, geo = null, torn = null

  // everything is measured once, before the way
  function measure() {
    const a = where(false), b = where(true), box = { l: floor.offsetLeft, t: floor.offsetTop, w: floor.offsetWidth, h: floor.offsetHeight }
    const say = start.firstElementChild, page = floor.parentElement.getBoundingClientRect(), k = page.width / floor.parentElement.offsetWidth || 1, r = say.getBoundingClientRect()
    const g = new OffscreenCanvas(1, 1).getContext('2d'), c = getComputedStyle(say), em = parseFloat(c.fontSize)
    g.font = `${c.fontWeight} ${em}px ${c.fontFamily}`
    const x = (r.left - page.left) / k, y = (r.top - page.top) / k
    const list = letters().map(el => {
      // the ink, not the line it stands in
      const m = g.measureText(el.textContent), top = el.offsetTop + (el.offsetHeight - m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2 + m.fontBoundingBoxAscent
      const l = el.offsetLeft - m.actualBoundingBoxLeft, w = m.actualBoundingBoxLeft + m.actualBoundingBoxRight, h = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent
      return { el, x: x + l + w / 2, y: y + top - m.actualBoundingBoxAscent + h / 2, w: w / 2, h: h / 2, f: el.$f ?? 1 - goal }
    })
    geo = { a, b, box, em, list, r: a.d / 2 }
  }

  // the shape on its way, a hair larger than the area at the end, so its last pixels are the area's own
  function shape(p) {
    const { a, box, r } = geo
    const s = { l: mix(a.x - r, box.l - 1, p), t: mix(a.y - r, box.t - 1, p), r: mix(a.x + r, box.l + box.w + 1, p), b: mix(a.y + r, box.t + box.h + 1, p) }
    s.round = mix(Math.min(s.r - s.l, s.b - s.t) / 2, 23, soft(.02, .94, p))
    return s
  }

  function draw(dt = 0) {
    const { a, b, box, em, list } = geo, p = edge.now, s = shape(p), far = shape(Math.max(edge.ahead, p, edge.after))
    floor.style.clipPath = `inset(${(s.t - box.t).toFixed(2)}px ${(box.l + box.w - s.r).toFixed(2)}px ${(box.t + box.h - s.b).toFixed(2)}px ${(s.l - box.l).toFixed(2)}px round ${s.round.toFixed(2)}px)`
    const warm = 1 - soft(.05, .56, p)
    heat.style.opacity = warm.toFixed(4)
    // a letter feels the edge before it is there, and is gone when it is
    const lag = 1 - Math.exp(-dt / FEEL), near = (goal ? .12 : -.06) * em, gone = goal ? .1 * em : 0
    for (const l of list) {
      const now = away(s, l), soon = away(far, l), feels = Math.max(0, near - soon.d), left = Math.max(0, now.d - gone)
      const to = feels ? feels / (feels + left) : 0, f = Math.abs(to - l.f) < .002 ? to : l.f + (to - l.f) * lag
      if (dt && f === l.f && f === 1) continue
      l.f = l.el.$f = f
      // the line moves up a little as a whole, the ones in front most
      const press = soft(-.75 * em, .2 * em, -now.d) * soft(0, .16, p), push = (f ** 1.6 * .13 + press * .15) * em, st = l.el.style
      st.transform = push > .01 ? `translate(${n(now.nx * push)}px,${n(now.ny * push)}px)` : ''
      st.opacity = f ? (1 - soft(.36, .97, f)).toFixed(3) : ''
      st.filter = f > .05 && f < 1 ? `blur(${n(f * f * .06 * em)}px)` : ''
    }
    const x = mix(a.x, b.x, side.now), y = mix(a.y, b.y, down.after), size = mix(a.s, b.s, down.after)
    move(x, y, size)
    // the button is the lowest drop of it
    const r = size * a.d / a.s / 2, hangs = torn === null ? film(x, s.b, y, r, !goal) : null
    if (hangs === null && goal && torn === null) torn = Math.max(0, y - r - s.b)
    if (torn !== null) torn *= Math.exp(-dt / .035)
    wet.style.fill = `color-mix(in srgb, var(--pastel) ${(warm * 100).toFixed(1)}%, var(--stage))`
    wet.firstChild.setAttribute('d', hangs ?? tip(x, s.b, torn ?? 0))
    each(p)
  }

  function rest() {
    cancelAnimationFrame(frame)
    frame = 0
    for (const c of all) c.set(goal)
    floor.style.clipPath = heat.style.opacity = floor.style.willChange = ''
    floor.style.opacity = goal ? '' : 0
    start.style.visibility = goal ? 'hidden' : ''
    for (const l of letters()) { l.style.transform = l.style.opacity = l.style.filter = ''; l.$f = goal }
    wet.firstChild.setAttribute('d', '')
    torn = goal ? 0 : null
    const b = where(!!goal)
    move(b.x, b.y, b.s)
    each(goal)
    done(!!goal)
  }

  function run(time) {
    frame = 0
    const dt = clamp((time - last) / 1000, 0, .05)
    last = time
    for (const c of all) c.step(goal, goal ? dt : dt * (c === edge ? BACK : RISE))
    if (edge.calm(goal, .0004) && down.calm(goal, .0006) && side.calm(goal, .002)) return rest()
    draw(dt)
    frame = requestAnimationFrame(run)
  }

  return {
    get flies() { return !!frame },
    // up or home, at once or on its way
    go(up, atOnce = false) {
      goal = up ? 1 : 0
      if (!up || !frame) torn = null
      if (atOnce || still.peek()) return rest()
      measure()
      floor.style.opacity = start.style.visibility = ''
      floor.style.willChange = 'clip-path'
      if (up && !frame) edge.kick(KICK)
      if (!frame) { last = performance.now(); frame = requestAnimationFrame(run) }
      draw()
    },
    stop() { cancelAnimationFrame(frame); frame = 0 }
  }
}

export function aperture({ floor, orb, fall, spin, say, start, area, others, hooks, landed, place, rest, lies }) {
  const SVG = 'http://www.w3.org/2000/svg', heat = document.createElement('i'), wet = document.createElementNS(SVG, 'svg'), size = spin.querySelector('.disc').offsetWidth || 200
  let letters = []
  // what is left of the button's pink while it opens into the area
  heat.className = 'heat'
  wet.classList.add('wet-edge')
  wet.setAttribute('aria-hidden', 'true')
  wet.append(document.createElementNS(SVG, 'path'))
  floor.append(heat)
  orb.before(wet)
  const where = up => { const at = place(up); return { ...at, d: at.s * size } }
  const iris = shutter({
    floor, heat, wet, start, letters: () => letters, where,
    move: (x, y, s) => rest({ x: x.toFixed(2), y: y.toFixed(2), s: s.toFixed(5) }),
    each(p) { hooks.opening.at(p); lies(p > .95) },
    done(up) { lies(up); fall.classList.remove('flies'); landed(up) }
  })
  const calm = () => { for (const el of [spin, ...letters]) for (const a of el.getAnimations()) if (!(a instanceof CSSTransition)) a.cancel() }

  return {
    write() { letters = spell([...say.querySelectorAll('.word')]) },
    set(up) { hooks.opening.end(); iris.go(up, true) },
    go(up, { morphed, pressed }) {
      calm()
      const a = where(false)
      if (up) hooks.opening.begin(pressed ? { x: a.x - floor.offsetLeft - area.offsetLeft, y: a.y - floor.offsetTop, r: a.d / 2 } : null); else hooks.opening.leave()
      // dropped files are there already, the button only comes back where it belongs
      if (up && morphed) { iris.go(true, true); animate(spin, [{ transform: 'scale(0)' }, { transform: 'none' }], 520) }
      else { fall.classList.add('flies'); iris.go(up) }
      // the rest of the bar follows the button out of the edge, the time number by number
      if (!up) { for (const x of others) animate(x, [{ opacity: 1 }, { opacity: 0 }], motion.fast); return }
      others.flatMap(x => [...x.children]).forEach((x, i) => animate(x, [{ opacity: 0, filter: 'blur(6px)', transform: 'translateY(-16px)' }, { opacity: 1, filter: 'blur(0)', transform: 'none' }], 520, { delay: 330 + i * 26, fill: 'backwards' }))
    },
    // the sentence comes out of a slight blur, letter by letter, the button is its end
    enter() {
      letters.forEach((l, i) => animate(l, [{ opacity: 0, filter: 'blur(9px)', transform: 'translateY(.14em)' }, { opacity: 1, filter: 'blur(0)', transform: 'none' }], 620, { delay: 40 + i * 24, fill: 'backwards' }))
      animate(spin, [{ opacity: 0, transform: 'scale(.3)' }, { opacity: 1, transform: 'none' }], 720, { delay: 330, fill: 'backwards' })
    },
    stop() { iris.stop(); hooks.opening.end(); heat.remove(); wet.remove() }
  }
}
