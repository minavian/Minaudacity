import { h, effect, engine, untracked, animate, motion, still, spring, emitPage, onPage } from './core.js'
import { icon, button, menu, bloom, clamp, popupOpen, whole, FAINT, face } from './kit.js'
import { mina, logo } from './mina.js'
import { action, dispatch, does } from './actions.js'
import { tints } from './form.js'
import { computerSound } from './slide.js'
import { quickExport, sheetOpen, closeAll } from './sheets.js'
import { tune, tuning } from './tune.js'
import { news, updates, report } from './update.js'

// the one round button of the window, a tap opens everything, sliding it moves the window:
// down puts it away, up against the top edge makes it big, a hard pull down tears it off and closes

const PROJECT = 'audacity://project'
const R = 18                                  // size of the ball
const AWAY = 44, OFF = 190, FAST = 1.7, TOP = 3   // TOP is how close to the edge counts as touching it
const MID = 36                                // middle of the window's round corner, its panel and the tracks are round around the same point
// its middle from the top right corner. in the bar the gap is --gap on every side, it was 5 above and 18 next to it
const BAR = { get x() { return whole(10) + R }, get y() { return whole(10) + R } }, STAGE = { x: MID, y: MID }

const api = () => engine('api')
const audible = () => !!api()?.hasProject && engine('shell')?.page === PROJECT && (engine('tracks')?.$rows.length ?? 0) > 0

// what hangs between two drops that still hold on to each other
function between(ax, ay, ra, bx, by, rb) {
  const d = Math.hypot(bx - ax, by - ay)
  if (d <= Math.abs(ra - rb) + .5) return ''
  const near = d < ra + rb, ua = near ? Math.acos((ra * ra + d * d - rb * rb) / (2 * ra * d)) : 0, ub = near ? Math.acos((rb * rb + d * d - ra * ra) / (2 * rb * d)) : 0
  const way = Math.atan2(by - ay, bx - ax), lean = Math.acos((ra - rb) / d)
  const a = ua + (lean - ua) * .5, b = Math.PI - ub - (Math.PI - ub - lean) * .5
  const on = (x, y, r, t) => [x + r * Math.cos(t), y + r * Math.sin(t)]
  const chord = Math.hypot(d + rb * Math.cos(b) - ra * Math.cos(a), rb * Math.sin(b) - ra * Math.sin(a)), pull = Math.min(1.15, chord / (ra + rb)) * Math.min(1, 2 * d / (ra + rb))
  const side = k => {
    const p = on(ax, ay, ra, way + a * k), q = on(bx, by, rb, way + b * k)
    return [p, on(...p, ra * pull, way + (a - Math.PI / 2) * k), on(...q, rb * pull, way + (b + Math.PI / 2) * k), q]
  }
  const put = p => p.map(v => v.toFixed(2)).join(' '), l = side(1), r = side(-1).reverse()
  return `M${put(l[0])}C${l.slice(1).map(put).join(' ')}L${put(r[0])}C${r.slice(1).map(put).join(' ')}Z`
}

export function knob(pickMenu) {
  let SPACE = untracked(() => api()?.simple) ? STAGE : BAR
  const sign = face()
  const ball = h('button.ball', { 'aria-label': 'Options and window', 'aria-haspopup': 'menu', 'aria-keyshortcuts': 'ArrowDown ArrowUp', 'aria-description': () => (news() ? 'There is a new version. ' : '') + 'Arrow down minimises, arrow up maximises' }, sign.el, h('i.fresh', { class: () => news() ? 'on' : '' }))
  // painted new as a whole every time, so nothing can stay behind where it was
  const goo = document.createElement('canvas'), pen = goo.getContext('2d')
  goo.className = 'goo'
  goo.style.display = 'none'
  goo.setAttribute('aria-hidden', 'true')
  const words = h('div.told', { 'aria-hidden': 'true' })
  const hint = h('div.hint', { 'aria-hidden': 'true' })
  const el = h('div.round', goo, hint, words, ball)

  // ---- how it moves. tie is what still holds it to its place, 100 is all of it
  const body = spring({ x: 0, y: 0, size: 100, tie: 100 }, draw, { k: 420, c: 24 })
  function draw(s, v) {
    const speed = Math.hypot(v.x, v.y), long = Math.min(.24, speed / 6000), turn = Math.atan2(v.y, v.x)
    ball.style.transform = `translate(${s.x}px,${s.y}px) rotate(${turn}rad) scale(${1 + long},${1 - long * .75}) rotate(${-turn}rad) scale(${s.size / 100})`
    words.style.transform = hint.style.transform = `translate(${s.x}px,${s.y}px)`
    // up it is only a short way, it goes in one piece, two drops this close look lumpy
    const far = Math.hypot(s.x, s.y), tie = clamp(s.tie / 100, 0, 1) * clamp(1 + s.y / 6, 0, 1)
    if (far < 1.5 || tie < .02) { goo.style.display = 'none'; return }
    // what is left at its place gets thinner the further it is pulled, torn off it follows the ball
    const ax = s.x * (1 - tie), ay = s.y * (1 - tie), r0 = R * tie * (1 - .74 * Math.min(1, far / 165)), r1 = R * s.size / 100 * .97
    const dpr = devicePixelRatio, x = innerWidth - SPACE.x, y = SPACE.y
    goo.width = Math.round(innerWidth * dpr); goo.height = Math.round(innerHeight * dpr)
    goo.style.cssText = `left:${-x}px;top:${-y}px;width:${goo.width / dpr}px;height:${goo.height / dpr}px`
    pen.setTransform(dpr, 0, 0, dpr, x * dpr, y * dpr)
    pen.fillStyle = getComputedStyle(ball).backgroundColor
    pen.beginPath(); pen.arc(ax, ay, r0, 0, 2 * Math.PI); pen.fill()
    pen.fill(new Path2D(between(ax, ay, r0, s.x, s.y, r1)))
  }
  ball.addEventListener('transitionend', () => draw(body.now, body.speed)) // it has its new colour now, the neck too
  const home = (more = {}) => { tell(null); body.to({ x: 0, y: 0, size: 100, tie: 100 }, { k: 420, c: 21, ...more }) }

  // ---- what letting go would do
  let armed = null
  const TOLD = { away: 'Minimise', big: 'Maximise', back: 'Make smaller', off: 'Close' }
  function tell(to) {
    if (to === armed) return
    armed = to
    const big = () => untracked(() => engine('shell')?.maximized) ? 'back' : 'big', name = to === 'big' ? big() : to
    sign.show(name ?? 'dots')
    el.classList.toggle('off', to === 'off')
    for (const w of words.children) if (!w.dataset.gone) { w.dataset.gone = 1; animate(w, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateX(6px) scale(.94)' }], 110, { fill: 'forwards' }).finished.then(() => w.remove(), () => w.remove()) }
    if (!name) return
    const w = h('span', TOLD[name])
    words.append(w)
    animate(w, [{ opacity: 0, transform: 'translateX(14px) scale(.9)' }, { opacity: 1, transform: 'translateX(-2px) scale(1.01)', offset: .7 }, { opacity: 1, transform: 'none' }], 260)
  }

  function act(what) {
    if (what === 'away') { emitPage('window.minimize'); home() }
    else if (what === 'big') { emitPage('window.maximize'); home({ c: 15 }) }
    else if (what === 'off') shut()
    else home()
  }

  // something unsaved: it flies to the middle and the question grows out of it, else the window goes, see window.leave in app.js
  let waiting = 0
  const middle = () => body.to({ x: SPACE.x - innerWidth / 2, y: innerHeight / 2 - SPACE.y, size: 118, tie: 0 }, { k: 95, c: 15 })
  const sink = () => body.to({ y: body.now.y + 90, size: 0, tie: 0 }, { k: 160, c: 20 })
  // it is still here, something else kept it open
  const comeBack = () => { clearTimeout(waiting); waiting = setTimeout(() => { if (!lifted) home() }, 1600) }
  async function shut() {
    if (lifted) return
    // the control at the bottom goes first, the window can't close as long as it is there
    if (tuning.peek()) { tell('off'); tune.cancel().then(() => setTimeout(shut, 60)); return }
    const p = api()?.$p, ask = p?.needSave && p?.hasProject
    tell('off')
    clearTimeout(waiting)
    // a page is open, what is new in there counts too
    if (sheetOpen()) { if (await closeAll({ asks: middle, goes: sink })) comeBack(); else if (!lifted) home(); return }
    ask ? middle() : sink()
    emitPage('window.close')
    comeBack()
  }
  // from the taskbar or w/ the keys while a page is open
  onPage('window.asked', shut)

  // ---- staying close for a second it nudges each way and opens up to say what that does
  const HINTS = [['big', -1], ['off', 1]]
  const says = { big: 'Slide to the top to maximise', back: 'Slide to the top to make smaller', off: 'Slide down hard to close' }
  const pill = spring({ w: R * 2 }, s => {
    hint.style.display = s.w > R * 2 + .5 ? '' : 'none'
    hint.style.clipPath = `inset(0 0 0 ${Math.max(0, hint.offsetWidth - s.w)}px round ${R}px)`
  }, { k: 260, c: 23 })
  hint.style.display = 'none'
  let near = false, timers = []
  const later = (fn, t) => timers.push(setTimeout(fn, t))
  const free = () => near && !grab && !shown && !lifted && !armed && !sheetOpen() && !popupOpen()
  function say([to, way]) {
    if (!free()) return hush()
    const name = to === 'big' && untracked(() => engine('shell')?.maximized) ? 'back' : to
    swap(h('span', says[name]), way)
    sign.show(name)
    pill.to({ w: hint.lastChild.offsetWidth + R * 2 }, { k: 260, c: 23 })
    if (still.peek()) return
    // it goes as one piece, nothing stays behind
    body.set({ tie: 0 })
    // twice, once is easy to miss
    for (const t of [0, 430]) later(() => { if (!free()) return; body.speed.y += way < 0 ? -190 : 330; body.to({ y: 0 }, { k: 420, c: 17 }) }, t)
  }
  function swap(next, way) {
    for (const w of hint.children) if (!w.dataset.gone) { w.dataset.gone = 1; const f = () => w.remove(); animate(w, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translateY(${10 * way}px)` }], 130, { fill: 'forwards' }).finished.then(f, f) }
    if (!next) return
    hint.style.display = ''
    hint.append(next)
    animate(next, [{ opacity: 0, transform: `translateY(${-14 * way}px)` }, { opacity: 1, transform: 'none' }], 300, { delay: 70, fill: 'backwards' })
  }
  function hush() {
    for (const t of timers.splice(0)) clearTimeout(t)
    if (!hint.children.length) return
    swap(null, -1)
    body.to({ tie: 100 })
    pill.to({ w: R * 2 }, { k: 420, c: 38 })
    if (!armed) sign.show('dots')
  }
  addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return
    const d = Math.hypot(e.clientX - (innerWidth - SPACE.x), e.clientY - SPACE.y)
    // another button next to it is not about this one
    const is = d < (near ? 74 : 58) && !e.buttons && (e.target === ball || ball.contains(e.target) || !e.target.closest?.('button, input, a'))
    if (is === near) return
    near = is
    hush()
    if (near) { later(() => say(HINTS[0]), 1000); later(() => say(HINTS[1]), 2900); later(hush, 5000) }
  })
  const away = () => { near = false; hush() }
  document.documentElement.addEventListener('pointerleave', away)
  addEventListener('blur', away)
  addEventListener('pointerdown', hush, true)

  // ---- the hand
  let grab = null
  ball.addEventListener('pointerdown', e => {
    if (e.button || grab || lifted) return
    ball.setPointerCapture(e.pointerId)
    grab = { x: e.clientX, y: e.clientY, last: e.clientY, at: e.timeStamp, speed: 0, moved: false }
    body.to({ size: 90 }, { k: 700, c: 30 })
    if (untracked(audible) && !sheetOpen() && !tuning.peek()) emitPage('export.prepare')
  })
  ball.addEventListener('pointermove', e => {
    if (!grab) return
    const dx = e.clientX - grab.x, dy = e.clientY - grab.y, dt = Math.max(1, e.timeStamp - grab.at)
    grab.speed += ((e.clientY - grab.last) / dt - grab.speed) * Math.min(1, dt / 20)
    grab.last = e.clientY; grab.at = e.timeStamp
    if (!grab.moved && Math.hypot(dx, dy) < 5) return
    grab.moved = true
    const torn = armed === 'off'
    // once it touches the top it may slip back a little
    const top = dy < 0 && e.clientY <= (armed === 'big' ? Math.min(TOP + 8, (grab.y + TOP) / 2) : TOP)
    tell(top ? 'big' : dy >= OFF || dy > 100 && grab.speed > FAST || torn && dy > OFF - 60 ? 'off' : dy >= (armed === 'away' ? AWAY - 10 : AWAY) ? 'away' : null)
    // held, it gives less and less, torn off it is right under the pointer
    if (armed === 'off') body.to({ x: dx, y: dy, size: 114, tie: 0 }, { k: { all: 620, tie: 300 }, c: { all: 34, tie: 26 } })
    else {
      // on its way up it gets to the edge together w/ the pointer
      const up = top ? 1 : clamp(-dy / Math.max(1, grab.y - TOP), 0, 1), size = top ? 114 : 98
      body.to({ x: 30 * Math.tanh(dx / 110), y: dy > 0 ? 215 * (1 - Math.exp(-dy / 215)) : -up * (SPACE.y - R * size / 100), size, tie: 100 }, { k: 900, c: 44 })
    }
  })
  const drop = () => { grab = null; emitPage('export.done') }
  ball.addEventListener('pointerup', e => {
    if (!grab) return
    const { moved } = grab
    grab = null
    if (!moved) { home({ c: 17 }); return toggle() }
    emitPage('export.done')
    act(armed)
  })
  ball.addEventListener('pointercancel', () => { if (grab) { drop(); home() } })
  addEventListener('keydown', e => { if (e.key === 'Escape' && grab) { e.preventDefault(); e.stopPropagation(); drop(); home() } }, true)
  // the pointer has done it already, this is for the keys
  ball.addEventListener('click', e => { if (e.detail === 0) { if (untracked(audible)) emitPage('export.prepare'); toggle() } })
  ball.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { body.speed.y += 700; act('away') } else if (e.key === 'ArrowUp') { act('big') } else return
    e.preventDefault(); e.stopPropagation()
  })

  // ---- everything else, grows out of the ball
  let shown = false
  async function toggle() {
    if (shown) return
    // a question comes first, this only shakes its head
    if (sheetOpen() || tuning.peek()) { body.speed.x += 900; body.to({ x: 0 }); return }
    const has = untracked(audible)
    if (has) for (let i = 0; i < 40 && !untracked(() => engine('exporter')?.main); ++i) await new Promise(ok => setTimeout(ok, 10))
    if (shown) return
    if (sheetOpen()) return emitPage('export.done')
    const model = has ? untracked(() => engine('exporter')) : null, plain = untracked(() => !!api()?.simple)
    let sent = false, card = null
    const out = model && quickExport(model, {
      begin() { sent = true },
      // the name is taken, maybe another one
      back() { sent = false; if (!shown) emitPage('export.done') },
      end(good) { emitPage('export.done', good); if (good) { sign.show('done'); body.speed.y -= 260; body.to({ y: 0 }); setTimeout(() => { if (!armed) sign.show('dots') }, 1500) } }
    })
    // the empty start has no Sound button, two people want both on before the first take
    const mics = plain && !has ? await api().$call('secondMicrophones') ?? [] : []
    if (shown) return
    const second = untracked(() => mics.find(m => m.value === api().secondMicrophone)?.value ?? '')
    const light = button(untracked(() => api().dark) ? 'sun' : 'moon', 'Light or dark', () => { api().$put('dark', !api().$p.dark); light.replaceChildren(icon(api().$p.dark ? 'sun' : 'moon', 18)) }, { cls: '.small.quiet', size: 18 })
    const can = id => action(id)?.$p.enabled !== false
    const past = untracked(() => engine('shell')?.page === PROJECT && engine('history')) && { title: 'History', enabled: !untracked(() => engine('playback')?.isRecording), run: () => emitPage('history.open') }
    shown = true
    ball.classList.add('open')
    ball.setAttribute('aria-expanded', 'true')
    // makes itself at home in the corner of the panel
    body.to({ x: SPACE.x - MID, y: MID - SPACE.y, size: 100, tie: 0 }, { k: { all: 300, tie: 900 }, c: { all: 19, tie: 60 } })
    menu([
      ...(out ? [{ node: out }, '-'] : []),
      // nothing there yet, nothing to save or take back
      has && does('Save', 'file-save'),
      does('Open', 'file-open'),
      has && { title: 'Start over', enabled: true, run: () => dispatch('file-close') }, '-',
      // also when the last track is gone, that's when it is needed most
      ...(!plain && past ? [past, '-'] : []),
      ...(plain ? [...(has || past ? [{ ...does('Undo', 'action://undo'), enabled: can('action://undo') }, { ...does('Redo', 'action://redo'), enabled: can('action://redo') }, past, '-'] : []),
        { title: 'All tools', enabled: true, subitems: untracked(() => (engine('menu')?.items ?? []).filter(i => i?.id)) }] : []),
      mics.length && { title: 'Second microphone', enabled: true, subitems: [{ title: 'Off', value: '' }, ...mics].map(m => ({ title: m.title, enabled: true, selectable: true, checked: m.value === second, selected: m.value === second, run: () => api().$put('secondMicrophone', m.value) })) },
      does('Preferences', 'preference-dialog', { enabled: true }),
      { title: plain ? 'Advanced mode' : 'Simple mode', enabled: true, run: () => api().$put('simple', !plain) }, '-',
      updates(), report(),
      { node: h('div.colors', tints(), light) },
      { node: h('p.by', h('span', 'Made simple by ', mina()), logo()) },
      // the empty start has no Sound button, here it's found before the first take
      plain && !has && { node: computerSound() }
    ], ball, {
      cls: '.hub', pick: pickMenu, keep: true,
      enter(box) {
        card = bloom(box, { ...spot(), tint: getComputedStyle(ball).backgroundColor })
        ;[...box.querySelectorAll('.quick > *, .items > :not(.quick):not(.glide)')].forEach((x, i) => animate(x, [{ opacity: FAINT, transform: `translateY(${-whole(14)}px)` }, { opacity: getComputedStyle(x).opacity, transform: 'none' }], 360, { delay: 60 + i * 20, fill: 'backwards' }))
      },
      leave(box, gone) { card.back(spot, gone, true); body.set({ tie: 0 }); body.to({ x: 0, y: 0, size: 100 }, { k: 260, c: 17, then: () => body.set({ tie: 100 }) }) },
      onclose() {
        shown = false
        ball.classList.remove('open')
        ball.setAttribute('aria-expanded', 'false')
        // a folder may still be picked
        // on a slow pc the export can come after the panel, it has to go too
        if (!sent) out?.$busy.with ? out.$busy.with.then(() => emitPage('export.done')) : emitPage('export.done')
      }
    })
  }

  // ---- lent to a question that grows out of it
  const spot = () => ({ x: innerWidth - SPACE.x, y: SPACE.y, d: R * 2 })
  let lifted = false
  function lift() {
    clearTimeout(waiting)
    hush()
    lifted = true
    if (grab) grab = null
    const s = body.now, from = { x: innerWidth - SPACE.x + s.x, y: SPACE.y + s.y, d: Math.max(12, R * 2 * s.size / 100), vx: body.speed.x, vy: body.speed.y, tint: getComputedStyle(ball).backgroundColor }
    body.stop()
    // by the time it is back it is only the dots again
    armed = null
    sign.show('dots')
    el.classList.remove('off')
    words.replaceChildren()
    el.style.visibility = 'hidden'
    ball.inert = true
    return from
  }
  function land(speed) {
    lifted = false
    el.style.visibility = ''
    ball.inert = false
    body.set({ x: 0, y: 0, size: 100, tie: 100 })
    Object.assign(body.speed, { ...speed, size: 420 })
    home({ c: 14 })
    animate(sign.el, [{ opacity: 0, transform: 'scale(.4)' }, { opacity: 1, transform: 'none' }], 260)
  }
  addEventListener('resize', () => { if (!lifted && !grab && armed !== 'off') home() })

  // the other mode has its place somewhere else, it glides over
  effect(() => {
    const to = api()?.simple ? STAGE : BAR, from = SPACE
    const far = to === BAR ? `var(--gap) + ${R}px` : to.x + 'px'
    el.style.right = `calc(${far} + var(--ox))`
    el.style.top = `calc(${far})`
    if (to === from) return
    SPACE = to
    if (lifted || grab) return
    body.set({ x: body.now.x + to.x - from.x, y: body.now.y + from.y - to.y, tie: 0 })
    body.to({ x: 0, y: 0, size: 100 }, { k: 190, c: 19, then: () => body.set({ tie: 100 }) })
  })
  effect(() => { engine('shell')?.maximized; if (!untracked(() => grab) && !armed) sign.show('dots') })
  return { el, lift, land, spot }
}
