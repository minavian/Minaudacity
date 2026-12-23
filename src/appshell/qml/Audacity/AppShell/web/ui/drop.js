import { h, still } from './core.js'
import { clamp } from './kit.js'

const FLOOR = .6      // the row lies under the words

// a row of soft bars that wakes up under held files, takes the drop as a wave, and turns into the audio
export function rain() {
  const canvas = h('canvas.rain', { 'aria-hidden': 'true' })
  const g = canvas.getContext('2d')
  let W = 0, H = 0, dpr = 1, pitch = 16, n = 0
  let mode = 'off', from = 0, before = 0, frame = 0, fade = 0
  let tall, speed, mid, drift, seed, met
  const at = { x: 0, y: 0, tx: 0, ty: 0 }
  let shape = null, done = null, ink = [255, 169, 198], to = null, turn = 0

  const rgb = c => { canvas.style.color = c; const m = getComputedStyle(canvas).color.match(/[\d.]+/g).map(Number); return /srgb/.test(getComputedStyle(canvas).color) ? m.slice(0, 3).map(v => v * 255) : m.slice(0, 3) }

  function size() {
    const r = canvas.getBoundingClientRect()
    dpr = devicePixelRatio || 1
    if (r.width === W && r.height === H && tall) return
    W = r.width; H = r.height
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr)
    pitch = clamp(W / 96, 11, 20)
    n = Math.ceil(W / pitch)
    tall = new Float32Array(n); speed = new Float32Array(n); mid = new Float32Array(n).fill(H * .5); drift = new Float32Array(n); met = new Uint8Array(n)
    seed = Float32Array.from({ length: n }, (_, i) => { const s = Math.sin(i * 127.1 + 311.7) * 43758.5; return s - Math.floor(s) })
  }

  function start(next, now) {
    mode = next
    from = now
    met?.fill(0)
    if (!frame) { before = 0; frame = requestAnimationFrame(tick) }
  }

  function tick(now) {
    frame = 0
    const dt = Math.min(.034, (now - (before || now - 6)) / 1000)
    before = now
    const t = (now - from) / 1000, s = now / 1000
    const k = 1 - Math.exp(-dt / .05)
    at.x += (at.tx - at.x) * k
    at.y += (at.ty - at.y) * k
    fade += ((mode === 'out' ? 0 : 1) - fade) * (1 - Math.exp(-dt / (mode === 'out' ? .13 : .07)))
    turn = mode === 'become' ? Math.min(1, turn + dt / .5) : mode === 'out' ? turn : 0
    // stiff and calm once it knows where to go
    const pull = mode === 'become' ? 210 : 150, brake = mode === 'become' ? 23 : 13
    let still = true
    for (let step = 0; step < 2; ++step) {
      const d = dt / 2
      for (let i = 0; i < n; ++i) {
        const x = (i + .5) * pitch, off = Math.abs(x - at.x)
        let want = 0, y = mid[i], late = t * 2600 > off
        if (mode === 'over') {
          const bell = Math.exp(-((off / 210) ** 2))
          want = late ? 9 + bell * H * .36 * (.45 + .55 * Math.abs(Math.sin(i * .9 + s * 2.6 + seed[i] * 2))) + 12 * (.5 + .5 * Math.sin(s * 2.2 - i * .33)) : 0
          y = H * FLOOR + (at.y - H * FLOOR) * .3 * bell
        } else if (mode === 'load') {
          want = 9 + (22 + 70 * seed[i]) * (.5 + .5 * Math.sin(s * 4.4 - off / 62)) * (.35 + .65 * Math.exp(-off / 620))
          y = H * FLOOR
          if (!met[i] && t * 1900 > off) { met[i] = 1; speed[i] += 2300 * Math.exp(-off / 760) + 260 }
        } else if (mode === 'become') {
          // left to right, like it is being written down
          late = t > x / W * .22
          want = !late ? tall[i] : shape.values[i] < 0 ? 0 : Math.max(3, shape.values[i] * 2 * shape.half)
          y = shape.y
        }
        speed[i] += ((want - tall[i]) * pull - speed[i] * brake) * d
        tall[i] = Math.max(0, tall[i] + speed[i] * d)
        drift[i] += ((y - mid[i]) * 120 - drift[i] * 21) * d
        mid[i] += drift[i] * d
        if (Math.abs(speed[i]) > 9) still = false
      }
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    g.clearRect(0, 0, W, H)
    const c = to && turn ? ink.map((v, i) => v + (to[i] - v) * turn) : ink
    g.fillStyle = `rgba(${c.map(Math.round).join(',')},${fade.toFixed(3)})`
    const wide = pitch * (.44 + .2 * turn)
    g.beginPath()
    for (let i = 0; i < n; ++i) if (tall[i] > .4) g.roundRect((i + .5) * pitch - wide / 2, mid[i] - tall[i] / 2, wide, tall[i], Math.min(wide, tall[i]) / 2)
    g.fill()
    if (mode === 'become' && done && (t > .42 && still || t > 1)) { const f = done; done = null; f() }
    if (mode === 'out' && fade < .01) { mode = 'off'; g.clearRect(0, 0, W, H); tall.fill(0); speed.fill(0); return }
    frame = requestAnimationFrame(tick)
  }

  return {
    canvas,
    get on() { return mode !== 'off' && mode !== 'out' },
    over(x, y) {
      if (still.peek()) return
      at.tx = x; at.ty = y
      if (mode === 'over') return
      size()
      ink = rgb(getComputedStyle(document.documentElement).getPropertyValue('--pastel'))
      if (mode === 'off') { at.x = x; at.y = y; tall.fill(0); speed.fill(0); mid.fill(H * FLOOR); fade = 0 }
      start('over', performance.now())
    },
    drop(x, y) {
      if (still.peek()) return
      if (mode !== 'over') this.over(x, y)
      at.tx = at.x = x; at.ty = y
      start('load', performance.now())
    },
    // -> once every bar stands where the real wave is
    become(next, color) {
      if (still.peek() || mode === 'off') return Promise.resolve()
      shape = { ...next, values: Array.from({ length: n }, (_, i) => next.values[i] ?? -1) }
      to = color ? rgb(color) : null
      return new Promise(ok => { done = ok; start('become', performance.now()) })
    },
    grid() { size(); return { pitch, n, left: canvas.getBoundingClientRect().left } },
    out() { if (mode !== 'off') mode = 'out' }
  }
}
