// talks to the engine and keeps the page in step w/ it

// ---- reactive bits, an effect runs again when something it read has changed

let current = null
let owner = null
const pending = new Set()
let scheduled = false

export class Dep {
  subs = new Set()
  track() { if (current) { this.subs.add(current); current.deps.add(this) } }
  fire() {
    for (const e of this.subs) pending.add(e)
    if (pending.size && !scheduled) { scheduled = true; queueMicrotask(runPending) }
  }
}

function runPending() {
  scheduled = false
  for (let round = 0; pending.size && round < 50; ++round) {
    const list = [...pending]
    pending.clear()
    for (const e of list) if (!e.stopped) run(e)
  }
}

function clear(e) {
  for (const d of e.deps) d.subs.delete(e)
  e.deps.clear()
}

function run(e) {
  clear(e)
  const before = current
  current = e
  try { e.fn() } catch (err) { console.error(err) } finally { current = before }
}

export function effect(fn) {
  const e = { fn, deps: new Set(), stopped: false }
  const stop = () => { e.stopped = true; clear(e); pending.delete(e) }
  owner?.push(stop)
  run(e)
  return stop
}

export function untracked(fn) {
  const before = current
  current = null
  try { return fn() } finally { current = before }
}

export function onCleanup(fn) { owner?.push(fn) }

// everything started inside stops w/ dispose()
export function scope(fn) {
  const before = owner
  const mine = owner = []
  try { return { value: untracked(fn), dispose: () => { while (mine.length) mine.pop()() } } } finally { owner = before }
}

export function signal(value) {
  const dep = new Dep()
  const s = v => {
    if (v === undefined) { dep.track(); return value }
    if (v !== value) { value = v; dep.fire() }
    return value
  }
  s.peek = () => value
  return s
}

// ---- engine objects

const objects = new Map()
const names = new Map()
const nameDeps = new Map()
const calls = new Map()
const pageEvents = new Map()
const batchListeners = new Set()
let nextCall = 1
let outbox = []

const webview = window.chrome?.webview

function post(msg) {
  outbox.push(msg)
  if (outbox.length === 1) queueMicrotask(() => { const all = outbox; outbox = []; webview?.postMessage(all) })
}

function decode(v) {
  if (v === null || typeof v !== 'object') return v
  if (Array.isArray(v)) return v.map(decode)
  if ('$o' in v) return objects.get(v.$o) ?? null
  if ('$k' in v) return v
  const out = {}
  for (const k in v) out[k] = decode(v[k])
  return out
}

function encode(v) {
  if (v && v.$id) return { $o: v.$id }
  if (Array.isArray(v)) return v.map(encode)
  return v === undefined ? null : v
}

class Remote {
  constructor(m) {
    this.$id = m.id
    this.$cls = m.cls.split('::').at(-1)
    this.$p = m.p
    this.$r = m.rows ?? null
    this.$deps = new Map()
    this.$subs = new Map()
    this.$alive = true
  }
  $dep(k) { let d = this.$deps.get(k); if (!d) this.$deps.set(k, d = new Dep()); return d }
  $get(k) { if (current) this.$dep(k).track(); return decode(this.$p[k]) }
  get $rows() { if (current) this.$dep('$rows').track(); return this.$r ? this.$r.map(decode) : [] }
  $call(method, ...args) {
    return new Promise(done => {
      const call = nextCall++
      calls.set(call, done)
      post({ t: 'call', id: this.$id, m: method, a: args.map(encode), call })
    })
  }
  // no answer needed
  $do(method, ...args) { post({ t: 'call', id: this.$id, m: method, a: args.map(encode) }) }
  // shows at once, the engine confirms or corrects it
  $put(k, v) { this.$p[k] = v; this.$deps.get(k)?.fire(); post({ t: 'put', id: this.$id, p: k, v: encode(v) }) }
  $on(name, fn) {
    if (!this.$subs.has(name)) this.$subs.set(name, new Set())
    this.$subs.get(name).add(fn)
    const off = () => this.$subs.get(name)?.delete(fn)
    onCleanup(off)
    return off
  }
  $emit(name, args) { for (const fn of this.$subs.get(name) ?? []) fn(...args) }
}

const handler = {
  get: (t, k) => typeof k === 'symbol' || k[0] === '$' ? Reflect.get(t, k) : t.$get(k),
  has: (t, k) => k in t.$p || k in t
}

// published objects by name, null until they are there
export function engine(name) {
  if (!nameDeps.has(name)) nameDeps.set(name, new Dep())
  nameDeps.get(name).track()
  const id = names.get(name)
  return id ? objects.get(id) ?? null : null
}

export function onPage(name, fn) {
  if (!pageEvents.has(name)) pageEvents.set(name, new Set())
  pageEvents.get(name).add(fn)
  onCleanup(() => pageEvents.get(name).delete(fn))
}

export function emitPage(name, data = null, files = null) {
  const msg = { t: 'event', name, data }
  if (files) webview?.postMessageWithAdditionalObjects([msg], files)
  else post(msg)
}

export function onBatch(fn) { batchListeners.add(fn); onCleanup(() => batchListeners.delete(fn)) }

const receive = {
  obj(m) { objects.set(m.id, new Proxy(new Remote(m), handler)) },
  name(m) { m.id ? names.set(m.name, m.id) : names.delete(m.name); nameDeps.get(m.name)?.fire() },
  set(m) {
    const o = objects.get(m.id)
    if (!o) return
    for (const k in m.p) { o.$p[k] = m.p[k]; o.$deps.get(k)?.fire() }
    o.$emit('$set', [m.p])
  },
  sig(m) { objects.get(m.id)?.$emit(m.name, m.a.map(decode)) },
  rows(m) { rows(m, () => m.rows) },
  ins(m) { rows(m, r => r.toSpliced(m.at, 0, ...m.rows)) },
  del(m) { rows(m, r => r.toSpliced(m.at, m.n)) },
  chg(m) { rows(m, r => r.toSpliced(m.at, m.rows.length, ...m.rows)) },
  gone(m) { const o = objects.get(m.id); if (o) { o.$alive = false; objects.delete(m.id) } },
  res(m) { calls.get(m.call)?.(decode(m.v)); calls.delete(m.call); if (m.e) console.warn('call failed', m.e) },
  event(m) { for (const fn of pageEvents.get(m.name) ?? []) fn(decode(m.data)) },
  ready() { connected(true) }
}

function rows(m, fn) {
  const o = objects.get(m.id)
  if (!o) return
  Reflect.set(o, '$r', fn(o.$r ?? []))
  o.$deps.get('$rows')?.fire()
}

export const connected = signal(false)

// the exe plays the first look before the page is there, see starter.cpp. picture() is what it needs for that at the next start,
// until is when it's done, for a start that can't go on in the middle of it
export const opening = { picture: null, until: 0, went: false }

webview?.addEventListener('message', e => {
  for (const m of e.data) receive[m.t]?.(m)
  for (const fn of batchListeners) fn()
})

export function connect() { post({ t: 'hello' }) }

// ---- dom

const SVG = 'http://www.w3.org/2000/svg'

// h('button.pill', { title, onclick, class: () => ... }, children), functions keep themselves up to date
export function h(tag, props, ...children) {
  const [name, ...classes] = tag.split('.')
  const el = document.createElement(name || 'div')
  if (classes.length) el.className = classes.join(' ')
  if (props && (props.nodeType || typeof props !== 'object' || Array.isArray(props))) { children.unshift(props); props = null }
  for (const k in props) {
    const v = props[k]
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v)
    else if (k === 'ref') v(el)
    else if (typeof v === 'function') effect(() => apply(el, k, v(), classes))
    else apply(el, k, v, classes)
  }
  add(el, children)
  return el
}

function apply(el, k, v, base) {
  if (k === 'class') el.className = [...base, v].filter(Boolean).join(' ')
  else if (k === 'style' && typeof v === 'object') for (const s in v) s.startsWith('--') ? el.style.setProperty(s, v[s]) : el.style[s] = v[s]
  else if (k in el && k !== 'list' && !k.startsWith('aria')) { if (el[k] !== v) el[k] = v ?? '' }
  else if (v === false || v === null || v === undefined) el.removeAttribute(k)
  else el.setAttribute(k, v === true ? '' : v)
}

function add(el, children) {
  for (const c of children) {
    if (Array.isArray(c)) add(el, c)
    else if (c === null || c === undefined || c === false) continue
    else if (typeof c === 'function') { const t = document.createTextNode(''); effect(() => { t.data = c() ?? '' }); el.append(t) }
    else el.append(c)
  }
}

export function svg(markup, size = 20) {
  const el = document.createElementNS(SVG, 'svg')
  el.setAttribute('viewBox', '0 0 20 20')
  el.setAttribute('width', size)
  el.setAttribute('height', size)
  el.setAttribute('aria-hidden', 'true')
  el.classList.add('icon')
  el.innerHTML = markup
  return el
}

// ---- motion

export const motion = { fast: 140, base: 220, slow: 380, ease: 'cubic-bezier(.2,.8,.2,1)', out: 'cubic-bezier(.4,0,.6,1)' }
export const still = signal(false)
export const ms = v => still.peek() ? 0 : v

export function animate(el, frames, duration = motion.base, options = {}) {
  return el.animate(frames, { duration: ms(duration), easing: motion.ease, fill: 'none', ...options, ...(still.peek() ? { delay: 0 } : {}) })
}

// springs, a new goal takes over the speed the old one had. k pulls, c brakes, one number or one per value
export function spring(start, draw, { k = 300, c = 26 } = {}) {
  const now = { ...start }, to = { ...start }, speed = {}, all = Object.keys(start)
  for (const n of all) speed[n] = 0
  let frame = 0, last = 0, then = null
  const of = (o, n) => typeof o === 'number' ? o : o[n] ?? o.all
  function step(time) {
    frame = 0
    const dt = Math.min(.034, Math.max(.001, (time - last) / 1000)), n = Math.ceil(dt / .004), d = dt / n
    last = time
    for (let i = 0; i < n; ++i) for (const a of all) { speed[a] += ((to[a] - now[a]) * of(k, a) - speed[a] * of(c, a)) * d; now[a] += speed[a] * d }
    const calm = all.every(a => Math.abs(to[a] - now[a]) < .08 && Math.abs(speed[a]) < 4)
    if (calm) for (const a of all) { now[a] = to[a]; speed[a] = 0 }
    draw(now, speed)
    if (!calm) return run()
    const f = then
    then = null
    f?.()
  }
  function run() { if (!frame) { last = last && performance.now() - last < 40 ? last : performance.now(); frame = requestAnimationFrame(step) } }
  const set = goal => { Object.assign(now, goal); Object.assign(to, goal); for (const n in goal) speed[n] = 0; draw(now, speed) }
  return {
    now, speed, set,
    to(goal, more = {}) {
      Object.assign(to, goal)
      if (more.k) k = more.k
      if (more.c) c = more.c
      then = more.then ?? null
      if (!still.peek()) return run()
      set(to)
      queueMicrotask(() => { const f = then; then = null; f?.() })
    },
    stop() { cancelAnimationFrame(frame); frame = 0; then = null }
  }
}

// keyed list, rows fade in and out and slide to their new places, shut is how they close up after a gone one
export function each(host, items, key, render, { x = 0, y = 8, shut, animated = true } = {}) {
  const live = new Map()
  let first = true
  effect(() => {
    const list = items() ?? []
    untracked(() => {
      const before = new Map()
      if (animated && !first) for (const [k, r] of live) before.set(k, r.el.offsetTop)
      const wanted = new Set()
      let at = null
      for (const [i, item] of list.entries()) {
        const k = key(item, i)
        wanted.add(k)
        let row = live.get(k)
        const fresh = !row
        if (fresh) {
          // the engine swaps objects under the same key, so the row looks its item up each time
          const index = signal(i), now = signal(item)
          const view = item && typeof item === 'object' ? new Proxy({}, { get: (_, p) => now()?.[p], has: (_, p) => p in now.peek() }) : item
          const s = scope(() => render(view, index))
          live.set(k, row = { el: s.value, dispose: s.dispose, index, now })
        }
        row.index(i)
        row.now(item)
        const next = at ? at.nextSibling : host.firstChild
        if (row.el !== next) host.insertBefore(row.el, next)
        at = row.el
        if (fresh && animated && !first) animate(row.el, [{ opacity: 0, transform: `translate(${x}px,${y}px)` }, { opacity: 1, transform: 'none' }])
      }
      let lost = false
      for (const [k, row] of live) {
        if (wanted.has(k)) continue
        lost = true
        live.delete(k)
        row.dispose()
        if (!animated || !row.el.isConnected) { row.el.remove(); continue }
        const { offsetTop, offsetLeft, offsetWidth, offsetHeight } = row.el
        Object.assign(row.el.style, { position: 'absolute', top: offsetTop + 'px', left: offsetLeft + 'px', width: offsetWidth + 'px', height: offsetHeight + 'px', pointerEvents: 'none' })
        animate(row.el, [{ opacity: 1 }, { opacity: 0, transform: `translate(${-x}px,${-y / 2}px)` }], motion.fast).finished.then(() => row.el.remove(), () => {})
      }
      for (const [k, top] of before) {
        const row = live.get(k)
        const d = row ? top - row.el.offsetTop : 0
        if (d) animate(row.el, [{ transform: `translateY(${d}px)` }, { transform: 'none' }], lost && shut ? shut.time : motion.base, lost && shut ? shut.as : {})
      }
      first = false
    })
  })
  onCleanup(() => { for (const r of live.values()) r.dispose() })
}
