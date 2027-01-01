import { h, effect, engine, signal, untracked, animate, motion, still, onCleanup, emitPage, scope } from './core.js'
import { icon, button, slider, menu, popup, closePopups, clamp, prettyKeys, popupOpen, turn, movesWindow, loads } from './kit.js'
import { dispatch, does } from './actions.js'
import { stage, live, addTrack } from './stage.js'
import { side, effectItems } from './side.js'
import { item, isRecording, playButton, bar, PLAY } from './deck.js'
import { pick, secondMic } from './form.js'
import { computerSound } from './slide.js'
import { rain } from './drop.js'
import { drip } from './drip.js'
import { STARTS, startOf } from './starts.js'
import { whole } from './letters.js'
import { stands } from './hush.js'
import { sheetOpen } from './sheets.js'
import { tuning } from './tune.js'
import { keepInView } from './edge.js'

// only a record button, then only the tracks, everything else waits behind the round button

const PROJECT = 'audacity://project'
const RECORD = 'action://record/start', STOP = 'action://record/stop'
const BASE = 200      // the record button is drawn this big and scaled down, so it stays sharp
const DOCKED = 72
const BESIDE = 106    // from its middle to the far side of play

const api = () => engine('api')

// the exe plays the first look, see starter.cpp. once, and at the next start it needs to know where the words stand
let played = false, layout = null
export const firstWords = () => layout?.() ?? null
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

// which one of the two next to each other is open
const shown = signal(null)

// ---- microphone, speakers and how loud both are
function sound() {
  const level = () => item('action://record/level'), master = () => engine('master')
  // the microphone is only told when someone asks, while recording nobody did and the bar stood still
  const opened = signal(false)
  effect(() => level()?.$do('listenMainAudioInput', opened() || isRecording()))
  onCleanup(() => untracked(level)?.$do('listenMainAudioInput', false))
  const b = h('button.btn.quiet.loud', { class: () => shown() === 'sound' ? 'on' : '', 'aria-haspopup': 'dialog', 'aria-expanded': () => String(shown() === 'sound'), 'aria-label': 'Sound', 'data-tip': 'Microphone and speakers', onclick: open }, h('span', 'Sound'),
    h('div.meter', { 'aria-hidden': 'true' }, bar(() => isRecording() ? level()?.leftChannelPressure : Math.max(master()?.leftChannelPressure ?? -60, master()?.rightChannelPressure ?? -60))))

  async function open() {
    const m = engine('audioSetupMenu'), r = untracked(level)
    if (!m) return
    if (!await loads(b, () => m.$call('load'))) return
    const lists = signal(m.items ?? [])
    const of = id => (lists().find(i => i?.id === id)?.subitems ?? []).filter(i => i?.id && (i.checked || !/\(loopback\)/i.test(i.title)))
    // 'Headphones (5- MOMENTUM 4)' is a kind and a name
    const named = i => {
      const same = /^System default: /.test(i.title), all = i.title.replace(/^System default: /, '').replace(/ \(loopback\)$/, '')
      const [, title = all, note = ''] = all.match(/^(.+)\s\((?:\d+- ?)?(.+)\)$/) ?? []
      return { title, note, value: i.id ?? i.value, ...(same ? { item: 'Same as Windows' } : {}) }
    }
    const device = (label, id) => pick(label, () => of(id).map(named), () => of(id).find(i => i.checked)?.id, async v => {
      m.$do('handleMenuItem', v)
      // the device needs a moment to answer
      for (const wait of [60, 400, 900]) { await new Promise(ok => setTimeout(ok, wait)); await m.$call('load'); lists([...(m.items ?? [])]) }
    }, { two: true })
    opened(true)
    const s = scope(() => h('div.pop.ears', { role: 'dialog', 'aria-label': 'Sound' },
      h('div.line', icon('mic', 22), device('Microphone', 'recordingDeviceMenu')),
      h('div.how', h('div.meter', { 'aria-hidden': 'true' }, bar(() => r?.leftChannelPressure, () => r?.leftRecentPeak)),
        r ? slider({ label: 'Microphone loudness', min: -60, max: 0, reset: 0, curve: 1.6, show: v => Math.round((v + 60) / .6) + '%', get: () => r.level, set: v => r.$put('level', v) }) : null),
      h('div.line', icon('mic', 22), secondMic('Add a second microphone', { two: true, show: named, again: lists })),
      h('div.line', icon('sound', 22), device('Speakers', 'playbackDeviceMenu')),
      h('div.how', h('div.meter', { 'aria-hidden': 'true' }, bar(() => Math.max(master()?.leftChannelPressure ?? -60, master()?.rightChannelPressure ?? -60))),
        slider({ label: 'Speaker loudness', min: -60, max: 0, reset: 0, curve: 1.6, show: v => Math.round((v + 60) / .6) + '%', get: () => master()?.level ?? 0, set: v => master()?.$do('volumeLevelChangeRequested', v) })), computerSound()))
    popup(s.value, b, { side: 'end', dispose: s.dispose, onclose: () => { opened(false); shown(null) } })
    shown('sound')
  }
  return b
}

function around(z, at, time, more) {
  const add = { title: 'Add track', enabled: !untracked(isRecording), run: addTrack }
  // the first track is number 0
  if (z.track !== undefined) return menu([{ title: 'Effects', enabled: true, subitems: effectItems(false) }, '-', add, does('Duplicate', 'track-duplicate'), does('Delete track', 'track-delete')], at)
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

function effects() {
  const open = e => { menu(effectItems(), b, { side: 'end', cls: '.fxs', focusFirst: !e?.detail, onclose: () => shown(null) }); shown('effects') }
  const b = h('button.btn.quiet', { class: () => shown() === 'effects' ? 'on' : '', 'aria-haspopup': 'menu', 'aria-expanded': () => String(shown() === 'effects'), onclick: open }, icon('effects'), h('span', 'Effects'))
  // the shortcut for the panel of advanced mode opens this one here, the panel stays how it was
  let was
  effect(() => {
    const s = engine('effectsSection'), on = s?.showEffectsSection
    if (on === undefined || was === undefined || on === was) { was ??= on; return }
    s.$put('showEffectsSection', was)
    untracked(() => shown() === 'effects' ? closePopups() : tracks() > 0 && !isRecording() && open())
  })
  return b
}

export function simplePage() {
  let style = null      // how the start turns into the tracks, see starts.js
  const st = stage({ simple: true, onmenu: around, opens: time => style?.opens?.(time) ?? 1 })
  const bars = rain()
  const up = () => going() || isRecording() || !loading() && inProject() && tracks() > 0

  // ---- the sentence, the record button is its last word
  const slot = h('span.slot'), word = (w, i) => h('span.word', { style: { '--i': i } }, w)
  const say = h('h1.say', { 'aria-label': 'Drop audio in, or press record' }, h('span.row', word('Drop', 0), ' ', word('audio', 1), ' ', word('in,', 2)), h('span.row.low', word('or', 3), ' ', word('press', 4), slot))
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
    effects(),
    sound()))
  const floor = h('div.stage', st.head, st.area, side(true))
  // named after its start from the first picture on, 'let go' showed through for a moment before
  const page = h('main.simple.by-' + untracked(() => startOf(api()?.startAnimation)).value + (untracked(up) ? '.up.lies' : ''), floor, bars.canvas, start, dock, orb)
  // beside the tracks counts too
  floor.addEventListener('contextmenu', e => { if (docked && !e.defaultPrevented && !e.target.closest('.side')) { e.preventDefault(); around({}, { x: e.clientX, y: e.clientY, of: floor }) } })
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
    // w/o the way to the part that can be seen, that one stays on top of everything
    const off = view && fall.contains(el) ? view : { x: 0, y: 0 }
    return { x: (r.left + r.width / 2 - p.left) / k - off.x, y: (r.top + r.height / 2 - p.top) / k - off.y, w: r.width / k }
  }
  function rest({ x, y, s }) {
    orb.style.transform = `translateX(${x}px)`
    fall.style.transform = `translateY(${y}px)`
    spin.style.scale = s
  }
  let view = null, docked = null, morphed = false, filed = false
  const landed = signal(false)
  const parts = {
    page, floor, dock, orb, fall, spin, disc, say, slot, start, area: st.area, head: st.head, hooks: st.hooks, others: [...dock.children].filter(x => x !== home && x !== play.el), landed, place, centre, rest,
    // the sound area is under the round button by now
    lies: on => page.classList.toggle('lies', on)
  }

  let written = ''
  const looks = () => { const c = getComputedStyle(say); return [c.fontFamily, c.fontSize, c.letterSpacing, say.offsetWidth].join() }
  function write() { whole(start.querySelectorAll('.word')); style.write?.(); written = looks() }
  function put() { style.set(docked); landed(docked) }
  // another one was picked, both rest in the same place, so nobody sees it
  function dress(next) {
    style?.stop()
    for (const { value } of STARTS) page.classList.toggle('by-' + value, value === next.value)
    page.classList.remove('hums')
    fall.classList.remove('flies')
    for (const el of [floor, say, start]) for (const n of ['clipPath', 'opacity', 'visibility', 'willChange']) el.style[n] = ''
    style = next.make(parts)
    write()
    if (docked !== null) put()
  }

  function settle(is) {
    const first = docked === null, calm = still.peek(), files = filed || loading.peek(), big = new DOMMatrixReadOnly(getComputedStyle(halo).transform).a
    if (!first && !calm) style.before?.(is)
    docked = is
    page.classList.toggle('up', is)
    floor.inert = dock.inert = !is
    start.inert = is
    view.look(first)
    if (first || calm) { put(); if (!is && !calm) begin(first); return }
    // the ring breathes at rest, it calms down from where it is
    if (is && big > 1) halo.animate([{ scale: big }, { scale: 1 }], { duration: 360, easing: motion.ease })
    // the files took the words along, they stay away until nobody can see them
    page.classList.toggle('emptied', is && files)
    landed(false)
    style.go(is, { morphed, files, pressed: going.peek() })
  }
  // the exe wrote the words while the app was loading and everything is where it ends
  function begin(first) {
    const written = first && !played && untracked(() => api()?.wordsWritten)
    played = true
    if (!written) return style.enter()
    setTimeout(() => style.ready?.(), 600) // so the first press costs nothing
  }
  // where everything stands, for the exe to write it at the next start
  const box = [innerWidth, innerHeight].join()
  layout = () => {
    if (docked !== false || view.x || view.y || popupOpen() || sheetOpen() || box !== [innerWidth, innerHeight].join()) return null
    const y = floor.offsetTop + st.hooks.middle(), { dpr, size, spots, rows, top, W, H } = stands(page, say, y), at = centre(slot)
    const x0 = Math.round((floor.offsetLeft + st.head.offsetWidth + st.hooks.zero) * dpr), x1 = Math.round((floor.offsetLeft + floor.offsetWidth) * dpr)
    return [W, H, top, dpr, size * dpr, y * dpr - top, x0, x1, Math.min(...spots.map(s => s.x)) * dpr, at.x * dpr, at.y * dpr - top, at.w * dpr / 2,
      ...rows.flatMap(r => [r.y * dpr - top, r.end * dpr])].map(v => +v.toFixed(3)).join(' ')
  }
  const ends = []
  onCleanup(() => { layout = null; for (const f of ends) f(); style?.stop() })
  requestAnimationFrame(() => {
    if (!page.isConnected) return
    ends.push(
      effect(() => { const next = startOf(api()?.startAnimation); untracked(() => dress(next)) }),
      effect(() => { const is = up(); if (is !== docked) untracked(() => settle(is)) }),
      effect(() => { if (landed()) page.classList.remove('emptied') }))
    const box = () => page.offsetWidth + ' ' + page.offsetHeight
    let size = box()
    // the window or the font changed, everything is where it ends up at once
    const watch = new ResizeObserver(() => {
      const other = looks() !== written, now = box()
      if (docked === null || !other && now === size) return
      size = now
      if (other) write()
      put()
      view.look(true)
    })
    watch.observe(page); watch.observe(say)
    ends.push(() => watch.disconnect())
  })

  // the window hangs over the edge of the screen, the button stays in the part that can be seen, play goes w/ it
  const heard = signal(false)
  view = keepInView(() => {
    if (docked === null || tuning.peek() || untracked(() => api()?.buttonInView) === false) return null
    const w = page.offsetWidth, h = page.offsetHeight
    // w/o the way the bar may still be moving
    const c = docked ? { x: dock.offsetLeft + dock.offsetWidth / 2, y: dock.offsetTop + dock.offsetHeight / 2, r: DOCKED / 2 } : (c => ({ x: c.x, y: c.y, r: c.w / 2 }))(centre(slot))
    return { x: c.x, y: c.y, w, h, left: c.r, right: docked && heard.peek() ? Math.max(c.r, BESIDE) : c.r, up: c.r, down: c.r }
  }, (x, y) => {
    fall.style.translate = x || y ? `${x.toFixed(3)}px ${y.toFixed(3)}px` : ''
    play.el.style.transform = x || y ? `translate(${x.toFixed(3)}px,${y.toFixed(3)}px)` : ''
  })
  onCleanup(view.stop)
  effect(() => { landed(); heard(); tuning(); api()?.buttonInView; untracked(() => view.look()) })

  // while recording there is only the one button, play comes out of it once there is something to play
  let once = untracked(up)
  effect(() => {
    const on = landed() && !going() && !isRecording() && !loading() && inProject() && (api()?.totalTime ?? 0) > 0
    play.show(on, once)
    heard(on)
    if (landed()) once = false
  })

  // the ring around the button follows the voice
  let loud = 0, beat = 0
  effect(() => {
    if (!isRecording() || beat) return
    const step = () => {
      const on = untracked(isRecording), r = untracked(() => item('action://record/level'))
      const to = on && landed.peek() && !api().$p.recordingPaused ? clamp(((r?.$p.leftChannelPressure ?? -60) + 54) / 54, 0, 1) : 0
      loud += (to - loud) * (to > loud ? .22 : .07)
      halo.style.transform = `scale(${(1 + loud * .62).toFixed(4)})`
      beat = on || loud > .004 ? requestAnimationFrame(step) : 0
    }
    beat = requestAnimationFrame(step)
  })
  onCleanup(() => cancelAnimationFrame(beat))

  // ---- all of it in view after a recording, and when something new ends outside
  let was = false, end = 0
  // the next take may run already, that one has its own view
  const fit = pace => untracked(isRecording) || going.peek() || st.fit(pace)
  effect(() => {
    const on = isRecording(), now = api()?.totalTime ?? 0, n = tracks()
    if (was && !on) setTimeout(() => until(() => landed() || !docked, 1500).then(() => docked && fit(230)), 260)
    else if (!on && n && now > end + .01 && !loading.peek()) requestAnimationFrame(() => st.end() || fit(200))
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
    if (!page.classList.contains('held')) style?.held?.()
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
    filed = true
    page.classList.replace('held', 'taken')
    bars.drop(...spot(e))
    emitPage(untracked(() => api()?.hasProject) ? 'files.drop' : 'files.open', { trackId: -1, time: 0 }, [...e.dataTransfer.files])
    await arrive()
  })

  // waits for the tracks, as long as nothing asks or fails
  async function arrive() {
    const began = performance.now()
    let quiet = began
    // after a box said it doesn't open there's not much to wait for
    let patience = 6000
    const here = await until(() => { if (sheetOpen() || popupOpen()) { quiet = performance.now(); patience = 900 } return inProject() && tracks() > 0 || performance.now() - quiet > patience }, 600000) && untracked(() => inProject() && tracks() > 0)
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
    setTimeout(() => { morphed = filed = false }, 0)
  }

  return page
}
