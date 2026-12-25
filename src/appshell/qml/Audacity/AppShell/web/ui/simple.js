import { h, effect, engine, signal, untracked, animate, motion, still, onCleanup, emitPage, scope } from './core.js'
import { icon, button, slider, menu, popup, clamp, prettyKeys, popupOpen, turn, movesWindow } from './kit.js'
import { dispatch, does } from './actions.js'
import { stage, live, addTrack } from './stage.js'
import { side, historyOpen } from './side.js'
import { item, isRecording, playButton, bar, PLAY } from './deck.js'
import { pick } from './form.js'
import { rain } from './drop.js'
import { drip } from './drip.js'
import { sheetOpen } from './sheets.js'

// only a record button, then only the tracks, everything else waits behind the round button

const PROJECT = 'audacity://project'
const RECORD = 'action://record/start', STOP = 'action://record/stop'
const BASE = 200      // the record button is drawn this big and scaled down, so it stays sharp
const DOCKED = 72

const api = () => engine('api')
const tracks = () => engine('tracks')?.$rows.length ?? 0
const inProject = () => !!api()?.hasProject && engine('shell')?.page === PROJECT
const ready = () => inProject() && !!engine('timeline') && !!engine('gestures') && item(RECORD)?.enabled !== false

// looks again on every frame, gives up after a while
const until = (test, time) => new Promise(done => {
  const end = performance.now() + time
  const look = () => { const v = untracked(test); v || performance.now() > end ? done(!!v) : setTimeout(look, 12) }
  look()
})

const going = signal(false)      // record was pressed, the engine is on its way
const loading = signal(false)    // files were dropped, the bars are up

export async function record() {
  if (going.peek() || loading.peek()) return
  if (untracked(isRecording)) return dispatch(STOP)
  going(true)
  // recording goes on from where it plays, the engine would only refuse
  if (untracked(() => { const p = engine('playback'); return p?.isPlaying && !p.isPaused })) dispatch('action://playback/pause')
  if (!untracked(() => api()?.hasProject)) dispatch('file-new')
  if (await until(ready, 9000)) { dispatch(RECORD); await until(() => isRecording() || sheetOpen(), 4000) }
  going(false)
}

// the keys do what the two buttons show: a recording is started and stopped, paused it only looked finished while everything stayed locked
export function key(s) {
  const is = id => (item(id)?.shortcuts ?? '').split(/[;,] ?/).includes(s)
  return untracked(() => {
    if (is(RECORD)) record()
    else if ((s === 'Space' || is(PLAY)) && (isRecording() || going())) isRecording() && dispatch(STOP)
    else return false
    return true
  })
}

// ---- the time, minutes and up only when there are some
function clock() {
  const el = h('div.time.num', { role: 'timer', 'aria-label': 'Time' })
  let cells = [], last = '', shape = '', shown = '', was = 0
  const draw = () => {
    const t = Math.max(0, live.runs ? live.time : untracked(() => api()?.playPosition) ?? 0) + 1e-6
    const p = (v, n) => String(Math.floor(v)).padStart(n, '0')
    const text = (t >= 3600 ? p(t / 3600, 1) + ':' + p(t / 60 % 60, 2) : p(t / 60, 1)) + ':' + p(t % 60, 2) + '.' + p(t * 1000 % 1000, 3)
    if (text === last) return
    last = text
    const now = text.replace(/\d/g, '0')
    if (now !== shape) {
      shape = now
      const dot = text.indexOf('.')
      cells = [...text].map((c, i) => h(i > dot ? 'b.small' : i === dot ? 's.small' : /\d/.test(c) ? 'b' : 's', c))
      el.replaceChildren(...cells)
      shown = text
    }
    const up = t >= was
    was = t
    for (let i = 0; i < text.length; ++i) if (shown[i] !== text[i]) cells[i].tagName === 'B' ? turn(cells[i], text[i], up) : cells[i].textContent = text[i]
    shown = text
  }
  effect(() => { api()?.playPosition; draw() })
  live.fns.add(draw)
  onCleanup(() => live.fns.delete(draw))
  return el
}

// ---- microphone, speakers and how loud both are
function sound() {
  const level = () => item('action://record/level'), master = () => engine('master')
  const b = h('button.btn.quiet.loud', { 'aria-label': 'Sound', 'data-tip': 'Microphone and speakers', onclick: open }, h('span', 'Sound'),
    h('div.meter', { 'aria-hidden': 'true' }, bar(() => isRecording() ? level()?.leftChannelPressure : Math.max(master()?.leftChannelPressure ?? -60, master()?.rightChannelPressure ?? -60))))

  async function open() {
    const m = engine('audioSetupMenu'), r = untracked(level)
    if (!m) return
    await m.$call('load')
    const lists = signal(m.items ?? [])
    const of = id => (lists().find(i => i?.id === id)?.subitems ?? []).filter(i => i?.id && (i.checked || !/\(loopback\)/i.test(i.title)))
    // 'Headphones (5- MOMENTUM 4)' is a kind and a name
    const named = i => {
      const same = /^System default: /.test(i.title), all = i.title.replace(/^System default: /, '').replace(/ \(loopback\)$/, '')
      const [, title = all, note = ''] = all.match(/^(.+)\s\((?:\d+- ?)?(.+)\)$/) ?? []
      return { title, note, value: i.id, ...(same ? { item: 'Same as Windows' } : {}) }
    }
    const device = (label, id) => pick(label, () => of(id).map(named), () => of(id).find(i => i.checked)?.id, async v => {
      m.$do('handleMenuItem', v)
      // the device needs a moment to answer
      for (const wait of [60, 400, 900]) { await new Promise(ok => setTimeout(ok, wait)); await m.$call('load'); lists([...(m.items ?? [])]) }
    }, { two: true })
    r?.$do('listenMainAudioInput', true)
    const s = scope(() => h('div.pop.ears', { role: 'dialog', 'aria-label': 'Sound' },
      h('div.line', icon('mic', 22), device('Microphone', 'recordingDeviceMenu')),
      h('div.how', h('div.meter', { 'aria-hidden': 'true' }, bar(() => r?.leftChannelPressure, () => r?.leftRecentPeak)),
        r ? slider({ label: 'Microphone loudness', min: -60, max: 0, reset: 0, curve: 1.6, show: v => Math.round((v + 60) / .6) + '%', get: () => r.level, set: v => r.$put('level', v) }) : null),
      h('div.line', icon('sound', 22), device('Speakers', 'playbackDeviceMenu')),
      h('div.how', h('div.meter', { 'aria-hidden': 'true' }, bar(() => Math.max(master()?.leftChannelPressure ?? -60, master()?.rightChannelPressure ?? -60))),
        slider({ label: 'Speaker loudness', min: -60, max: 0, reset: 0, curve: 1.6, show: v => Math.round((v + 60) / .6) + '%', get: () => master()?.level ?? 0, set: v => master()?.$do('volumeLevelChangeRequested', v) }))))
    popup(s.value, b, { side: 'end', dispose: s.dispose, onclose: () => r?.$do('listenMainAudioInput', false) })
  }
  return b
}

function around(z, at, time, more) {
  const add = { title: 'Add track', enabled: !untracked(isRecording), run: addTrack }
  // the first track is number 0
  if (z.track !== undefined) return menu([does('Effects', '', { enabled: true, run: () => effectsOpen(true) }), '-', add, does('Duplicate', 'track-duplicate'), does('Delete track', 'track-delete')], at)
  if (z.clip && !z.clip.selected && !z.lane.selected) z.lane.host.items.$do('selectClip', z.clip.key)
  // nothing under the pointer, nothing to cut
  const t = engine('timeline')?.$p, on = z.clip || z.lane?.selected && t?.selectionEndTime > t?.selectionStartTime
  if (!on) return menu([add, does('Paste', 'action://paste'), '-', does('Undo', 'action://undo')], at, more)
  menu([
    does('Cut', 'action://cut'), does('Copy', 'action://copy'), does('Paste', 'action://paste'), does('Delete', 'action://delete'), '-',
    { title: 'Split here', enabled: !!z.clip, run: () => { untracked(() => item('playback-time'))?.$put('currentValue', time); dispatch('split') } }, add, '-',
    does('Undo', 'action://undo')
  ], at, more)
}

const effectsOpen = on => { historyOpen(false); engine('effectsSection')?.$put('showEffectsSection', on) }

export function simplePage() {
  const st = stage({ simple: true, onmenu: around })
  const bars = rain()
  const up = () => going() || isRecording() || !loading() && inProject() && tracks() > 0

  // ---- the sentence, the record button is its last word
  const slot = h('span.slot'), word = (w, i) => h('span.word', { style: { '--i': i } }, w)
  const say = h('h1.say', { 'aria-label': 'Drop audio in, or press record' }, h('span.row', word('Drop', 0), ' ', word('audio', 1), ' ', word('in,', 2)), h('span.row', word('or', 3), ' ', word('press', 4), slot))
  const let_ = h('h1.say.go', { 'aria-hidden': 'true' }, h('span.row', word('Let', 0), ' ', word('go.', 1)))
  const start = h('section.start', say, let_)

  // ---- the button, one element for its whole life
  const halo = h('i.halo'), core = h('i.core')
  const disc = h('button.disc', {
    'aria-label': () => isRecording() ? 'Stop recording' : 'Record', 'data-tip': () => isRecording() ? 'Stop' : 'Record', 'data-keys': () => prettyKeys(item(RECORD)?.shortcuts) || 'R',
    onclick: record
  }, core)
  const spin = h('div.spin', halo, disc), fall = h('div.fall', spin)
  const orb = h('div.orb', { class: () => isRecording() ? 'live' : '' }, fall)

  const home = h('div.home-of-orb')
  const play = drip(playButton({}, true), (x, w, t) => { spin.style.translate = x ? x.toFixed(2) + 'px' : ''; spin.style.transform = w === 1 ? '' : `scale(${w.toFixed(4)},${t.toFixed(4)})` },
    () => new DOMMatrixReadOnly(getComputedStyle(disc).transform).a)
  onCleanup(play.stop)
  const dock = h('footer.dock', clock(), home, play.el, h('div.ends',
    h('button.btn.quiet', { class: () => engine('effectsSection')?.showEffectsSection ? 'on' : '', 'aria-pressed': () => String(!!engine('effectsSection')?.showEffectsSection), onclick: () => effectsOpen(!engine('effectsSection')?.$p.showEffectsSection) }, icon('effects'), h('span', 'Effects')),
    sound()))
  const floor = h('div.stage', st.head, st.area, side())
  const page = h('main.simple' + (untracked(up) ? '.up' : ''), floor, bars.canvas, start, dock, orb)
  // beside the tracks counts too
  floor.addEventListener('contextmenu', e => { if (docked && !e.defaultPrevented && !e.target.closest('.side')) { e.preventDefault(); around({}, { x: e.clientX, y: e.clientY }) } })
  // no bar here, every empty place around the tracks moves the window
  const top = e => e.clientY < 56 && !st.area.contains(e.target)
  movesWindow(page, e => top(e) || !floor.contains(e.target), top)

  // where the button belongs right now
  function place(docked) {
    const c = centre(docked ? home : slot)
    return { x: c.x, y: c.y, s: (docked ? DOCKED : c.w) / BASE }
  }
  // measured inside the page, which may be moving in itself
  function centre(el) {
    const p = page.getBoundingClientRect(), r = el.getBoundingClientRect(), k = p.width / page.offsetWidth || 1
    return { x: (r.left + r.width / 2 - p.left) / k, y: (r.top + r.height / 2 - p.top) / k, w: r.width / k }
  }
  function rest({ x, y, s }) {
    orb.style.transform = `translateX(${x}px)`
    fall.style.transform = `translateY(${y}px)`
    spin.style.scale = s
  }
  let docked = null, flight = []
  const landed = signal(false)
  function fly(down) {
    const now = centre(spin), a = { x: now.x, y: now.y, s: centre(disc).w / BASE }, b = place(down)
    for (const f of flight) f.cancel()
    rest(b)
    landed(false)
    if (still.peek()) return landed(down)
    const time = down ? 820 : 640, y = v => `translateY(${v}px)`, s = (x, y = x) => `${x} ${y}`
    orb.classList.add('flies')
    flight = down ? [
      orb.animate([{ transform: `translateX(${a.x}px)` }, { transform: `translateX(${b.x}px)`, offset: .66 }, { transform: `translateX(${b.x}px)` }], { duration: time, easing: 'cubic-bezier(.36,.02,.5,1)' }),
      // a short breath in, a fall, one soft bounce
      fall.animate([{ transform: y(a.y), easing: 'cubic-bezier(.3,.5,.6,1)' }, { transform: y(a.y - 34), offset: .16, easing: 'cubic-bezier(.55,0,.9,.55)' }, { transform: y(b.y), offset: .6, easing: 'cubic-bezier(.15,.6,.45,1)' }, { transform: y(b.y - 24), offset: .78, easing: 'cubic-bezier(.5,0,.8,.5)' }, { transform: y(b.y) }], { duration: time }),
      spin.animate([{ scale: s(a.s) }, { scale: s(a.s * .97, a.s * 1.02), offset: .16 }, { scale: s(b.s * .94, b.s * 1.08), offset: .56 }, { scale: s(b.s * 1.2, b.s * .78), offset: .63 }, { scale: s(b.s * .97, b.s * 1.04), offset: .78 }, { scale: s(b.s * 1.05, b.s * .95), offset: .95 }, { scale: s(b.s) }], { duration: time + 60 })
    ] : [
      orb.animate([{ transform: `translateX(${a.x}px)` }, { transform: `translateX(${b.x}px)` }], { duration: time, easing: 'cubic-bezier(.4,0,.1,1)' }),
      fall.animate([{ transform: y(a.y) }, { transform: y(b.y - 18), offset: .74, easing: 'ease-in-out' }, { transform: y(b.y) }], { duration: time, easing: 'cubic-bezier(.2,.7,.2,1)' }),
      spin.animate([{ scale: s(a.s) }, { scale: s(b.s * 1.05), offset: .74, easing: 'ease-in-out' }, { scale: s(b.s) }], { duration: time, easing: 'cubic-bezier(.3,.4,.2,1)' })
    ]
    const mine = flight
    flight[2].finished.then(() => { orb.classList.remove('flies'); landed(down) }, () => { if (mine === flight) landed(docked) })
  }

  let morphed = false
  function settle(is) {
    const first = docked === null
    docked = is
    page.classList.toggle('up', is)
    floor.inert = dock.inert = !is
    start.inert = is
    if (first) { rest(place(is)); if (!is) enter(); landed(is); return }
    fly(is)
    if (is && !morphed) animate(floor, [{ opacity: 0, transform: 'translateY(56px) scale(.985)' }, { opacity: 1, transform: 'none' }], 620, { delay: 230, fill: 'backwards' })
    if (!is) enter(180)
    ;[...dock.children].filter(x => x !== home && x !== play.el).forEach((x, i) => animate(x, is ? [{ opacity: 0, transform: 'translateY(30px)' }, { opacity: 1, transform: 'none' }] : [{ opacity: 1 }, { opacity: 0 }], is ? 520 : motion.fast, is ? { delay: 380 + i * 70, fill: 'backwards' } : {}))
  }
  function enter(wait = 0) {
    ;[...say.querySelectorAll('.word')].forEach((w, i) => animate(w, [{ opacity: 0, transform: 'translateY(.5em)' }, { opacity: 1, transform: 'none' }], 640, { delay: wait + 40 + i * 60, fill: 'backwards' }))
    if (!wait) animate(spin, [{ opacity: 0, transform: 'scale(.2)' }, { opacity: 1, transform: 'scale(1.12)', offset: .62 }, { opacity: 1, transform: 'none' }], 720, { delay: 330, fill: 'backwards' })
  }
  requestAnimationFrame(() => effect(() => { const is = up(); if (is !== docked) untracked(() => settle(is)) }))
  const watch = new ResizeObserver(() => { if (docked !== null) { for (const f of flight) f.cancel(); orb.classList.remove('flies'); rest(place(docked)) } })
  watch.observe(page)
  onCleanup(() => watch.disconnect())
  document.fonts?.ready.then(() => { if (docked !== null && !orb.classList.contains('flies')) rest(place(docked)) })

  // while recording there is only the one button, play comes out of it once there is something to play
  let once = untracked(up)
  effect(() => {
    const on = landed() && !going() && !isRecording() && !loading() && inProject() && (api()?.totalTime ?? 0) > 0
    play.show(on, once)
    if (landed()) once = false
  })

  // the ring around the button follows the voice
  let loud = 0, beat = 0
  effect(() => {
    if (!isRecording() || beat) return
    const step = () => {
      const on = untracked(isRecording), r = untracked(() => item('action://record/level'))
      const to = on && !api().$p.recordingPaused ? clamp(((r?.$p.leftChannelPressure ?? -60) + 54) / 54, 0, 1) : 0
      loud += (to - loud) * (to > loud ? .22 : .07)
      halo.style.transform = `scale(${(1 + loud * .62).toFixed(4)})`
      beat = on || loud > .004 ? requestAnimationFrame(step) : 0
    }
    beat = requestAnimationFrame(step)
  })
  onCleanup(() => cancelAnimationFrame(beat))

  // ---- all of it in view after a recording, and when something new ends outside
  let was = false, end = 0
  effect(() => {
    const on = isRecording(), now = api()?.totalTime ?? 0, n = tracks()
    if (was && !on) setTimeout(() => st.fit(230), 260)
    else if (!on && n && now > end + .01 && !loading.peek()) requestAnimationFrame(() => st.end() || st.fit(200))
    was = on; end = now
  })

  // ---- files held over the start and let go
  const files = e => docked === false && e.dataTransfer?.types.includes('Files') && !loading.peek()
  const spot = e => { const r = page.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] }
  let calm = 0
  // next to the tracks counts as a new one
  const beside = e => docked && e.dataTransfer?.types.includes('Files') && !st.area.contains(e.target)
  page.addEventListener('dragover', e => {
    const aside = beside(e)
    if (docked) st.area.classList.toggle('dropping', aside || st.area.contains(e.target))
    if (aside) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; st.area.classList.remove('into') }
    if (!files(e)) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'copy'
    clearTimeout(calm)
    page.classList.add('held')
    bars.over(...spot(e))
  })
  const leave = () => { page.classList.remove('held'); bars.out() }
  page.addEventListener('dragleave', e => { if (docked && !page.contains(e.relatedTarget)) st.area.classList.remove('dropping'); if (page.classList.contains('held') && !page.contains(e.relatedTarget)) { clearTimeout(calm); calm = setTimeout(leave, 60) } })
  page.addEventListener('drop', async e => {
    if (beside(e)) { e.preventDefault(); st.area.classList.remove('dropping'); emitPage('files.drop', { trackId: -1, time: 0 }, [...e.dataTransfer.files]) }
    if (!files(e)) return
    e.preventDefault()
    clearTimeout(calm)
    loading(true)
    page.classList.replace('held', 'taken')
    bars.drop(...spot(e))
    emitPage(untracked(() => api()?.hasProject) ? 'files.drop' : 'files.open', { trackId: -1, time: 0 }, [...e.dataTransfer.files])
    await arrive()
  })

  // waits for the tracks, as long as nothing asks or fails
  async function arrive() {
    const began = performance.now()
    let quiet = began
    const here = await until(() => { if (sheetOpen() || popupOpen()) quiet = performance.now(); return inProject() && tracks() > 0 || performance.now() - quiet > 6000 }, 600000) && untracked(() => inProject() && tracks() > 0)
    if (here) {
      const { pitch, n, left } = bars.grid()
      st.fit(0)
      const from = floor.querySelector('.canvas').getBoundingClientRect().left - left
      let shape = null
      await until(() => (shape = st.shape(pitch, n, from)), 2500)
      await new Promise(ok => setTimeout(ok, Math.max(0, 620 - (performance.now() - began))))
      if (shape) {
        st.fit(0)
        shape = st.shape(pitch, n, from) ?? shape
        const top = floor.querySelector('.canvas').getBoundingClientRect().top - page.getBoundingClientRect().top
        await bars.become({ ...shape, y: shape.y + top }, untracked(() => getComputedStyle(document.documentElement).getPropertyValue('--ink2')))
        morphed = true
      }
    }
    loading(false)
    page.classList.remove('taken')
    if (morphed) animate(floor, [{ opacity: 0 }, { opacity: 1 }], 420)
    bars.out()
    setTimeout(() => { morphed = false }, 0)
  }

  return page
}
