import { emitPage, onPage, still } from './core.js'

// the window hangs over the edge of the screen, what matters stays in the part that can be seen

const AIR = 14                      // to the edge
const SOFT = 24                     // it leaves its place this early, so it never starts w/ a jerk
const PULL = 50, LEAD = .004        // how tight it holds on, and how far it looks ahead, the window is always a picture early
const EVEN = .012                   // the window's steps come unevenly, its speed is evened out over this long
const STEP = .004, FASTEST = 4000, JUMP = 140

const between = (v, a, b) => Math.min(b, Math.max(a, v))

// left top right bottom in pixels of the screen
let cut = [0, 0, 0, 0]
const hears = new Set()
onPage('cut', now => { cut = now.split(' ').map(Number); for (const f of hears) f() })

// how far it goes in one direction. v is its place, before and after how much room it takes, from and to what is cut off
export function dodge(v, before, after, from, to, size) {
  if (from <= 0 && to <= 0) return 0
  const lo = from + before, hi = size - to - after
  // hardly anything is left, then the middle of that
  if (lo > hi) return between((lo + hi) / 2, Math.min(before, size - after), Math.max(before, size - after)) - v
  // the bend is never wider than the room it has at home, so nothing moves while nothing is cut
  const push = (over, room) => { const w = between(room, .01, SOFT); return over <= -w ? 0 : over >= w ? over : (over + w) ** 2 / (4 * w) }
  const goal = v + (from > 0 ? push(lo - v, v - before) : 0) - (to > 0 ? push(v - hi, size - after - v) : 0)
  return between(goal, Math.min(lo, v), Math.max(hi, v)) - v
}

// one direction, a spring that knows how fast its goal moves, so it neither lags behind nor trembles
export function follower() {
  let at = 0, speed = 0, goal = 0, pace = 0
  return {
    get at() { return at },
    jump(to) { at = goal = to; speed = pace = 0 },
    // true once it rests
    step(to, dt) {
      const way = to - goal
      goal = to
      // another place, not the hand
      const now = Math.abs(way) > JUMP ? 0 : between(way / dt, -FASTEST, FASTEST)
      const n = Math.ceil(dt / STEP), d = dt / n
      for (let i = 0; i < n; ++i) {
        pace += (now - pace) * (1 - Math.exp(-d / EVEN))
        speed += (PULL * PULL * (to + pace * LEAD - at) + 2 * PULL * (pace - speed)) * d
        at += speed * d
      }
      if (Math.abs(to - at) > .05 || Math.abs(speed) > 2 || Math.abs(pace) > 2) return false
      at = to
      speed = pace = 0
      return true
    }
  }
}

// spot says where it belongs and how much room it takes, null when it should be at home. put gets how far away from there it is
export function keepInView(spot, put) {
  const x = follower(), y = follower()
  let frame = 0, last = 0, home = null

  function goals() {
    if (!home) return [0, 0]
    const k = devicePixelRatio || 1, [l, t, r, b] = cut.map(v => v / k), whole = v => Math.round(v * k) / k
    return [whole(dodge(home.x, home.left, home.right, l, r, home.w)), whole(dodge(home.y, home.up, home.down, t, b, home.h))]
  }
  const paint = () => put(x.at, y.at)
  function run(time) {
    frame = 0
    // the first picture has none before it
    const dt = last ? between((time - last) / 1000, .001, .034) : .008, [gx, gy] = goals()
    last = time
    const a = x.step(gx, dt), b = y.step(gy, dt)
    paint()
    if (a && b) last = 0
    else frame = requestAnimationFrame(run)
  }
  function hear() {
    if (still.peek()) return jump()
    if (frame) return
    const [gx, gy] = goals()
    if (gx !== x.at || gy !== y.at) frame = requestAnimationFrame(run)
  }
  function jump() {
    cancelAnimationFrame(frame)
    frame = last = 0
    const [gx, gy] = goals()
    x.jump(gx); y.jump(gy)
    paint()
  }
  hears.add(hear)
  emitPage('window.cut')
  return {
    get x() { return x.at },
    get y() { return y.at },
    // it belongs somewhere else now, it glides there, at once when the window changed its size
    look(atOnce = false) { home = AIRED(spot()); atOnce ? jump() : hear() },
    stop() { hears.delete(hear); cancelAnimationFrame(frame); frame = 0 }
  }
}
const AIRED = s => s && { ...s, left: s.left + AIR, right: s.right + AIR, up: s.up + AIR, down: s.down + AIR }
