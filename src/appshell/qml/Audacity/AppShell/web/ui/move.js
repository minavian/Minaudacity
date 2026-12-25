import { animate, still } from './core.js'
import { spell } from './letters.js'

// one curve for everything at the start: it sets off softly, runs, and the speed simply runs out.
// three brakes in a row, so a new goal midway takes over the place, the speed and the push, nothing jerks
export const PACE = 10.5      // per second, everything is 12.5 / PACE long
const LONG = 12.5

export const curve = (ms, pace = PACE) => { const x = ms * pace / 1000; return x <= 0 ? 0 : 1 - (1 + x + x * x / 2) * Math.exp(-x) }
export const easing = `linear(${Array.from({ length: 61 }, (_, i) => +(curve(i / 60 * LONG, 1000) / curve(LONG, 1000)).toFixed(4))})`
export const long = (pace = PACE) => LONG / pace * 1000

// parts are [element, p => keyframe], p goes from 0 to 1 and back, may be turned around at any time.
// the compositor plays it, so it stays smooth while the page is busy
export function journey(...parts) {
  const pace = PACE, time = LONG / pace, n = Math.ceil(time * 60)
  let p = 0, y = 0, v = 0, a = 0, wait = 0, runs = []
  // what is left of the way, how fast and how hard it is pushed
  const at = t => {
    const b = v + pace * y, c = (a + 2 * pace * v + pace * pace * y) / 2, q = y + (b + c * t) * t, d = b + 2 * c * t, e = Math.exp(-pace * t)
    return [q * e, (d - pace * q) * e, (2 * c - 2 * pace * d + pace * pace * q) * e]
  }
  const passed = () => runs[0]?.playState === 'running' || runs[0]?.playState === 'paused' ? Math.max(0, (runs[0].currentTime ?? 0) - wait) / 1000 : Infinity
  function stop() {
    const t = passed();
    [y, v, a] = t === Infinity ? [0, 0, 0] : at(t)
    for (const r of runs) r.cancel()
    runs = []
  }
  return {
    get at() { const t = passed(); return p + (t === Infinity ? 0 : at(t)[0]) },
    // -> true when it got there, false when something came in between
    go(to, later = 0) {
      stop()
      y += p - to
      p = to
      if (still.peek()) { y = v = a = 0; return Promise.resolve(true) }
      wait = Math.abs(v) > .01 ? 0 : later
      const rest = at(time)[0], way = Array.from({ length: n + 1 }, (_, i) => p + at(i / n * time)[0] - rest * i / n)
      const mine = runs = parts.map(([el, frame]) => el.animate(way.map(frame), { duration: time * 1000, delay: wait, fill: 'backwards' }))
      return mine[0].finished.then(() => mine === runs, () => false)
    },
    set(to) { stop(); y = v = a = 0; p = to }
  }
}

// ms after the press: the sheet follows, the first track opens on it, its edge is under the round button, the record button has arrived
const SHEET = 110, FIRST = 320, UNDER_BALL = 780, LANDS = 1040
const LETTER = 13, TURN = 18   // a single letter is a little quicker than the rest, and ms between two of them
const BULGE = .14     // how round the way of the button is

// all of it is one move, the letters and the button go at once, the tracks and the bar are one sheet that is drawn up
export function move({ page, floor, dock, orb, fall, spin, start, hooks, landed, place: spot, rest, lies }) {
  for (const [n, v] of [['--move', easing], ['--long', long(LETTER) + 'ms'], ['--turn', TURN + 'ms']]) page.style.setProperty(n, v)
  let from = null, to = null, path = null, below = 0, lands = 0, covers = 0

  // the bar may be on its way right now
  function place(down) {
    const at = spot(down), r = page.getBoundingClientRect(), k = r.width / page.offsetWidth || 1
    if (down) at.y = (r.height - dock.getBoundingClientRect().height / 2) / k
    return at
  }
  // from the end of the line out to the right and down to the middle of the bar, a piece of a circle
  function measure() {
    const a = from = place(false), b = to = place(true), dx = b.x - a.x, dy = b.y - a.y, far = Math.hypot(dx, dy) || 1
    const bulge = far * BULGE, r = far * far / 8 / bulge + bulge / 2, half = Math.asin(far / 2 / r), ux = dx / far, uy = dy / far
    path = p => { const t = (2 * p - 1) * half, along = r * Math.sin(t), out = r * Math.cos(t) - r + bulge; return { x: (a.x + b.x) / 2 + ux * along + uy * out, y: (a.y + b.y) / 2 + uy * along - ux * out } }
  }
  const orbit = journey(
    [orb, p => ({ transform: `translateX(${path(p).x.toFixed(3)}px)` })],
    [fall, p => ({ transform: `translateY(${path(p).y.toFixed(3)}px)` })],
    [spin, p => ({ scale: (from.s + (to.s - from.s) * p).toFixed(5) })])
  const lift = p => ({ opacity: 1, transform: `translateY(${((1 - p) * below).toFixed(3)}px)` })
  const sheet = journey([floor, lift], [dock, lift]), rise = journey([dock, lift])
  const calm = () => { clearTimeout(lands); clearTimeout(covers) }

  return {
    // every row is a line its letters slide behind, they leave from the button on and come back the other way round, out and in are their turns
    write() {
      for (const [r, row] of [...start.querySelectorAll('.row')].entries()) {
        const all = spell([...row.querySelectorAll('.word')]), [out, back] = [[3, 0], [0, 9], [0, 0]][r]
        all.forEach((l, i) => { l.style.setProperty('--out', out + all.length - 1 - i); l.style.setProperty('--in', back + i) })
      }
    },
    set(up) {
      calm()
      orbit.set(+up); sheet.set(+up); rise.set(1)
      hooks.sprout(null)
      fall.classList.remove('flies')
      rest(place(up)); lies(up)
    },
    go(up, { morphed }) {
      calm()
      measure()
      rest(up ? to : from)
      fall.classList.add('flies')
      orbit.go(+up).then(done => { if (done) fall.classList.remove('flies') })
      // to the eye it is there a little earlier
      lands = setTimeout(() => landed(up), LANDS)
      if (up) covers = setTimeout(() => lies(true), UNDER_BALL); else lies(false)
      below = page.offsetHeight - floor.offsetTop
      if (up && morphed) { sheet.set(1); below = dock.offsetHeight; rise.set(0); rise.go(1); return }
      if (up && sheet.at < .3) hooks.sprout(FIRST)
      sheet.go(+up, up ? SHEET : 0)
    },
    enter() {
      for (const l of start.querySelectorAll('.say:not(.go) .letter')) animate(l, [{ transform: 'translateY(var(--gone))' }, { transform: 'none' }], long(), { easing, delay: 60 + TURN * l.style.getPropertyValue('--in'), fill: 'backwards' })
      animate(spin, [{ transform: 'scale(0)' }, { transform: 'none' }], long(), { easing, delay: 380, fill: 'backwards' })
    },
    stop() {
      calm()
      orbit.set(0); sheet.set(1); rise.set(1)
      hooks.sprout(null)
      for (const n of ['--move', '--long', '--turn']) page.style.removeProperty(n)
    }
  }
}
