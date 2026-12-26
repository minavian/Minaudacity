import { h, effect, each, engine, signal, untracked, animate, still, onCleanup } from './core.js'
import { glide, words, roll, whole, clamp, FAINT } from './kit.js'

// a page of its own for everything that was done. pointing at a step shows the sound the way it was then, a click goes there

const COLS = 640          // what is asked for of every step, the bars on screen take the loudest of theirs
const SWEEP = 190         // ms from one side of the picture to the other
const BAR = 4, SPACE = 3  // css pixels

const clock = t => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
const long = s => { const all = Math.round(s * 10) / 10, m = Math.floor(all / 60), hours = Math.floor(m / 60); return (hours ? hours + ':' + String(m % 60).padStart(2, '0') : m) + ':' + (all % 60).toFixed(1).padStart(4, '0') }

// one row of bars, each hangs on a spring of its own. what they should be runs over them from one side
class Bars {
  constructor(n) { this.fit(n) }
  fit(n) { for (const k of ['at', 'speed', 'goal', 'next']) this[k] = new Float32Array(n); this.moves = false }
  aim(peaks) {
    const { next } = this, n = next.length
    for (let i = 0; i < n; ++i) {
      let v = 0
      for (let k = Math.floor(i * COLS / n), end = Math.max(k + 1, Math.floor((i + 1) * COLS / n)); k < end; ++k) v = Math.max(v, peaks?.[k] ?? 0)
      // quiet sounds would be nothing but dots
      next[i] = Math.min(1, v) ** .62
    }
    this.moves = true
  }
  set() { this.goal.set(this.next); this.at.set(this.next); this.speed.fill(0); this.moves = false }
  run(q, from, to) {
    if (!this.moves) return false
    const { at, speed, goal, next } = this, n = at.length
    let busy = from > 0 || to < n
    for (let i = from; i < to; ++i) goal[i] = next[i]
    for (let i = 0; i < n; ++i) {
      const d = at[i] - goal[i], v = speed[i]
      at[i] = goal[i] + q.a * d + q.b * v
      speed[i] = q.c * d + q.d * v
      if (Math.abs(at[i] - goal[i]) > .0008 || Math.abs(speed[i]) > .01) busy = true
    }
    if (!busy) this.set()
    return this.moves = busy
  }
}

// how far a spring gets in this time, exact, so it is the same at every rate of the screen
function pull(dt, w, z) {
  const e = Math.exp(-z * w * dt), wd = w * Math.sqrt(1 - z * z), c = Math.cos(wd * dt), s = Math.sin(wd * dt)
  return { a: e * (c + z * w / wd * s), b: e * s / wd, c: -e * w * w / wd * s, d: e * (c - z * w / wd * s) }
}

// ---- the sound at one step, every track is a row of bars, silence is a row of dots. what it is now stays behind it, faint
function picture(label) {
  const canvas = h('canvas', { role: 'img', 'aria-label': label }), g = canvas.getContext('2d')
  const lanes = new Map()
  let W = 0, H = 0, n = 0, pitch = 1, thick = 1, frame = 0, last = 0, swept = -1e9, back = false, over = false
  let ghosts = { at: 0, speed: 0, goal: 0 }, end = { at: 1, speed: 0, goal: 1 }, colours = null, dyes = 0
  const lane = () => ({ bars: new Bars(n), now: new Bars(n), box: ['y', 'tall', 'there'].reduce((b, k) => (b[k] = { at: 0, speed: 0, goal: 0 }, b), {}), had: null, was: null })
  const wake = () => { if (!frame) { last = performance.now(); frame = requestAnimationFrame(paint) } }
  const dye = () => { const c = getComputedStyle(canvas); colours = { bar: c.getPropertyValue('--pastel'), now: c.getPropertyValue('--ink') } }

  // there is always one, what comes first grows out of the dots and the last one lies down to them again
  function match(list) {
    const want = list?.length ? list : [{ id: 'none', peaks: null }]
    if (want[0].id === 'none' && !lanes.has('none') && lanes.size) { const [id, l] = [...lanes].find(([, l]) => l.box.there.goal) ?? [...lanes][0]; lanes.delete(id); lanes.set('none', l) }
    else if (lanes.has('none') && !want.some(t => lanes.has(t.id))) { const l = lanes.get('none'); lanes.delete('none'); lanes.set(want[0].id, l) }
    return want
  }
  function show(list, now, { ahead = true, ghost = false, until = 1 } = {}) {
    if (!n) return
    const fresh = !lanes.size, want = match(list), tall = 1 / want.length
    want.forEach((t, i) => {
      let l = lanes.get(t.id)
      const is = { y: (i + .5) * tall, tall, there: 1 }
      if (!l) {
        lanes.set(t.id, l = lane())
        for (const k in is) l.box[k].at = is[k]
        l.box.there.at = fresh ? 1 : 0
      }
      for (const k in is) l.box[k].goal = is[k]
      l.had = t.peaks
      l.bars.aim(t.peaks)
      const mine = now?.find(x => x.id === t.id)
      l.was = mine?.peaks ?? null
      l.now.aim(l.was)
      // nobody sees them yet
      if (ghosts.at < .02) l.now.set()
    })
    for (const [id, l] of lanes) if (!want.some(t => t.id === id)) { l.had = null; l.bars.aim(null); l.box.there.goal = 0 }
    ghosts.goal = +ghost
    end.goal = until
    if (fresh) end.at = until
    swept = performance.now(); back = !ahead
    if (still.peek()) { for (const [id, l] of lanes) { if (!l.box.there.goal) { lanes.delete(id); continue } l.bars.set(); l.now.set(); for (const k in l.box) l.box[k].at = l.box[k].goal } ghosts.at = ghosts.goal; end.at = end.goal }
    wake()
  }

  function paint(t) {
    frame = 0
    if (!canvas.isConnected) return
    const dt = clamp((t - last) / 1000, .0005, .05), q = pull(dt, 19, .74), slow = pull(dt, 15, .9), part = clamp((t - swept) / SWEEP, 0, 1), edge = Math.round(part * n)
    last = t
    let busy = part < 1
    const move = s => { const d = s.at - s.goal, v = s.speed; s.at = s.goal + slow.a * d + slow.b * v; s.speed = slow.c * d + slow.d * v; if (Math.abs(s.at - s.goal) > .0008 || Math.abs(s.speed) > .008) busy = true; else { s.at = s.goal; s.speed = 0 } }
    move(ghosts)
    move(end)
    if (t < dyes || !colours) { dye(); busy ||= t < dyes }
    const dpr = devicePixelRatio
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    g.clearRect(0, 0, W, H)
    for (const [id, l] of lanes) {
      const [from, to] = back ? [n - edge, n] : [0, edge]
      if (l.bars.run(q, from, to)) busy = true
      if (l.now.run(q, from, to)) busy = true
      for (const k in l.box) move(l.box[k])
      if (!l.box.there.goal && l.box.there.at < .01) { lanes.delete(id); continue }
      const y = l.box.y.at * H, room = Math.max(0, l.box.tall.at * H * .43 - thick / 2)
      const put = (bars, i) => { const half = Math.max(0, bars.at[i]) * room + thick / 2; g.roundRect(i * pitch, y - half, thick, half * 2, thick / 2) }
      const row = (bars, colour, alpha, stop) => {
        if (alpha < .004) return
        g.globalAlpha = clamp(alpha, 0, 1)
        g.fillStyle = colour
        g.beginPath()
        for (let i = 0; i < stop; ++i) put(bars, i)
        g.fill()
        // past the end of the sound the dots go out over a few of them
        for (let i = stop; i < n; ++i) { g.globalAlpha = clamp(alpha * Math.max(.26, 1 - .74 * (i + 5 - Math.min(5, ends * 2) - ends) / 5), 0, 1); g.beginPath(); put(bars, i); g.fill() }
      }
      const ends = end.at * n
      if (l.was) row(l.now, colours.now, ghosts.at * l.box.there.at * .13, n)
      row(l.bars, colours.bar, l.box.there.at, clamp(Math.ceil(ends), 0, n))
    }
    g.globalAlpha = 1
    if (busy) wake()
  }

  const watch = new ResizeObserver(() => {
    const w = canvas.clientWidth, t = canvas.clientHeight, dpr = devicePixelRatio
    if (!w || !t || w === W && t === H) return
    W = w; H = t
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr)
    thick = whole(BAR); pitch = thick + whole(SPACE)
    const had = n
    n = Math.max(1, Math.floor((W + pitch - thick) / pitch))
    // it's only another size, nothing happened to the sound
    if (had && had !== n) for (const l of lanes.values()) { l.bars.fit(n); l.bars.aim(l.had); l.bars.set(); l.now.fit(n); l.now.aim(l.was); l.now.set() }
    if (frame) cancelAnimationFrame(frame)
    paint(performance.now())
    ready.go()
  })
  watch.observe(canvas)
  const ready = {}
  ready.now = new Promise(go => { ready.go = go })
  // light and dark fade over
  effect(() => { const a = engine('api'); a?.dark; a?.signalColor; dyes = performance.now() + 700; wake() })
  onCleanup(() => {
    if (over) return
    over = true
    watch.disconnect()
    // it lies down while the page leaves
    for (const l of lanes.values()) l.bars.aim(null)
    ghosts.goal = 0; swept = performance.now(); back = true
    wake()
  })
  return { el: canvas, show, ready: ready.now }
}

export function history({ close }) {
  const model = () => engine('history'), rows = () => model()?.$rows ?? []
  const over = signal(null), going = signal(null), info = signal([])
  const here = () => going() ?? model()?.currentIndex ?? 0
  const seen = () => { const o = over(); return o !== null && o < rows().length ? o : here() }
  const name = i => i ? rows()[i]?.text ?? '' : 'Start'
  const away = () => { const d = seen() - here(), n = Math.abs(d), steps = n + (n === 1 ? ' step ' : ' steps '); return d ? steps + (d < 0 ? 'back' : 'ahead') : 'Now' }

  // ---- how it was at each of them, the closest ones are asked for first
  let kept = new Map(), left = false, turn = 0
  // all of them have the same scale, so what got cut is shorter. only one that is a lot longer than now gets its own, the rest would be too small to see
  let scale = 1
  const span = i => Math.max(info.peek()[i]?.end ?? 0, scale)
  const measure = () => { const ends = info.peek().map(s => s.end), now = ends[untracked(here)] || Infinity; scale = Math.max(.001, ...ends.filter(e => e <= now * 4)) }
  const past = i => { if (!kept.has(i)) kept.set(i, engine('waves').$call('past', i, span(i), COLS).then(v => v ?? [], () => [])); return kept.get(i) }
  effect(() => {
    const n = rows().length, mine = ++turn
    if (!n) return
    engine('waves').$call('steps').then(async all => {
      if (left || mine !== turn) return
      kept = new Map()
      info(all ?? [])
      measure()
      const from = untracked(here), order = [...Array(n).keys()].sort((a, b) => Math.abs(a - from) - Math.abs(b - from))
      for (const i of order) { await past(i); if (left || mine !== turn) return }
    })
  })
  onCleanup(() => { left = true })

  const view = picture(() => `${name(seen())}, ${long(info()[seen()]?.end ?? 0)}`)
  let shown = null
  effect(() => {
    const i = seen(), at = here()
    if (!info().length) return
    Promise.all([past(i), past(at), view.ready]).then(([then, now]) => {
      if (left || untracked(seen) !== i || untracked(here) !== at) return
      view.show(then, now, { ahead: shown === null || i >= shown, ghost: i !== at && span(i) === span(at), until: (info.peek()[i]?.end ?? 0) / span(i) })
      shown = i
    })
  })

  // ---- the list
  function go(i) {
    if (i < 0 || i >= untracked(rows).length || i === untracked(here)) return
    from = untracked(here)
    going(i)
    model().$do('undoRedoToIndex', i)
    clearTimeout(gone)
    gone = setTimeout(() => going(null), 2500)
  }
  // the keys scroll the list below a pointer that lies still, that's not pointing
  let gone = 0, from = 0, keyed = -1e9
  effect(() => { if (going() !== null && model()?.currentIndex === going()) untracked(() => { clearTimeout(gone); going(null) }) })
  const all = h('div'), list = h('nav.index.steps', { 'aria-label': 'Steps', onpointerleave: () => over(null) }, all)
  // the one it is at lies on top, pointed at it would get darker
  const mark = glide(list, null, '.mark')
  glide(list, 'button')
  each(all, rows, (_, i) => i, (_, at) => {
    const i = at.peek()
    return h('button', {
      class: () => i > here() ? 'undone' : '', 'aria-current': () => i === here() ? 'step' : null,
      // they fade one after the other, away from where it was
      style: () => { here(); return { '--late': Math.min(10, Math.max(0, Math.abs(i - from) - 1)) * 24 + 'ms' } },
      onpointerenter: () => { if (performance.now() - keyed > 700) over(i) }, onpointermove: e => { if (e.movementX || e.movementY) over(i) }, onfocus: () => { if (document.documentElement.classList.contains('walks')) over(i) }, onclick: () => go(i)
    }, h('i.num', String(i + 1).padStart(2, '0')), h('span', () => name(i)), h('time.num', () => info()[i]?.time ? clock(info()[i].time) : ''))
  })
  const row = i => all.children[i]
  const keep = (i, smooth = true) => { const r = row(i); if (r) list.scrollTo({ top: whole(r.offsetTop - (list.clientHeight - r.offsetHeight) / 2), behavior: smooth && !still.peek() ? 'smooth' : 'instant' }) }
  let placed = false
  effect(() => { const i = here(); rows().length; if (placed) queueMicrotask(() => mark(row(i))) })
  const wide = new ResizeObserver(() => { if (placed) mark(row(untracked(here))) })
  wide.observe(all)
  onCleanup(() => wide.disconnect())

  const order = { order: seen }
  const el = h('section.sheet.then', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'History', tabindex: -1 },
    h('div.aside', h('h1', 'History'), h('p.summary', 'Point at a step to see your sound back then. Click it to go there.'), list,
      h('div.acts', h('button.btn.solid', { onclick: close, 'data-main': true }, h('span', 'Close')))),
    h('div.body',
      h('div.top', h('p', words(away, order)), h('h2', words(() => name(seen()), order))),
      view.el,
      h('div.facts', h('strong', { 'aria-label': () => long(info()[seen()]?.end ?? 0) }, roll(() => info().length ? long(info()[seen()]?.end ?? 0) : '', seen)),
        h('p', words(() => { const s = info()[seen()]; return !s ? '' : !s.tracks ? 'Nothing there yet' : s.tracks === 1 ? '1 track' : s.tracks + ' tracks' }, order)))))
  el.$cancel = close
  el.$focus = () => {
    const i = untracked(here), top = list.getBoundingClientRect()
    keep(i, false)
    placed = true
    mark(row(i))
    // the ones that can be seen come in one after the other
    ;[...all.children].filter(x => { const r = x.getBoundingClientRect(); return r.bottom > top.top && r.top < top.bottom }).forEach((x, k) =>
      animate(x, [{ opacity: FAINT, transform: `translateY(${whole(18)}px)` }, { opacity: getComputedStyle(x).opacity, transform: 'none' }], 460, { delay: 90 + Math.min(k, 14) * 26, fill: 'backwards' }))
    return row(i)
  }
  el.$key = e => {
    const n = untracked(rows).length, from = untracked(seen), at = untracked(here), key = e.key.toLowerCase()
    const to = { ArrowUp: from - 1, ArrowDown: from + 1, Home: 0, End: n - 1 }[e.key]
    if (to !== undefined) { const i = clamp(to, 0, n - 1); over(i); row(i)?.focus({ preventScroll: true }); keep(i) }
    else if (e.ctrlKey && (key === 'z' || key === 'y')) { over(null); const i = at + (key === 'y' || e.shiftKey ? 1 : -1); go(i); keep(clamp(i, 0, n - 1)) }
    else return false
    keyed = performance.now()
    e.preventDefault()
    return true
  }
  return el
}
