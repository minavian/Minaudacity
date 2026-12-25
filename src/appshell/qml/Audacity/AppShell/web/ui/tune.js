import { h, effect, scope, engine, signal, untracked, animate, motion, still } from './core.js'
import { button, icon, menu, popup, popupOpen, closePopups, clamp, textField, words, tapped, movesWindow, levelOf, SPRING } from './kit.js'
import { dispatch } from './actions.js'
import { live } from './stage.js'
import { playGlyph } from './deck.js'
import { row, switchRow, number, pick } from './form.js'
import { face } from './knob.js'
import { wire, LOOKS } from './wire.js'
import { BANDS, MOST, signed, trio, level, pullTo, eqLook, eqShade, every } from './bands.js'

// amplify, eq, noise reduction and pitch: one line w/ one ball on it, in place of what is at the bottom of the window.
// what was tapped curls up, falls down there and lands on the line, the swing of that brings in the rest.
// done throws the ball up into the sound, pulling it all down calls it off, everything exact is behind the dots.
// for the eq the ball turns into three words, see bands.js

const api = () => engine('api')
const FALL = 4000                     // px/s², how heavy the ball is
const LONGEST = .54                   // s in the air, from further up it falls harder
const BALL = 30

const lerp = (a, b, v) => a + (b - a) * v

const KINDS = {
  amplify: {
    name: 'Amplify', sides: ['Quieter', 'Louder'], key: 'ampValue', zero: .5, min: -50, max: 50, step: .5, digits: 1,
    to: v => .5 + Math.sign(v) * .5 * (Math.abs(v) / 50) ** (1 / 1.7),
    of(p) { const d = (p - .5) * 2, v = Math.sign(d) * Math.abs(d) ** 1.7 * 50; return Math.abs(v) < .3 ? 0 : Math.round(v * 10) / 10 },
    says: v => signed(v, 1) + ' dB', same: v => Math.abs(v) < .005
  },
  eq: { name: 'EQ', sides: [], zero: .5, step: 1 },
  noise: {
    name: 'Noise reduction', sides: ['A little', 'A lot'], key: 'reduction', zero: 0, min: 0, max: 48, step: 1, digits: 0,
    to: v => v / 48, of: p => Math.round(p * 48), says: v => (v ? '−' : '') + v + ' dB', same: v => !v
  },
  pitch: {
    name: 'Pitch', sides: ['Lower', 'Higher'], key: 'semitonesValue', zero: .5, min: -12, max: 12, step: 1, digits: 2,
    to: v => .5 + v / 24, of: p => Math.round((p - .5) * 24), same: v => Math.abs(v) < .005,
    says: v => signed(v, Math.abs(v - Math.round(v)) > .004 ? 2 : 0) + (Math.abs(Math.abs(v) - 1) < .004 ? ' half step' : ' half steps')
  }
}
const kindOf = id => Object.entries({ amplify: '_Amplify_', eq: '_Graphic EQ_', noise: '_Noise reduction_', pitch: '_Change pitch_' }).find(([, n]) => String(id).startsWith('action://effects/open') && id.includes('Effect_Audacity_') && id.includes(n))?.[0]

export const tuning = signal(false)   // one is open or on its way
const layer = h('div.tunes')
let a = null                          // the open one
let refused = null                    // called off before the engine was there w/ it

export const tune = { el: layer, launch, key, cancel, get busy() { return !!a?.o && !a.ending } }

// ---- the engine opens them, what was tapped is in the air by then
effect(() => {
  const open = (engine('sheets')?.open ?? []).filter(Boolean), o = open.find(x => x.uri === 'tune') ?? null
  const other = open.some(x => x.uri !== 'tune' && x.uri !== 'muse://interactive/progress')
  untracked(() => {
    if (o) {
      if (a?.o === o || a?.o?.$id === o.$id) return
      if (refused === o.params.kind) { refused = null; o.model.$do('finish', false); return }
      if (a?.o || a && a.kind !== o.params.kind) a.gone()
      if (!a) start(o.params.kind, fresh())
      a.bind(o)
    } else if (a?.o) a.over()
    else if (a && other) a.leave(false)
    if (!o && !a) tuning(false)
  })
})

const fresh = () => performance.now() - tapped.time < 1500 ? tapped : null
// true when the thing w/ this id has a control of its own
export function launch(id) {
  const kind = kindOf(id)
  if (!kind || a && !a.ending) return false
  a?.gone()
  refused = null
  start(kind, fresh())
  return true
}
function start(kind, from) {
  closePopups()
  // the menu it came from still has the keys
  document.activeElement?.blur()
  tuning(true)
  a = control(kind, from)
}
function cancel() {
  a?.finish(false)
  return new Promise(ok => { const look = () => tuning.peek() ? setTimeout(look, 20) : ok(); look() })
}

function key(e, reached) {
  if (!a || e.target.matches?.('input')) return
  if (reached && e.target.matches?.('.btn, .ball, .tag') && [' ', 'Enter'].includes(e.key)) return
  if (e.key === 'Tab') return
  e.preventDefault()
  if (e.key === 'Escape') a.finish(false)
  else if (e.key === 'Enter') { if (!e.repeat) a.enter() }
  else if (e.key === ' ') { if (!e.repeat) a.listen() }
  else a.nudge(e.key)
}

function control(kind, from) {
  const k = KINDS[kind], eq = kind === 'eq'
  const me = { kind, o: null, ending: false }
  const fx = signal(null), note = signal(''), learnt = signal(kind !== 'noise'), heard = signal(false), only = signal(true), drawn = signal(0), about = signal(null), hinted = signal(false)
  const p = () => fx()?.presets, m = () => fx()?.fx
  const wanted = signal(eq ? .5 : null)       // the value, for the eq where the line is held
  const known = { notes: [], best: false }    // asked for once, so the panel has its size right away
  let limit = Infinity                        // dB, as loud as it gets before it distorts
  const gains = new Float64Array(BANDS), goals = new Float64Array(BANDS)
  let sentAt = 0

  // ---- what it is made of
  const canvas = h('canvas', { 'aria-hidden': 'true' })
  const sign = face()
  const bob = h('div.bob', { role: 'slider', tabindex: 0, 'aria-label': k.name, 'aria-valuemin': eq ? -MOST : k.min, 'aria-valuemax': eq ? MOST : k.max }, h('i'))
  const tag = h('button.tag.num', { tabindex: -1, 'aria-label': 'Type a value', onclick: type })
  const tagged = h('div.tagged', tag)
  const words3 = eq ? trio({ gains, goals, wake: () => wake(), onfocus: i => { chosen = i } }) : null
  let chosen = 1                              // the word the keys are for
  const line = h('div.wire', canvas, eq ? words3.all.map(p => p.el) : [h('div.sides', { 'aria-hidden': 'true' }, k.sides.map(s => h('span', s))), tagged], bob)
  let was = false
  const changed = () => me.ending ? was : was = !!m() && (eq ? (m().bandsModel?.$rows ?? []).some(r => Math.abs(r.dbGain) > .04) : kind === 'noise' ? true : !k.same(m()[k.key]))
  const S = {}
  const s = scope(() => {
    S.name = h('h2', { 'aria-label': k.name }, [...k.name].map(c => h('span', c === ' ' ? ' ' : c)))
    S.note = h('small', { role: 'status' }, () => note())
    S.listen = h('button.btn.icon-only.listen', { 'aria-label': () => heard() ? 'Stop' : 'Listen', 'aria-pressed': () => String(heard()), class: () => heard() ? 'going' : '', disabled: () => !m() || !learnt(), onclick: () => me.listen() }, playGlyph(() => heard()))
    S.done = h('button.btn.solid', { disabled: () => !!fx() && changed() && !(learnt() && m()?.isApplyAllowed !== false), onclick: () => me.enter() })
    S.done.append(words(() => changed() ? 'Done' : 'Cancel', { around: () => S.done }))
    S.dots = h('button.ball', { 'aria-label': 'More', 'aria-haspopup': 'dialog' }, sign.el)
    S.told = h('div.told', { 'aria-hidden': 'true' })
    S.acts = h('div.acts', S.listen, S.done, h('div.seat', S.dots, S.told))
    S.strip = h('div.strip', h('div.name', S.name, S.note), line, S.acts)
    S.pane = h('div.pane')
    S.mark = h('div.mark', h('b', 'Noise'))
    return h('section.tune' + (eq ? '.eq' : ''), { role: 'group', 'aria-label': k.name }, S.pane, S.strip)
  })
  const el = s.value
  layer.append(el)
  el.classList.add('waits')

  // ---- the line and the ball
  const string = wire(canvas, eq ? eqLook(gains) : LOOKS[kind]), shade = eq ? eqShade(gains) : null
  const measure = () => {
    const w = line.clientWidth, t = line.clientHeight
    // in a narrow window the name is under the line
    const under = eq && innerWidth <= 860 ? 13 : 0
    const news = w > 0 && string.size(w, t, eq ? t * .5 - under : t * .56, eq ? t * .5 - 20 - under : t * .2)
    if (news) words3?.size(w)
    return news
  }
  measure()
  // x along the line, y up and down from it, dip is how far it is pushed out of its place
  const ball = { x: k.zero * string.w, y: 0, vx: 0, dip: 0, vdip: 0, size: 1 }
  let phase = 'air', air = null, held = null, home = null, reach = 0
  const goal = () => {
    if (held) return held.x
    const v = wanted.peek()
    return clamp(eq ? v : v === null ? k.zero : k.to(v), 0, 1) * string.w
  }
  const wall = () => limit < k.max && !m()?.$p.canClip ? k.to(limit) * string.w : string.w

  const colors = { ink: '', faint: '', tint: '', until: 0 }
  function read() {
    const c = getComputedStyle(el), ink = c.getPropertyValue('--ink')
    Object.assign(colors, { tint: c.getPropertyValue('--signal'), ink: `color-mix(in srgb, ${ink} 34%, transparent)`, faint: `color-mix(in srgb, ${ink} 13%, transparent)` })
  }
  read()

  // ---- how it falls, a bit up first and then down, it curls up on the way
  const drop = h('div.drop')
  function fly() {
    const w = line.getBoundingClientRect(), x1 = w.left + ball.x, y1 = w.top + string.mid
    const box = from?.at ?? { left: x1 - BALL / 2, top: innerHeight + 6, width: BALL, height: BALL }
    const word = from?.word, cx = word ? word.left + word.width / 2 : box.left + box.width / 2, cy = box.top + box.height / 2
    const top = Math.min(cy, y1) - (from ? 26 : 70), long = (g => Math.sqrt(2 * (cy - top) / g) + Math.sqrt(2 * (y1 - top) / g))(FALL)
    const g = FALL * Math.max(1, long / LONGEST) ** 2, v = Math.sqrt(2 * g * (cy - top))
    air = { x0: cx, y0: cy, x1, y1, g, v, time: Math.min(long, LONGEST), t: 0, box, cx, round: from ? 14 : BALL / 2, w }
    if (from) {
      Object.assign(drop.style, { width: box.width + 'px', height: box.height + 'px' })
      const copy = h('span', from.text)
      Object.assign(copy.style, { left: word.left - box.left + 'px', width: word.width + 'px' })
      drop.append(copy)
      el.append(drop)
      const own = getComputedStyle(el)
      animate(drop, [{ background: `color-mix(in srgb, ${own.getPropertyValue('--ink')} 7%, ${own.getPropertyValue('--raise')})` }, { background: own.getPropertyValue('--deep') }], 170, { easing: 'ease-out', fill: 'both' })
      animate(copy, [{ opacity: 1 }, { opacity: 0 }], 130, { easing: 'ease-in', fill: 'both' })
      from.el.style.visibility = 'hidden'
    }
    el.classList.add('flies')
  }
  const along = u => u ** 1.3
  function inAir(dt) {
    const f = air
    f.t = Math.min(f.time, f.t + dt)
    const u = f.t / f.time, x = lerp(f.x0, f.x1, along(u)), y = f.y0 - f.v * f.t + f.g * f.t * f.t / 2
    f.vx = (f.x1 - f.x0) * 1.3 * u ** .3 / f.time
    f.vy = f.g * f.t - f.v
    // the row draws in around its word until only the ball is left
    const q = 30 * f.t, c = from ? 1 - (1 + q) * Math.exp(-q) : 1
    f.curled = c > .992
    if (from && !f.curled) {
      const W = f.box.width, H = f.box.height, mid = f.cx - f.box.left, l = lerp(0, mid - BALL / 2, c), r = lerp(0, W - mid - BALL / 2, c), t = lerp(0, (H - BALL) / 2, c)
      drop.style.transform = `translate(${x - mid}px,${y - H / 2}px)`
      drop.style.clipPath = `inset(${t}px ${r}px ${t}px ${l}px round ${lerp(f.round, BALL / 2, c)}px)`
    } else if (drop.isConnected) drop.remove()
    ball.x = x - f.w.left
    ball.y = y - f.w.top - string.mid
    // what is down there makes room for it
    if (f.time - f.t < .21) room()
    if (f.t >= f.time) land(f.vx, f.vy)
  }

  function land(vx = 0, vy = 0) {
    phase = 'on'
    drop.remove()
    el.classList.remove('flies')
    room()
    ball.x = k.zero * string.w
    Object.assign(ball, { y: 0, vx: vx * .28, dip: 0, vdip: vy * .4 })
    string.from = ball.x
    reach = 1
    el.classList.remove('waits')
    if (eq) { el.classList.add('split'); words3.split() }
    const w = Math.max(string.w, 1), after = d => still.peek() ? 0 : d / 2300 * 1000
    // everything comes in when the swing gets there
    const letters = [...S.name.children]
    letters.forEach((l, i) => animate(l, [{ opacity: 0, transform: 'translateY(.7em)' }, { opacity: 1, offset: .4 }, { opacity: 1, transform: 'none' }], 560, { easing: SPRING, delay: after(ball.x) + (letters.length - i) * 13, fill: 'backwards' }))
    animate(S.note, [{ opacity: 0 }, { opacity: 1 }], 300, { delay: after(ball.x) + 120, fill: 'backwards' })
    ;[S.listen, S.done, S.dots].forEach((b, i) => animate(b, [{ opacity: 0, transform: 'translateY(44px)' }, { opacity: 1, offset: .35 }, { opacity: 1, transform: 'none' }], 620, { easing: SPRING, delay: after(w - ball.x) + i * 45, fill: 'backwards' }))
    ;[...line.querySelectorAll('.sides span')].forEach((b, i, all) => animate(b, [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], 420, { delay: after(Math.abs(i / (all.length - 1) * w - ball.x)) + 40, fill: 'backwards' }))
    if (!eq) animate(tagged.firstChild, [{ opacity: 0 }, { opacity: 1 }], 260, { delay: 90, fill: 'backwards' })
  }

  // ---- every frame, sleeps when nothing moves
  let frame = 0, last = 0
  const wake = () => { if (!frame && el.isConnected) { last = performance.now(); frame = requestAnimationFrame(step) } }
  const pull = { y: 0, v: 0, to: 0 }
  function step(now) {
    frame = 0
    const dt = clamp((now - last) / 1000, .001, .034), calm = still.peek()
    last = now
    if (now < colors.until) read()
    let moves = now < colors.until
    if (phase === 'air') { calm ? land() : inAir(dt); moves = true }
    if (phase === 'on' || phase === 'down' || phase === 'join') {
      const n = Math.ceil(dt / .004), d = dt / n, to = goal(), [f, c] = held && !eq ? [1500, 74] : held || eq ? [900, 58] : [250, 26]
      for (let i = 0; i < n; ++i) {
        ball.vx += ((to - ball.x) * f - ball.vx * c) * d; ball.x += ball.vx * d
        ball.vdip += (-ball.dip * 560 - ball.vdip * 21) * d; ball.dip += ball.vdip * d
        if (phase !== 'down') { pull.v += ((pull.to - pull.y) * (home ? 1000 : 420) - pull.v * (home ? 58 : 25)) * d; pull.y += pull.v * d }
        else { pull.v += FALL * d; pull.y += pull.v * d }
      }
      if (calm) { ball.x = to; ball.vx = ball.dip = ball.vdip = 0; if (phase !== 'down') { pull.y = pull.to; pull.v = 0 } }
      const wide = Math.max(ball.x, string.w - ball.x, string.from, string.w - string.from) + 140
      if (reach < wide) { reach = calm ? wide : Math.min(wide, reach + 2300 * dt); moves = true }
      string.reach = reach
      if (eq) moves = bend(dt, calm) || moves
      calm ? string.still() : string.swing(dt, clamp(ball.x, 0, string.w), ball.dip)
      ball.y = ball.dip
      if (eq) moves = words3.step(dt, calm, string, held) || moves
      const rests = Math.abs(to - ball.x) < .05 && Math.abs(ball.vx) < 2 && Math.abs(ball.dip) < .05 && Math.abs(ball.vdip) < 3
      if (rests) { ball.x = to; ball.vx = ball.dip = ball.vdip = 0 }
      if (!rests || Math.abs(pull.to - pull.y) > .05 || Math.abs(pull.v) > 2 || !string.calm) moves = true
      if (phase === 'down') { moves = true; if (pull.y > el.clientHeight * .1) free(); if (pull.y > S.strip.offsetHeight + 90) return me.gone() }
    }
    if (phase === 'up') { if (rises(dt)) return me.gone(); moves = true }
    paint()
    if (moves) frame = requestAnimationFrame(step)
  }
  function bend(dt, calm) {
    let on = false
    const near = held || calm ? 1 : 1 - Math.exp(-dt / .07)
    for (let i = 0; i < BANDS; ++i) { const d = goals[i] - gains[i]; if (Math.abs(d) > .01) { gains[i] += d * near; on = true } else gains[i] = goals[i] }
    return on
  }
  let said = ''
  function paint() {
    const speed = phase === 'air' ? Math.hypot(air.vx, air.vy) : phase === 'up' ? Math.hypot(ball.vx, ball.vy) : Math.abs(ball.vx), turn = phase === 'air' ? Math.atan2(air.vy, air.vx) : phase === 'up' ? Math.atan2(ball.vy, ball.vx) : 0
    const long = still.peek() ? 0 : Math.min(.2, speed / 7000), z = ball.size
    bob.style.transform = `translate(${ball.x.toFixed(2)}px,${(string.mid + ball.y).toFixed(2)}px)` + (long > .002 ? ` rotate(${turn.toFixed(3)}rad) scale(${((1 + long) * z).toFixed(4)},${((1 - long * .7) * z).toFixed(4)}) rotate(${(-turn).toFixed(3)}rad)` : z === 1 ? '' : ` scale(${z.toFixed(3)})`)
    bob.style.visibility = phase === 'air' && from && !air.curled ? 'hidden' : ''
    S.strip.style.transform = Math.abs(pull.y) > .02 ? `translateY(${pull.y.toFixed(2)}px)` : ''
    if (phase === 'air') return
    const zero = k.zero * string.w
    string.draw(colors, [Math.min(zero, ball.x), Math.max(zero, ball.x)], wall(), shade)
    if (eq) return words3.paint(string.mid)
    // the number rides above the ball, it counts while the ball rolls
    const v = wanted.peek(), rolls = !held && v !== null && Math.abs(goal() - ball.x) > 1.5
    const text = v === null ? '' : k.says(rolls ? k.of(clamp(ball.x / string.w, 0, 1)) : v)
    if (text !== said) { tag.textContent = said = text; bob.setAttribute('aria-valuetext', text); bob.setAttribute('aria-valuenow', v ?? 0) }
    const half = tag.offsetWidth / 2 || 30
    tagged.style.transform = `translate(${clamp(ball.x, half - 12, string.w - half + 12).toFixed(2)}px,${(string.mid - string.high - 24).toFixed(2)}px)`
  }

  // ---- values, to the engine and back
  const queue = new Map()
  let rendering = null, later = 0
  // while it works out what to play it must not be changed
  function change(name, fn) {
    rendering ? queue.set(name, fn) : fn()
    clearTimeout(later)
    if (heard.peek()) later = setTimeout(again, 160)
  }
  const put = (n, v) => change(n, () => untracked(m)?.$put(n, v))
  function set(v, live = true) {
    const most = m()?.$p.canClip ? k.max : Math.min(k.max, limit)
    v = clamp(v, k.min, most)
    wanted(v)
    if (live) put(k.key, v)
    wake()
  }
  function send() {
    sentAt = performance.now()
    change('bands', () => {
      const all = untracked(() => m()?.bandsModel)
      all?.$rows.forEach((r, i) => { if (Math.abs(r.dbGain - goals[i]) > .004) api().$do('setRow', all, i, 'dbGain', +goals[i].toFixed(3)) })
    })
  }
  // one band is moved, what is next to it comes along or not
  function bendAt(i, db, base) {
    const d = clamp(db, -MOST, MOST) - base[i]
    for (let j = 0; j < BANDS; ++j) goals[j] = clamp(base[j] + d * (only.peek() ? j === i : Math.exp(-((j - i) ** 2) / 6.5)), -MOST, MOST)
    drawn(drawn.peek() + 1)
    wake()
  }
  // a word is
  function pullWord(i, db, base = goals.slice(), done = true) {
    chosen = i
    wanted(clamp(words3.all[i].x / string.w, 0, 1))
    pullTo(i, db, base, goals)
    drawn(drawn.peek() + 1)
    wake()
    if (!done) return
    send()
    note(heard.peek() ? '' : 'Press play to hear it')
  }

  me.nudge = name => {
    const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 5, PageDown: -5 }[name]
    if (phase !== 'on' || !untracked(m)) return
    if (eq) {
      if (name === 'ArrowLeft' || name === 'ArrowRight') return words3.all[clamp(chosen + d, 0, 2)].el.focus()
      if (d) pullWord(chosen, clamp(Math.round(level(chosen, goals)) + d, -MOST, MOST))
      else if (name === 'Delete' || name === 'Backspace') pullWord(chosen, 0)
      return
    }
    if (d) set(Math.round((wanted.peek() + d * k.step) / k.step) * k.step)
    else if (name === 'Home') set(k.min)
    else if (name === 'End') set(k.max)
  }

  // the number itself can be typed
  function type() {
    if (tagged.querySelector('input') || phase !== 'on') return
    const close = () => { field.remove(); tag.style.display = ''; wake() }
    const field = textField(String(+(+wanted.peek()).toFixed(2)), {
      cls: '.edit.num', label: 'Value',
      onset(v) { close(); const n = parseFloat(v.replace(',', '.').replace('−', '-')); if (Number.isFinite(n)) set(n) }, oncancel: close
    })
    tag.style.display = 'none'
    tagged.append(field)
  }

  // ---- the hand on the line
  const spot = e => { const r = line.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top - string.mid] }
  line.addEventListener('pointerdown', e => {
    if (e.button || phase !== 'on' || !untracked(m) || e.target.closest('.tag, input')) return
    e.stopPropagation()
    closePopups()
    line.setPointerCapture(e.pointerId)
    const [x, y] = spot(e), on = e.target.closest('.bob')
    if (eq) {
      // anywhere near it is enough, it goes as far as the hand goes
      const i = words3.near(x)
      held = { k: i, x: words3.all[i].x, y, from: level(i, goals), base: goals.slice(), number: !!e.target.closest('.amount'), over: 0, v: 0, last: y, at: e.timeStamp }
      chosen = i
      wanted(clamp(held.x / string.w, 0, 1))
      words3.held(i)
    } else held = { x, dx: on ? x - ball.x : 0 }
    ball.vdip += eq ? 0 : 230
    el.classList.add('held')
    move(e)
  })
  line.addEventListener('pointermove', e => {
    if (held) return move(e)
    if (eq && phase === 'on' && e.pointerType === 'mouse') words3.hover(words3.near(spot(e)[0]))
  })
  line.addEventListener('pointerleave', () => { if (!held) words3?.hover(-1) })
  function move(e) {
    const [x, y] = spot(e)
    if (eq) {
      held.v += ((y - held.last) / Math.max(1, e.timeStamp - held.at) * 1000 - held.v) * .4
      held.last = y; held.at = e.timeStamp
      if (!held.moved && Math.abs(y - held.y) < 3) return
      if (!held.moved) { held.moved = true; held.y += Math.sign(y - held.y) * 3; note('') }
      const far = Math.max(words3.FAR, Math.abs(held.from)), db = held.from - (y - held.y) / string.high * words3.FAR, out = (Math.abs(db) - far) / words3.FAR * string.high
      // at the end it gives a little
      held.over = out > 0 ? -Math.sign(db) * 9 * (1 - Math.exp(-out / 40)) : 0
      pullWord(held.k, Math.abs(db) < .6 ? 0 : clamp(db, -far, far), held.base, false)
    } else {
      const at = x - held.dx, end = wall(), v = k.of(clamp(at / string.w, 0, 1))
      // against the wall it gives a little and says why
      held.x = at > end ? end + 16 * (1 - Math.exp(-(at - end) / 60)) : Math.max(at, 0)
      if (k.zero && Math.abs(at / string.w - k.zero) < .012) held.x = k.zero * string.w
      if (end < string.w) note(at > end + 5 ? 'As loud as it gets without distortion' : '')
      set(at >= end && end < string.w ? limit : v)
    }
    wake()
  }
  const release = () => {
    if (!held) return
    const { moved, number, base, v } = held, i = held.k
    held = null
    if (eq) {
      words3.held(-1)
      if (moved) { pullWord(i, Math.round(level(i, goals)), base); ball.vdip = clamp(v * .22, -260, 260) }
      else if (number) words3.type(i, v => pullWord(i, v))
      else ball.vdip -= 190
    } else { ball.vdip -= 150; note(kind === 'noise' ? untracked(note) : '') }
    el.classList.remove('held')
    wake()
  }
  line.addEventListener('pointerup', release)
  line.addEventListener('pointercancel', release)
  line.addEventListener('dblclick', e => {
    if (e.target.closest('.tag, input') || !untracked(m)) return
    eq ? pullWord(words3.near(spot(e)[0]), 0) : set(kind === 'noise' ? 6 : 0)
  })
  line.addEventListener('wheel', e => {
    e.preventDefault()
    if (!untracked(m) || held) return
    const d = -Math.sign(e.deltaY)
    if (!eq) return set(Math.round((wanted.peek() + d * k.step) / k.step) * k.step)
    const i = words3.near(spot(e)[0])
    pullWord(i, clamp(Math.round(level(i, goals)) + d, -MOST, MOST))
  }, { passive: false })

  // ---- the hand on everything else, pulled down it is called off
  const AWAY = 54
  let armed = false
  function arm(on) {
    if (on === armed) return
    armed = on
    sign.show(on ? 'off' : 'dots')
    S.dots.classList.toggle('off', on)
    tell(on ? 'Cancel' : null)
  }
  function tell(text) {
    for (const w of S.told.children) if (!w.dataset.gone) { w.dataset.gone = 1; animate(w, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(5px)' }], 110, { fill: 'forwards' }).finished.then(() => w.remove(), () => w.remove()) }
    if (!text) return
    const w = h('span', text)
    S.told.append(w)
    animate(w, [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], 260)
  }
  S.strip.addEventListener('pointerdown', e => {
    if (e.button || phase !== 'on' || e.target.closest('input, .btn, .tag')) return
    const dots = !!e.target.closest('.ball')
    if (dots) e.preventDefault()
    S.strip.setPointerCapture(e.pointerId)
    hush()
    home = { y: e.clientY, last: e.clientY, at: e.timeStamp, speed: 0, dots, moved: false }
  })
  S.strip.addEventListener('pointermove', e => {
    if (!home) return
    const dy = e.clientY - home.y, dt = Math.max(1, e.timeStamp - home.at)
    home.speed += ((e.clientY - home.last) / dt - home.speed) * Math.min(1, dt / 20)
    home.last = e.clientY; home.at = e.timeStamp
    if (!home.moved && Math.abs(dy) < 5) return
    if (!home.moved) closePopups()
    home.moved = true
    pull.to = dy > 0 ? 120 * (1 - Math.exp(-dy / 120)) : -9 * Math.tanh(-dy / 70)
    arm(dy > (armed ? AWAY - 12 : AWAY) || dy > 22 && home.speed > 1.2)
    wake()
  })
  const drops = e => {
    if (!home) return
    const { moved, dots, speed } = home
    home = null
    pull.to = 0
    wake()
    if (armed && e.type === 'pointerup') return me.finish(false, Math.max(500, speed * 1000))
    arm(false)
    if (!moved && dots) more()
  }
  S.strip.addEventListener('pointerup', drops)
  S.strip.addEventListener('pointercancel', drops)
  S.dots.addEventListener('click', e => { if (!e.detail) more() })
  // a moment on the dots and it shows what else they do
  let hint = 0
  const hush = () => { clearTimeout(hint); if (hinted.peek()) { hinted(false); tell(null) } }
  S.dots.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse' && phase === 'on') hint = setTimeout(() => { if (popupOpen() || home || phase !== 'on') return; hinted(true); tell('Pull down to cancel'); pull.v += 260; wake(); hint = setTimeout(hush, 2400) }, 900) })
  S.dots.addEventListener('pointerleave', hush)

  // ---- the tracks behind it, they can be moved and zoomed, for the noise a part can be marked
  const track = () => live.spot?.area
  S.pane.addEventListener('wheel', e => { e.preventDefault(); track()?.dispatchEvent(new WheelEvent('wheel', e)); }, { passive: false })
  movesWindow(S.pane, e => e.clientY < 46)
  let marks = null
  const place = () => {
    const r = about.peek(), box = track()?.getBoundingClientRect()
    if (!r || !box) return
    const x = live.spot.X(r.from), w = Math.max(6, live.spot.X(r.to) - x)
    S.mark.style.width = w + 'px'
    S.mark.style.transform = `translateX(${x}px)`
    Object.assign(S.window.style, { left: box.left + 'px', top: box.top + 'px', width: box.width + 'px', height: box.height + 'px' })
  }
  if (kind === 'noise') {
    S.window = h('div.window', S.mark)
    S.pane.append(S.window)
    S.pane.classList.add('marks')
    live.fns.add(place)
    const time = e => clamp(live.spot.T(e.clientX - track().getBoundingClientRect().left), 0, untracked(() => api()?.totalTime) || 1e9)
    S.pane.addEventListener('pointerdown', e => {
      if (e.button || e.clientY < 46 || phase !== 'on' || !untracked(m) || !track()) return
      S.pane.setPointerCapture(e.pointerId)
      closePopups()
      marks = { t: time(e), x: e.clientX, before: about.peek() }
    })
    S.pane.addEventListener('pointermove', e => {
      if (!marks || !marks.moved && Math.abs(e.clientX - marks.x) < 4) return
      marks.moved = true
      const t = time(e)
      show({ from: Math.min(t, marks.t), to: Math.max(t, marks.t) })
    })
    const up = e => {
      if (!marks) return
      const { moved, t, before } = marks
      marks = null
      if (e.type === 'pointercancel') return before && show(before)
      const r = about.peek(), end = untracked(() => api()?.totalTime) || 1e9
      // only tapped, half a second around it
      const mid = moved ? (r.from + r.to) / 2 : t, half = moved ? Math.max(.12, (r.to - r.from) / 2) : .25, a0 = clamp(mid - half, 0, Math.max(0, end - half * 2))
      learn({ from: a0, to: Math.min(end, a0 + half * 2) })
    }
    S.pane.addEventListener('pointerup', up)
    S.pane.addEventListener('pointercancel', up)
  } else S.pane.addEventListener('pointerdown', e => { if (!e.button && phase === 'on') { ball.vdip += 260; wake() } })
  function show(r) {
    const first = !about.peek()
    about(r)
    place()
    if (first) animate(S.mark, [{ opacity: 0, clipPath: 'inset(100% -80px 0 -80px)' }, { opacity: 1, clipPath: 'inset(-10px -80px 0 -80px)' }], 620, { easing: SPRING, composite: 'replace' })
  }
  async function learn(r) {
    show(r)
    await rendering
    const wrong = await untracked(m)?.$call('learnFrom', r.from, r.to)
    if (me.ending) return
    learnt(!wrong)
    note(wrong ? 'That part is too short or empty, drag over another one' : 'Learned from the marked part')
    if (heard.peek()) again()
  }
  async function findNoise() {
    const r = await untracked(m)?.$call('findNoise')
    if (me.ending) return
    if (r?.from === undefined) return note('Drag over a part where you only hear the noise')
    await learn({ from: r.from, to: r.to })
    if (!r.clear && !me.ending && learnt.peek()) note('No quiet part found, drag over one with only the noise')
  }

  // ---- listening, it follows what is changed
  let swaps = false
  async function play() {
    const f = untracked(m)
    if (!f || rendering) return
    heard(true)
    if (f.$p.isPreviewing) {
      dispatch('action://playback/stop')
      for (let i = 0; i < 25 && f.$p.isPreviewing; ++i) await new Promise(ok => setTimeout(ok, 20))
    }
    swaps = true
    rendering = f.$call('startPreview')
    await rendering
    rendering = null
    for (const fn of queue.values()) fn()
    const late = queue.size > 0
    queue.clear()
    await new Promise(ok => setTimeout(ok, 90))
    swaps = false
    if (!f.$p.isPreviewing || me.ending) heard(false)
    else if (late) again()
  }
  async function again() {
    if (rendering || held || me.ending || !heard.peek()) return
    swaps = true
    await untracked(m).$call('stopPreview')
    if (!me.ending && heard.peek()) play()
  }
  me.listen = () => {
    if (!untracked(m) || !learnt.peek() || rendering) return
    if (eq) note('')
    if (heard.peek()) { heard(false); untracked(m).$do('stopPreview') } else play()
  }

  // ---- everything else, one step further
  let opened = false
  function more() {
    if (opened || !untracked(m)) return closePopups()
    const f = untracked(m)
    const q = scope(() => h('div.pop.finer', { role: 'dialog', 'aria-label': 'More' }, FINER[kind](f, { put, change, only, known, goals, drawn, bendAt, send }), kind === 'noise' ? null : presetRows(untracked(p), change),
      h('button.btn.quiet.off', { onclick: () => { closePopups(); me.finish(false) } }, 'Cancel')))
    opened = true
    S.dots.classList.add('open')
    S.dots.setAttribute('aria-expanded', 'true')
    popup(q.value, S.dots, { side: 'end', dispose: q.dispose, onclose: () => { opened = false; S.dots.classList.remove('open'); S.dots.setAttribute('aria-expanded', 'false') } })
  }

  // ---- the engine is there
  me.bind = o => {
    me.o = o
    clearTimeout(patience)
    if (me.ending) { refused = null; return o.model.$do('finish', false) }
    const f = o.model.fx
    if (kind === 'amplify') { const top = f.$p.ampValue - f.$p.newPeakValue; limit = Number.isFinite(top) && f.$p.newPeakValue !== null ? top : Infinity }
    fx(o.model)
    if (kind === 'pitch') {
      f.$call('fromPitchModel').then(v => { known.notes = (v ?? []).map(x => ({ title: x.text, value: x.value })) })
      f.$call('useSBSMSEnabled').then(v => { known.best = !!v })
    }
    if (eq) note('Pull a word up for more, down for less')
    if (kind === 'noise') { if (untracked(() => f.reduction) < 1) f.$put('reduction', 12); findNoise() }
    wake()
  }
  const ends = [
    effect(() => {
      const f = m()
      if (!f) return
      if (eq) {
        const rows = f.bandsModel?.$rows ?? []
        const now = rows.map(r => r.dbGain)
        if (held || performance.now() - sentAt < 250) return
        now.forEach((v, i) => { goals[i] = v })
        untracked(() => drawn(drawn.peek() + 1))
      } else { const v = f[k.key]; f.canClip; if (!held) wanted(v) }
      wake()
    }),
    effect(() => { const on = m()?.isPreviewing; if (on === false && !swaps) heard(false) }),
    effect(() => { api()?.dark; api()?.signalColor; api()?.highContrast; colors.until = performance.now() + 700; wake() })
  ]
  const patience = setTimeout(() => { if (!me.o) me.leave(false) }, 6000)
  const watch = new ResizeObserver(() => { if (measure()) { if (phase === 'on') { ball.x = goal(); string.from = clamp(string.from, 0, string.w) } wake() } })
  watch.observe(line)

  // ---- the end
  me.enter = () => { if (!me.o) return; untracked(changed) ? untracked(() => learnt() && m().isApplyAllowed !== false) && me.finish(true) : me.finish(false) }
  me.finish = async (good, speed = 0) => {
    if (me.ending) return
    if (!me.o) refused = kind
    closePopups()
    document.activeElement?.blur?.()
    me.leave(good, speed)
    await rendering
    me.o?.model?.$do('finish', good)
  }
  me.over = () => { me.o = null; if (!me.ending) me.leave(false); tuning(false) }
  function room() { document.documentElement.classList.add('tuned') }
  function free() { document.documentElement.classList.remove('tuned') }
  let leap = null
  me.leave = (good, speed = 0) => {
    if (me.ending) return
    me.ending = true
    clearTimeout(patience); clearTimeout(later)
    hush()
    held = home = null
    el.classList.add('leaves')
    drop.remove()
    if (!me.o) tuning(false)
    if (still.peek()) { free(); return me.gone() }
    if (phase === 'air' || !good) {
      if (phase === 'air') { land(0, 200); el.classList.remove('flies') }
      phase = 'down'
      pull.v = Math.max(speed, 160)
      animate(S.pane, [{ opacity: 1 }, { opacity: 0 }], 160, { fill: 'forwards' })
      return wake()
    }
    if (eq) { phase = 'join'; words3.join(() => { el.classList.remove('split'); ball.x = string.w / 2; ball.y = words3.all[1].y; ball.vx = 0; up() }); return wake() }
    up()
  }
  // up into the sound that was changed
  function up() {
    const area = track()?.getBoundingClientRect(), box = line.getBoundingClientRect(), g = untracked(() => api()?.gainPreview), to = g?.to > g?.from ? [live.spot.X(g.from), live.spot.X(g.to)].map(x => clamp(x, 0, area.width)) : [0, area?.width ?? 0]
    const x = area ? area.left + (to[0] + to[1]) / 2 - box.left : ball.x, y = (area ? area.top + clamp(live.spot.y, 40, area.height - 40) : box.top - 200) - box.top - string.mid
    const v = Math.sqrt(2 * FALL * Math.max(40, ball.y - y))
    leap = { x: ball.x, y: ball.y, to: x, v, time: v / FALL, t: 0, reach: Math.max(ball.x, string.w - ball.x) }
    string.from = ball.x
    phase = 'up'
    el.classList.add('flies')
    ;[...S.name.children].forEach((l, i) => animate(l, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(.6em)' }], 170, { delay: i * 7, easing: motion.out, fill: 'forwards' }))
    for (const b of [S.note, ...eq ? [] : [tagged.firstChild], ...line.querySelectorAll('.sides span')]) animate(b, [{ opacity: 1 }, { opacity: 0 }], 120, { fill: 'forwards' })
    ;[S.dots, S.done, S.listen].forEach((b, i) => animate(b, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(40px)' }], 200, { delay: i * 24, easing: motion.out, fill: 'forwards' }))
    animate(S.pane, [{ opacity: 1 }, { opacity: 0 }], 200, { fill: 'forwards' })
    setTimeout(free, 130)
    wake()
  }
  function rises(dt) {
    const f = leap
    f.t += dt
    const u = Math.min(1, f.t / f.time)
    ball.vx = (f.to - f.x) / f.time; ball.vy = FALL * f.t - f.v
    ball.x = lerp(f.x, f.to, u)
    ball.y = f.y - f.v * f.t + FALL * f.t * f.t / 2
    ball.size = u < .55 ? 1 : 1 - ((u - .55) / .45) ** 2
    string.reach = Math.max(0, f.reach * (1 - f.t / .2))
    string.swing(dt, clamp(f.x, 0, string.w), 0)
    return u >= 1
  }
  let dead = false
  me.gone = () => {
    if (dead) return
    dead = true
    cancelAnimationFrame(frame); frame = -1
    clearTimeout(patience); clearTimeout(later); clearTimeout(hint)
    for (const f of ends) f?.()
    live.fns.delete(place)
    watch.disconnect()
    s.dispose()
    el.remove()
    if (a === me) { a = null; free(); if (!me.o) tuning(false) }
  }

  still.peek() ? land() : fly()
  wake()
  if (!still.peek()) { inAir(.0001); paint() }
  return me
}

// ---- what is behind the dots
const note = (label, list, f, put, at, octave) => row(label, h('div.both', pick(label, () => list, () => f[at], v => put(at, v)), number(label + ', octave', () => f[octave], v => put(octave, v), { min: -1, max: 9 })))
const FINER = {
  amplify: (f, { put }) => [
    row('Change', number('Change', () => f.ampValue, v => put('ampValue', v), { min: -50, max: 50, step: .5, digits: 2, unit: 'dB' })),
    row('Loudest point', number('Loudest point', () => f.newPeakValue ?? -100, v => put('newPeakValue', v), { step: .5, digits: 2, unit: 'dB' })),
    switchRow('Allow distortion', () => f.canClip, v => put('canClip', v))
  ],
  eq: (f, { change, only, ...line }) => [
    ...every(f, { ...line, only }),
    switchRow('One band at a time', only, only),
    h('div.does', h('button.btn.line', { onclick: () => change('bands', () => f.bandsModel.$do('flatten')) }, 'Make flat'), h('button.btn.line', { onclick: () => change('bands', () => f.bandsModel.$do('invert')) }, 'Flip over'))
  ],
  noise: (f, { put }) => [
    row('Reduction', number('Reduction', () => f.reduction, v => put('reduction', v), { min: 0, max: 48, unit: 'dB' })),
    row('Sensitivity', number('Sensitivity', () => f.sensitivity, v => put('sensitivity', v), { min: .01, max: 24, step: .5, digits: 2 })),
    row('Smoothing', number('Smoothing', () => f.frequencySmoothingBands, v => put('frequencySmoothingBands', v), { min: 0, max: 12, unit: 'bands' })),
    switchRow('Keep only the noise', () => f.reductionMode === 1, v => put('reductionMode', v ? 1 : 0))
  ],
  pitch: (f, { put, known }) => [
    note('Note now', known.notes, f, put, 'fromPitchValue', 'fromOctaveValue'), note('New note', known.notes, f, put, 'toPitchValue', 'toOctaveValue'),
    row('Half steps', number('Half steps', () => f.semitonesIntegerValue, v => put('semitonesIntegerValue', v), { min: -12, max: 12 })),
    row('Cents', number('Cents', () => f.centsValue, v => put('centsValue', v), { min: 0, max: 99 })),
    row('Frequency now', number('Frequency now', () => f.fromFrequencyValue, v => put('fromFrequencyValue', v), { min: 1, max: 100000, digits: 2, unit: 'Hz' })),
    row('New frequency', number('New frequency', () => f.toFrequencyValue, v => put('toFrequencyValue', v), { min: 1, max: 100000, digits: 2, unit: 'Hz' })),
    row('Percent', number('Percent', () => f.percentChangeValue, v => put('percentChangeValue', v), { min: -99, max: 3000, digits: 2, unit: '%' })),
    switchRow('Better quality, takes longer', () => f.useSBSMSValue, v => put('useSBSMSValue', v), { when: () => known.best })
  ]
}
function presetRows(m, change) {
  const b = button('more', 'Preset options', async () => {
    const extra = await m.$call('presetContextMenu'), rest = (extra?.items ?? []).filter(i => i?.id)
    menu([
      { title: 'Save as preset', enabled: true, run: () => m.$do('savePresetAs') },
      { title: 'Reset', enabled: !!m.$p.canResetPreset, run: () => change('preset', () => m.$do('resetPreset')) },
      { title: 'Delete', enabled: !!m.$p.canDeletePreset, run: () => m.$do('deletePreset') }, '-',
      ...rest.map(i => ({ title: i.title, enabled: i.enabled !== false, run: () => extra.$do('handleMenuItem', i.id) }))
    ], b, { side: 'end', level: levelOf(b) })
  }, { cls: '.small.quiet', size: 18 })
  return row('Preset', h('div.both', pick('Preset', () => (m.presets ?? []).map(x => ({ title: x.id === 'default' ? 'None' : x.name, value: x.id })), () => m.preset || 'default', v => change('preset', () => m.$put('preset', v))), b))
}
