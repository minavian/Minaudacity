import { animate, still } from './core.js'
import { clamp } from './kit.js'

// the sentence turns into the line of silence every track starts from. the letters are cut into fine strokes, the strokes
// gather around the line like a wave and calm down, first at the button and then further out. one clock moves all of it, run backwards it writes the words again

const FRONT = 150     // it reaches the last letter after this long
const SLIT = 80       // whole letters to strokes
const FORM = 210      // the strokes of a letter to the bars of a wave
const MOVE = [40, 270], CALM = [50, 260]      // both waves to the middle, and down to a line
const RIPPLE = [.55, 1.3, 26]                 // how deep, a hill is 2 pi times 1.3 strokes long and passes in 2 pi times 26 ms
const LINE = .8       // as thick as silence in waves.js
const END = 1115, HOME = 1.75                 // all of it, and how much faster it goes back
const WHOLE = SLIT + CALM[0] + CALM[1], WRITE = .86     // after this long a stroke of a letter lies in the line, and how quick the button writes one
// from FLAT on it's one thin line and the sound area draws it itself. then what comes out of it, each w/ its start and its time:
// the sound area opens up, the playhead grows, the recording opens, the rest of the line is drawn in, it gets the colour of the wave
const FLAT = 545, OPEN = [485, 460], HEAD = [550, 440], WAVE = [550, 360], PULL = [640, 470], TINT = [545, 260]

// starts softly and its speed runs out, no edge anywhere. the button moves the same way. the last hundredth is left out, else it never ends
const calms = (t, time) => { if (t <= 0) return 0; if (t >= time) return 1; const s = 8.4 * t / time; return (1 - Math.exp(-s) * (1 + s + s * s / 2)) * 1.01016 }
const soft = v => v <= 0 ? 0 : v >= 1 ? 1 : v * v * (3 - 2 * v)
const mix = (a, b, t) => a + (b - a) * t

// where the words stand, an empty box stands on the baseline. and the strip of the screen around them, in whole pixels, so nothing gets softer on the way
export function stands(page, say, y) {
  const box = page.getBoundingClientRect(), k = box.width / page.offsetWidth || 1, dpr = devicePixelRatio || 1, style = getComputedStyle(say), size = parseFloat(style.fontSize)
  const foot = document.createElement('i')
  foot.style.cssText = 'display:inline-block;width:0;height:0'
  const spots = [...say.querySelectorAll('.word')].map(w => { w.append(foot); const r = w.getBoundingClientRect(), f = foot.getBoundingClientRect(); return { text: w.textContent, x: (r.left - box.left) / k, y: (f.bottom - box.top) / k, row: w.parentNode, right: (r.right - box.left) / k } })
  foot.remove()
  const rows = [...new Set(spots.map(s => s.row))].map(r => ({ y: spots.find(s => s.row === r).y, end: Math.max(...spots.filter(s => s.row === r).map(s => s.right)) }))
  const top = Math.floor(Math.min(rows[0].y - size, y - size * .8) * dpr), low = Math.ceil(Math.max(rows.at(-1).y + size * .4, y + size * .8) * dpr)
  // in pixels of the screen, scaled up the edges come out a bit different than on the page
  const pen = g => {
    g.font = `${style.fontWeight} ${size * dpr}px ${style.fontFamily}`
    g.letterSpacing = (parseFloat(style.letterSpacing) || 0) * dpr + 'px'
    for (const s of spots) g.fillText(s.text, s.x * dpr, s.y * dpr - top)
  }
  return { dpr, size, spots, rows, top, W: Math.round(page.offsetWidth * dpr), H: low - top, pen }
}

// from() is the middle of the button, line() where the track will be, show(t) moves everything else along
function zip({ page, say, from, line, show }) {
  const canvas = document.createElement('canvas'), g = canvas.getContext('2d')
  const pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  canvas.className = 'hush'
  canvas.setAttribute('aria-hidden', 'true')
  let kept = null, now = 0, speed = 0, to = 0, frame = 0, last = 0, given = false
  // while it's written every stroke has a time of its own, Infinity is not written yet
  let held = null, back = 0, beat = 0, writing = null

  const colors = () => ({ color: getComputedStyle(say).color, ground: getComputedStyle(document.documentElement).getPropertyValue('--ground') })

  // ---- the letters as they stand on the page, and every upright stroke they are made of
  function take() {
    const style = getComputedStyle(say), { color, ground } = colors()
    const L = line(), at = from(), key = [page.offsetWidth, page.offsetHeight, say.offsetWidth, devicePixelRatio, L.y, L.x0, style.font, style.letterSpacing].join()
    if (kept?.key === key) return Object.assign(kept, { color, ground })
    const { dpr, size, spots, rows, top, W, H, pen: write } = stands(page, say, L.y)
    const P = Math.max(4, Math.round(size * dpr / 37)), S = P - 2 * Math.max(1, Math.round(P * .17))
    canvas.width = pen.canvas.width = W
    canvas.height = pen.canvas.height = H
    Object.assign(canvas.style, { top: top / dpr + 'px', width: W / dpr + 'px', height: H / dpr + 'px' })
    write(pen)

    const x0 = Math.round(L.x0 * dpr), x1 = Math.round(L.x1 * dpr), left = Math.min(...spots.map(s => s.x)) * dpr
    const before = Math.max(0, Math.ceil((x0 - left) / P)), start = x0 - before * P, n = Math.ceil((x1 - start) / P)
    const data = pen.getImageData(0, 0, W, H).data, px = at.x * dpr, py = at.y * dpr - top
    for (const [r, row] of rows.entries()) {
      row.top = r ? Math.round((row.y - size * .8) * dpr) - top : 0
      row.low = r < rows.length - 1 ? Math.round((rows[r + 1].y - size * .8) * dpr) - top : H
      row.mid = (row.y - size * .3) * dpr - top
      row.ink = new Float32Array(n)
      row.runs = Array.from({ length: n }, () => [])
    }
    const edge = (P - S) / 2
    for (let i = 0; i < n; ++i) {
      const x = start + i * P
      if (x < 0) continue
      for (const row of rows) {
        let on = false, a = 0, was = 0
        for (let y = row.top; y <= row.low; ++y) {
          let v = 0
          if (y < row.low) for (let j = edge; j < P - edge; ++j) v += data[(y * W + x + j) * 4 + 3]
          v /= 255 * S
          // the soft pixels tell where between two of them the edge really is
          if (!on && v >= .5) { on = true; a = y + 1 - v - was }
          else if (on && v < .5) { on = false; const b = y - 1 + was + v; row.runs[i].push({ a, b, off: row.ink[i] }); row.ink[i] += b - a }
          was = v
        }
      }
    }
    // how much ink there is in every column is how loud the wave is there, a bit softened at first and much later on
    const blur = (list, reach) => list.map((_, i) => { let s = 0, all = 0; for (let j = -Math.ceil(reach * 2.4); j <= reach * 2.4; ++j) { const w = Math.exp(-((j / reach) ** 2)); all += w; s += w * (list[i + j] ?? 0) } return s / all })
    const far = Math.max(...spots.flatMap(s => [s.x, s.right]).map(x => Math.abs(x * dpr - px))), begin = size * dpr * .35, most = Math.max(far + 1, start + n * P - px)
    // on a wide screen the rest of the line has to hurry
    const wait = d => FRONT * (d <= far ? Math.max(0, d - begin) / (far - begin) : 1 + Math.min(.35 * (d - far) / (most - far), (d - far) / (far - begin)))
    let cut = 0
    for (const [r, row] of rows.entries()) {
      // from where to where there is ink, w/ the soft edges of the neighbours
      row.from = row.runs.map((_, i) => { const all = [i - 1, i, i + 1].flatMap(j => row.runs[j] ?? []); return [Math.floor(Math.min(...all.map(p => p.a))) - 3, Math.ceil(Math.max(...all.map(p => p.b))) + 3] })
      // the first row goes on as the line, it slopes down to it behind the last letter
      const end = row.end * dpr
      row.down = row.ink.map((_, i) => r ? 0 : soft((start + i * P - end) / (size * dpr * 1.6)))
      // the other one just ends there
      row.line = row.ink.map((_, i) => i < before ? 0 : r ? LINE * dpr * clamp(1 - (start + i * P - end) / (P * 7), 0, 1) : LINE * dpr)
      row.near = blur(row.ink, 1.5).map(v => v * 1.2)
      row.wide = blur(row.ink, 6)
      row.way = row.ink.map((_, i) => Math.abs(start + (i + .5) * P - px) / P)
      row.late = row.ink.map((_, i) => wait(Math.hypot(start + (i + .5) * P - px, (row.mid - py) * .6)))
      row.ink.forEach((v, i) => { if (v) cut = Math.max(cut, row.late[i] + SLIT) })
    }
    return kept = { key, P, S, n, start, rows, color, ground, cut, W, H, y: L.y * dpr - top, line: LINE * dpr }
  }

  // words that are still on their way in
  const comes = () => say.getAnimations({ subtree: true })

  function bar(x, a, b, w) {
    if (b - a <= w) return g.fillRect(x - w / 2, a, w, b - a)
    g.beginPath(); g.roundRect(x - w / 2, a, w, b - a, w / 2); g.fill()
  }

  const moment = t => ({ open: calms(t - OPEN[0], OPEN[1]), head: calms(t - HEAD[0], HEAD[1]), wave: calms(t - WAVE[0], WAVE[1]), reach: t < FLAT ? 0 : 1 - calms(t - PULL[0], PULL[1]), tint: calms(t - TINT[0], TINT[1]) })

  // where a stroke is, 0 in its letter and WHOLE in the line. pressed they start one after the other from the button outwards, or go on from where they were
  const clock = (row, i, t) => held?.[i] ? Math.max(t - row.late[i], held[i] + t - back) : t - row.late[i]

  function draw(t) {
    const { P, S, n, start, rows, W, H, y, line } = kept
    g.clearRect(0, 0, W, H)
    if (t < FLAT) given = false
    if (given) return
    // the words themselves stay where they are at first, only the gaps are painted over them, so nobody sees a change
    const whole = t < kept.cut
    say.style.visibility = whole ? 'visible' : 'hidden'
    if (t <= 0 && !held) return
    if (whole) {
      g.fillStyle = kept.ground
      for (const row of rows) for (let i = 0; i < n; ++i) {
        const u = clock(row, i, t), [a, b] = row.from[i]
        if (u <= 0 || b < a) continue
        const x = start + i * P, gap = (P - S) / 2 * soft(u / SLIT)
        if (u >= SLIT) g.fillRect(x, a, P, b - a)
        else { g.fillRect(x, a, gap, b - a); g.fillRect(x + P - gap, a, gap, b - a) }
      }
    }
    g.fillStyle = kept.color
    for (const [r, row] of rows.entries()) for (let i = 0; i < n; ++i) {
      const u = clock(row, i, t) - SLIT
      if (u <= 0 || u === Infinity) continue
      const ink = row.ink[i], fast = calms(u, FORM * .62), c = calms(u - CALM[0], CALM[1]), e = calms(u, FORM)
      // a ripple runs through it, away from the button
      const h = mix(mix(row.near[i], row.wide[i], c) * (1 - e * RIPPLE[0] * (.5 - .5 * Math.cos(row.way[i] / RIPPLE[1] - (t + beat) / RIPPLE[2]))), row.line[i], c)
      const mid = mix(row.mid, y, mix(calms(u - MOVE[0], MOVE[1]), 1, row.down[i])), x = start + (i + .5) * P
      // the second line gets thinner as it meets the first, so there is no step where they join
      const thin = r ? Math.max(clamp(Math.abs(mid - y) / (line * 3), 0, 1), clamp((h - line) / S, 0, 1)) : 1
      if (thin < .03) continue
      if (ink && e < .985) for (const [j, { a, b, off }] of row.runs[i].entries()) {
        // the pieces of a letter reach into each other, so they close up before they are there
        const by = mid - row.mid, top = mid - h / 2 + h * off / ink, low = top + h * (b - a) / ink
        bar(x, j ? mix(a + by, top - h * .3, fast) : mix(a + by, top, e), j < row.runs[i].length - 1 ? mix(b + by, low + h * .3, fast) : mix(b + by, low, e), S)
      } else {
        const tall = (ink ? h : h * e) * thin
        bar(x, mid - tall / 2, mid + tall / 2, mix(ink ? S : S * e, P, clamp((S - h) / (S - line), 0, 1) * e))
      }
    }
  }

  function step(time) {
    frame = 0
    const dt = clamp(time - last, .5, 34)
    last = time
    // turned round half way it slows down first
    const goal = to ? 1 : -HOME
    speed += (goal - speed) * (1 - Math.exp(-dt / 45))
    now = clamp(now + speed * dt, 0, END)
    if (!to) back += HOME * dt
    if (to ? now >= END : now <= 0 && (!held || back > WHOLE)) return rest()
    draw(now)
    show(moment(now), true)
    frame = requestAnimationFrame(step)
  }
  function rest() {
    cancelAnimationFrame(frame)
    frame = speed = back = beat = 0
    held = writing = null
    page.classList.remove('writes')
    now = to ? END : 0
    canvas.style.display = 'none'
    say.style.visibility = to ? 'hidden' : ''
    show(to ? { open: 1, head: 1, wave: 1, reach: 0, tint: 1 } : { open: 0, head: 0, wave: 0, reach: 0, tint: 0 }, false)
  }

  // the first look, the button writes the words. tip(s) is how far it has come after s more seconds, the line comes out behind it
  // and swells into the letters, a ripple runs through them
  // since is how many ms of it the exe has shown already
  function write(tip, then, since = 0) {
    take()
    held = new Float32Array(kept.n).fill(Infinity)
    writing = { tip, then, edge: -1e9 }
    for (let t = 0; t < since; t += 4) if (!on(Math.min(4, since - t))) return rest()
    page.classList.add('writes')
    canvas.style.display = 'block'
    last = performance.now()
    draw(0)
    frame = requestAnimationFrame(writes)
  }
  function on(dt) {
    const { P, n, start } = kept, was = writing.edge, edge = Math.max(was, writing.tip(dt / 1000) * (devicePixelRatio || 1))
    let left = false
    for (let i = 0; i < n; ++i) {
      const x = start + i * P
      // passed somewhere between two pictures
      if (held[i] === Infinity) { if (x <= edge) held[i] = WHOLE - (edge - x) / (edge - was) * dt * WRITE }
      else held[i] = Math.max(0, held[i] - dt * WRITE)
      left ||= held[i] > 0
    }
    beat -= dt / 2
    return left
  }
  function writes(time) {
    const left = on(clamp(time - last, .5, 34))
    last = time
    Object.assign(kept, colors())
    if (!left) { const { then } = writing; rest(); return then?.() }
    draw(0)
    frame = requestAnimationFrame(writes)
  }

  return {
    canvas, write,
    get writes() { return !!writing },
    // the sound area has drawn the line, in the same frame it goes here
    given() { given = true; if (kept) g.clearRect(0, 0, kept.W, kept.H) },
    // looks at the letters while nothing moves, so the press costs nothing
    ready() { if (!frame && !to && !still.peek() && !comes().length) take() },
    to(on) {
      to = on ? 1 : 0
      if (still.peek()) return rest()
      for (const a of comes()) a.finish()
      take()
      canvas.style.display = 'block'
      // pressed before it was done, what isn't there yet is a line at once
      if (writing) {
        cancelAnimationFrame(frame)
        frame = 0
        writing = null
        page.classList.remove('writes')
        held = held.length === kept.n ? held.map(v => v === Infinity ? WHOLE : v) : null
      }
      if (frame) return
      speed = on ? 1 : -HOME
      last = performance.now()
      draw(now)
      show(moment(now), true)
      frame = requestAnimationFrame(step)
    },
    set(on) { to = on ? 1 : 0; rest() },
    stop() { cancelAnimationFrame(frame); frame = 0 }
  }
}

const BASE = 200                              // as wide as the button is drawn
const PACE = { x: 12.5, y: 10.5, s: 10.5 }    // per second, to the side it is a bit quicker, that bends its way
const TIP = .07, OUT = -24                    // as small as it is while it writes, and where it comes from, just outside the window
export function hush({ page, floor, dock, orb, fall, spin, disc, say, slot, others, head, hooks, landed, place, centre, rest, lies }) {
  const words = zip({ page, say, from: () => centre(slot), line, show })
  dock.before(words.canvas)
  disc.addEventListener('pointerenter', words.ready)

  // the line the words turn into, it lies where the track will be and starts where its sound will
  let room = null
  function line() {
    room = { left: head.offsetWidth + hooks.zero, low: floor.offsetHeight }
    return { x0: floor.offsetLeft + room.left, x1: floor.offsetLeft + floor.offsetWidth, y: floor.offsetTop + hooks.middle() }
  }
  // the sound area is a slit around the line at first
  function show(now, moves) {
    page.classList.toggle('hums', moves)
    lies(now.open > .97)
    head.style.setProperty('--come', now.wave.toFixed(3))
    hooks.comes(now, words.given)
    if (now.open === 1) { floor.style.clipPath = ''; return }
    if (!now.open) { floor.style.clipPath = 'inset(50%)'; return }
    const y = hooks.middle(), t = 1 - now.open, top = (y - .4) * t, low = (room.low - y - .4) * t
    floor.style.clipPath = `inset(${top.toFixed(2)}px 0 ${low.toFixed(2)}px ${(room.left * t).toFixed(2)}px round ${Math.min(22, (room.low - top - low) / 2).toFixed(2)}px)`
  }

  // the button runs three soft steps behind its goal, so the speed comes and goes w/o an edge, also when it turns round on the way
  const now = { x: 0, y: 0, s: 1 }, speed = { x: 0, y: 0, s: 0 }, pull = { x: 0, y: 0, s: 0 }
  let goal = null, down = false, wing = 0, before = 0
  function put(at) {
    cancelAnimationFrame(wing)
    wing = 0
    goal = at
    Object.assign(now, at)
    for (const n in now) speed[n] = pull[n] = 0
    fall.classList.remove('flies')
    rest(now)
  }
  function wings(time) {
    const t = clamp((time - before) / 1000, .0005, .034)
    before = time
    for (const n in now) {
      const w = PACE[n], d = now[n] - goal[n], b = speed[n] + w * d, c = pull[n] + 2 * w * speed[n] + w * w * d, e = Math.exp(-w * t)
      const p = d + b * t + c * t * t / 2, p1 = b + c * t
      now[n] = goal[n] + p * e
      speed[n] = (p1 - w * p) * e
      pull[n] = (c - 2 * w * p1 + w * w * p) * e
    }
    const left = Math.hypot(now.x - goal.x, now.y - goal.y)
    if (left < .06 && Math.abs(now.s - goal.s) * BASE < .06) { put(goal); return landed(down) }
    rest(now)
    if (left < 1.5) landed(down)
    wing = requestAnimationFrame(wings)
  }

  return {
    set(up) { put(place(up)); words.set(up) },
    go(up, { files, morphed }) {
      // files took the words away already
      if (up && files) { words.set(true); if (!morphed) animate(floor, [{ opacity: 0 }, { opacity: 1 }], 420) } else words.to(up)
      goal = place(up)
      down = up
      fall.classList.add('flies')
      if (!wing) { before = performance.now(); wing = requestAnimationFrame(wings) }
      // what lies beside the button wakes up as it gets there, letter by letter and the nearest first
      if (up) for (const x of others) {
        const time = x.matches('.time'), bits = time ? [...x.children].reverse() : [...x.children].flatMap(b => [...b.children])
        bits.forEach((b, i) => animate(b, [{ opacity: 0, filter: 'blur(6px)', transform: 'translateY(.22em)' }, { opacity: 1, filter: 'blur(0)', transform: 'none' }], 460, { delay: 440 + i * (time ? 26 : 52), fill: 'backwards', easing: 'cubic-bezier(.3, .3, .2, 1)' }))
      } else for (const x of others) animate(x, [{ opacity: 1, filter: 'blur(0)' }, { opacity: 0, filter: 'blur(5px)' }], 160)
    },
    // files are held over it, on its way home it writes to the end at once
    held() { if (words.writes) put(place(false)); words.set(false) },
    // the button runs in along the line the words come out of, writes them, and is their last one. same as on the website
    // the exe has the same in starter.cpp, it goes on from where that one is
    enter(since = 0) {
      const end = place(false), y = line().y
      let t = 0, x = OUT, edge = OUT, top = 0, there = false
      put({ x, y, s: TIP })
      fall.classList.add('flies')
      words.write(dt => {
        // it starts and arrives softly, on the line first, from half way on it goes to its place and grows
        t += dt
        const w = 7.2 * t, k = 1 - (1 + w + w * w / 2) * Math.exp(-w), was = x, old = { ...now }
        x = mix(OUT, end.x, k)
        top = Math.max(top, (x - was) / dt)
        if (!there) {
          there = k > .9995
          put(there ? end : { x, y: mix(y, end.y, soft((k - .5) / .5)), s: mix(TIP, end.s, soft((k - .4) / .6)) })
          if (!there) {
            fall.classList.add('flies')
            // pressed now it goes on from here w/o a stop
            for (const n in now) speed[n] = (now[n] - old[n]) / dt
          }
        }
        // past the button the writing goes on by itself, as quick as it was
        return edge = Math.max(x, k > .4 ? edge + top * .92 * dt : OUT)
      }, words.ready, since)
      // the words were done sooner than the button
      if (since && !words.writes && !there) put(end)
    },
    stop() {
      cancelAnimationFrame(wing)
      disc.removeEventListener('pointerenter', words.ready)
      words.set(true)
      words.canvas.remove()
      head.style.removeProperty('--come')
    }
  }
}
