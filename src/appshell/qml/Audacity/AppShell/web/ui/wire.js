import { clamp } from './kit.js'

// the line every effect is set on. it hangs like a string: what lands on it or pulls at it runs along to both ends and dies down.
// how it looks at rest says what the effect does, so nobody has to read anything

const GAP = 8, FINE = 2                       // px between the points that swing and the points that are drawn
const SPEED = 2100, BACK = 120, LOSS = 7, SOFT = 1700, STEP = .002
export const RIM = 28                         // room around it, so nothing is cut off

const smooth = v => { v = clamp(v, 0, 1); return v * v * (3 - 2 * v) }
// the same rough edge every time
const rough = Float32Array.from({ length: 1024 }, (_, i) => { const v = Math.sin(i * 127.1 + 311.7) * 43758.5453; return (v - Math.floor(v)) * 2 - 1 })

// x and w in px, high is how far it may go up and down
export const LOOKS = {
  // quiet to loud
  amplify: (x, w, high) => Math.sin(x / 26 * Math.PI * 2) * high * (.05 + .95 * (x / w) ** 1.5) * smooth((w - x) / 34) * smooth(x / 12),
  // slow to quick
  pitch(x, w, high) {
    const from = 120, to = 13, l = Math.log(to / from), t = x / w
    return Math.sin(Math.PI * 2 * w / from * (1 - Math.exp(-l * t)) / l) * high * .52 * smooth((w - x) / 26) * smooth(x / 26)
  },
  // rough to smooth
  noise(x, w, high) {
    const t = x / w, i = x / 3.4, a = Math.floor(i), r = rough[a & 1023] + (rough[(a + 1) & 1023] - rough[a & 1023]) * (i - a)
    return (Math.sin(x / 74 * Math.PI * 2) * high * .34 + r * high * .62 * (1 - t) ** 1.5) * smooth((w - x) / 26) * smooth(x / 10)
  },
  // deep to bright, how big the waves are is up to the eq
  eq(x, w, big) {
    const from = 96, to = 13, l = Math.log(to / from)
    return Math.sin(Math.PI * 2 * w / from * (1 - Math.exp(-l * x / w)) / l) * big * smooth((w - x) / 26) * smooth(x / 26)
  }
}

export function wire(canvas, look) {
  const g = canvas.getContext('2d')
  let W = 0, H = 0, dpr = 1, n = 0, off = new Float32Array(2), speed = new Float32Array(2), left = 0
  const line = {
    mid: 0, high: 0, get w() { return W }, get h() { return H },
    // how far to both sides of a place there is a line at all
    from: 0, reach: 0,
    size(w, h, mid, high) {
      const d = devicePixelRatio
      if (w === W && h === H && d === dpr) return false
      W = w; H = h; dpr = d
      Object.assign(line, { mid, high })
      canvas.width = Math.round((w + RIM * 2) * d); canvas.height = Math.round(h * d)
      canvas.style.width = canvas.width / d + 'px'; canvas.style.height = canvas.height / d + 'px'
      n = Math.max(3, Math.ceil(w / GAP) + 1)
      off = new Float32Array(n); speed = new Float32Array(n)
      return true
    },
    // it is held at x, y away from where it rests, and everything else follows
    swing(dt, x, y) {
      left += dt
      const at = clamp(Math.round(x / GAP), 1, n - 2), k = SPEED * SPEED / (GAP * GAP), s = SOFT / (GAP * GAP)
      while (left >= STEP) {
        left -= STEP
        let before = 0, was = 0
        for (let i = 1; i < n - 1; ++i) {
          const o = off[i], v = speed[i]
          speed[i] = v + ((before + off[i + 1] - 2 * o) * k - o * BACK - v * LOSS + (was + speed[i + 1] - 2 * v) * s) * STEP
          before = o; was = v
        }
        for (let i = 1; i < n - 1; ++i) off[i] += speed[i] * STEP
        const d = y - off[at]
        off[at] = y
        // a little to its sides too, or it would have a corner there
        off[at - 1] += d * .5; off[at + 1] += d * .5
        // the ends are loose
        off[0] = off[1]; off[n - 1] = off[n - 2]
        speed[0] = speed[1]; speed[n - 1] = speed[n - 2]
      }
    },
    get calm() { for (let i = 1; i < n - 1; ++i) if (Math.abs(off[i]) > .12 || Math.abs(speed[i]) > 6) return false; return true },
    still() { off.fill(0); speed.fill(0) },
    // how far it is out of its place there
    out(x) {
      const i = clamp(x / GAP, 0, n - 1.001), a = Math.floor(i), t = i - a
      const p0 = off[Math.max(0, a - 1)], p1 = off[a], p2 = off[a + 1], p3 = off[Math.min(n - 1, a + 2)]
      return p1 + .5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)))
    },
    // how much of it is there yet, 0 to 1
    here: x => smooth((line.reach - Math.abs(x - line.from)) / 130),
    y(x) { return look(x, W, line.high) * line.here(x) + line.out(x) },
    // on is the coloured part, wall is where it ends for now, all in px. or shade says for every place how much colour, 0 to 1
    draw({ ink, faint, tint }, on, wall = W, shade = null) {
      g.setTransform(dpr, 0, 0, dpr, 0, 0)
      g.clearRect(0, 0, canvas.width, canvas.height)
      const a = Math.max(0, line.from - line.reach), b = Math.min(W, line.from + line.reach)
      if (b - a < 1) return
      g.setTransform(dpr, 0, 0, dpr, RIM * dpr, line.mid * dpr)
      const path = new Path2D()
      path.moveTo(a, line.y(a))
      for (let x = Math.ceil(a / FINE) * FINE; x < b; x += FINE) path.lineTo(x, line.y(x))
      path.lineTo(b, line.y(b))
      g.lineWidth = 2.2
      g.lineCap = g.lineJoin = 'round'
      const part = (l, r, color) => {
        if (r <= l) return
        g.save()
        g.beginPath(); g.rect(l, -line.mid, r - l, H); g.clip()
        g.strokeStyle = color
        g.stroke(path)
        g.restore()
      }
      if (shade) {
        const hue = g.createLinearGradient(0, 0, W, 0)
        for (let i = 0; i <= 24; ++i) hue.addColorStop(i / 24, `color-mix(in srgb, ${tint} ${(clamp(shade(i / 24), 0, 1) * 100).toFixed(1)}%, ${ink})`)
        return part(-RIM, W + RIM, hue)
      }
      const [l, r] = on
      part(-RIM, Math.min(l, wall), ink)
      part(l, r, tint)
      part(r, wall, ink)
      if (wall < W) part(Math.max(wall, r), W + RIM, faint)
      else part(Math.max(W, r), W + RIM, ink)
    }
  }
  return line
}
