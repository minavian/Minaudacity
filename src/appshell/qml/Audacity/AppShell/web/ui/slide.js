import { h, effect, engine, untracked, onCleanup, spring, still } from './core.js'
import { icon, clamp } from './kit.js'

// a whole bar that is slid over to switch something on, the color follows the ball and a wave lives in it
// the words never move, the color only uncovers other ones
const BALL = 36, PAD = 6

export function slide(name, off, on, sign, get, set) {
  const wave = h('canvas'), pen = wave.getContext('2d')
  const said = h('b', on), fill = h('div.fill', { 'aria-hidden': 'true' }, said, wave)
  const shape = h('i'), ball = h('div.grip', { 'aria-hidden': 'true' }, shape, icon(sign, 18))
  const ways = h('div.ways', { 'aria-hidden': 'true' }, icon('right', 14), icon('right', 14), icon('right', 14))
  const el = h('button.slideover', { type: 'button', role: 'switch', 'aria-label': name, 'aria-checked': () => String(!!get()) }, h('b.off', { 'aria-hidden': 'true' }, off), ways, fill, ball)

  let way = 0, from = 0, loud = 0, frame = 0, last = 0, phase = 0, grab = null, slid = false, goal = null, asked = 0
  const at = spring({ x: 0 }, draw, { k: 420, c: 34 })
  function draw(s, v) {
    const x = clamp(s.x, 0, way), p = way ? x / way : 0, gap = PAD * (1 - p)
    ball.style.transform = `translateX(${x.toFixed(2)}px)`
    const long = Math.min(.16, Math.abs(v.x) / 9000)
    shape.style.transform = `scale(${1 + long},${1 - long * .6})`
    fill.style.clipPath = `inset(${gap.toFixed(2)}px ${(way - x + gap).toFixed(2)}px ${gap.toFixed(2)}px ${gap.toFixed(2)}px round 24px)`
    fill.style.opacity = Math.min(1, x / 3).toFixed(3)
    ways.style.opacity = (1 - Math.min(1, p * 2.5)).toFixed(3)
    loud = Math.max(loud, Math.min(1, Math.abs(v.x) / 900))
    if (x > .5) run()
  }

  // ---- the wave, loud while the ball moves, only breathing when it lies there
  function paint(now) {
    frame = 0
    if (!el.isConnected) return
    const dt = Math.min(40, now - last), dpr = devicePixelRatio
    last = now
    phase += dt * (.0022 + loud * .009)
    loud *= Math.exp(-dt / 420)
    const w = wave.offsetWidth, tall = wave.offsetHeight
    if (wave.width !== Math.round(w * dpr) || wave.height !== Math.round(tall * dpr)) { wave.width = Math.round(w * dpr); wave.height = Math.round(tall * dpr) }
    pen.setTransform(dpr, 0, 0, dpr, 0, 0)
    pen.clearRect(0, 0, w, tall)
    pen.fillStyle = getComputedStyle(fill).color
    const n = Math.floor((w + 3) / 6)
    pen.beginPath()
    for (let i = 0; i < n; ++i) {
      const swing = .5 + .5 * Math.sin(i * .62 - phase * 2.1) * Math.sin(i * .23 + phase * 1.3), ends = Math.sin(Math.PI * (i + .7) / (n + .4))
      const high = 3 + (tall - 3) * swing * ends * (.3 + .7 * loud)
      pen.roundRect(i * 6, (tall - high) / 2, 3, high, 1.5)
    }
    pen.fill()
    if (!still.peek() && (at.now.x > .5 || loud > .01)) run()
  }
  function run() { if (!frame) { if (performance.now() - last > 60) last = performance.now() - 16; frame = requestAnimationFrame(paint) } }

  // ---- the hand, anywhere on the bar
  const rest = (v, more) => at.to({ x: v ? way : 0 }, { k: 260, c: 25, ...more })
  function choose(v) {
    goal = v
    rest(v)
    clearTimeout(asked)
    // the engine says yes a moment later, if it never does the bar goes back
    asked = setTimeout(() => { goal = null; if (!grab) rest(!!untracked(get)) }, 900)
    if (v !== !!untracked(get)) set(v)
  }
  const isOn = () => goal ?? !!untracked(get)
  el.addEventListener('pointerdown', e => {
    if (e.button || grab) return
    clearTimeout(nudge)
    el.setPointerCapture(e.pointerId)
    from = clamp(at.now.x, 0, way)
    grab = { id: e.pointerId, x: e.clientX, last: e.clientX, time: e.timeStamp, speed: 0, on: false }
  })
  el.addEventListener('pointermove', e => {
    if (grab?.id !== e.pointerId) return
    const k = el.getBoundingClientRect().width / el.offsetWidth || 1, by = (e.clientX - grab.x) / k, dt = Math.max(1, e.timeStamp - grab.time)
    grab.speed += ((e.clientX - grab.last) / k / dt - grab.speed) * Math.min(1, dt / 30)
    grab.last = e.clientX; grab.time = e.timeStamp
    if (!grab.on && Math.abs(by) < 3) return
    grab.on = true
    at.to({ x: clamp(from + by, 0, way) }, { k: 1500, c: 72 })
  })
  const lets = (e, take) => {
    if (grab?.id !== e.pointerId) return
    const g = grab
    grab = null
    if (!g.on) return
    slid = true
    setTimeout(() => { slid = false })
    // a quick flick counts too, held still for a moment it doesn't
    const speed = e.timeStamp - g.time > 80 ? 0 : g.speed, x = clamp(from + (g.last - g.x), 0, way)
    take ? choose(Math.abs(speed) > .5 ? speed > 0 : x > way / 2) : rest(isOn())
  }
  el.addEventListener('pointerup', e => lets(e, true))
  for (const n of ['pointercancel', 'lostpointercapture']) el.addEventListener(n, e => lets(e, false))
  el.addEventListener('click', e => { e.stopPropagation(); if (!slid) choose(!isOn()) })
  el.addEventListener('keydown', e => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
    e.preventDefault(); e.stopPropagation()
    choose(e.key === 'ArrowRight')
  })

  effect(() => { const v = !!get(); if (goal === v) { goal = null; clearTimeout(asked) } else if (goal === null && !grab && way) rest(v) })
  const size = new ResizeObserver(() => {
    const now = el.offsetWidth - BALL - 2 * PAD
    if (now === way || now <= 0) return
    way = now
    const left = said.offsetLeft + said.offsetWidth + 16
    wave.style.left = left + 'px'
    wave.style.width = Math.max(0, el.offsetWidth - left - BALL - 2 * PAD - 8) + 'px'
    if (!grab) at.set({ x: isOn() ? way : 0 })
  })
  size.observe(el)
  // off, it leans over once, so everybody sees that it can be slid
  const nudge = setTimeout(() => { if (!grab && !still.peek() && !isOn()) { at.speed.x = 420; rest(false, { k: 170, c: 15 }) } }, 750)
  onCleanup(() => { clearTimeout(nudge); clearTimeout(asked); cancelAnimationFrame(frame); size.disconnect(); at.stop() })
  return el
}

export const computerSound = () => slide('Record computer sound', 'Record computer sound', 'Computer sound is on', 'screen', () => engine('api')?.computerSound, v => engine('api').$put('computerSound', v))
