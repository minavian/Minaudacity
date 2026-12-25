import { h, effect, each, engine, signal, untracked, onCleanup } from './core.js'
import { icon, button, slider, toggle, menu, popup, engineMenu, textField, follow, timeParts, turn, words, timeText, readTime, TIME_FORMATS, clamp, prettyKeys } from './kit.js'
import { action, dispatch } from './actions.js'
import { live } from './stage.js'
import { scope } from './core.js'

export const item = id => engine('transport')?.$rows.map(r => r.item ?? r.itemRole).find(i => i?.id === id)

export const PLAY = 'action://playback/toggle-play-pause', STOP = 'action://playback/stop', RECORD = 'action://record/start'
const START = 'action://playback/rewind-start', END = 'action://playback/rewind-end'

export const isRecording = () => !!engine('playback')?.isRecording
const isPlaying = () => { const p = engine('playback'); return !!p?.isPlaying && !p.isPaused }

function control(id, name, fallback, extra = {}) {
  const b = button(name, fallback, () => { const i = untracked(() => item(id)); i ? i.$do('activate') : dispatch(id) }, {
    on: extra.on ?? (() => item(id)?.checked || item(id)?.selected), enabled: () => item(id)?.enabled !== false, ...extra
  })
  effect(() => {
    const i = item(id)
    if (i?.title) b.dataset.tip = i.title
    const keys = prettyKeys(i?.shortcuts || action(id)?.shortcuts)
    keys ? b.dataset.keys = keys : delete b.dataset.keys
    b.setAttribute('aria-label', b.dataset.tip)
  })
  return b
}

// ---- the big time
function clock() {
  const digits = h('div.digits.num', { role: 'timer', 'aria-label': 'Playback position' })
  const editing = signal(false)
  const time = () => item('playback-time')
  const about = () => { const t = time() ?? engine('selectionStatus'); return t?.$p ?? {} }
  const format = () => time()?.currentFormat ?? engine('selectionStatus')?.currentFormat ?? 5
  let shape = '', cells = [], last = '', shown = [], was = 0

  const draw = () => {
    const api = engine('api')?.$p
    if (!api) return
    const value = live.runs ? live.time : api.playPosition, up = value >= was
    was = value
    const parts = timeParts(value, format(), about())
    const text = parts.map(p => p.join('')).join('|')
    if (text === last) return
    last = text
    const now = parts.map(([d, u]) => d.replace(/\d/g, '0') + u).join('|')
    if (now !== shape) {
      shape = now
      cells = []
      shown = []
      digits.replaceChildren(...parts.flatMap(([d, u]) => [
        ...[...d].map(c => { const el = h(/\d/.test(c) ? 'b' : 's.dot', c); cells.push(el); return el }),
        u ? h('s' + (u === '.' || u === ':' ? '.dot' : ''), u) : null
      ]).filter(Boolean))
      box.classList.toggle('long', now.length > 13)
    }
    let i = 0, lead = true
    for (const [d] of parts) for (const c of d) {
      if (c > '0' && c <= '9') lead = false
      const el = cells[i]
      if (shown[i] !== undefined && shown[i] !== c) el.tagName === 'B' ? turn(el, c, up) : el.textContent = c
      shown[i++] = c
      el.classList.toggle('lead', lead && i < cells.length)
    }
  }
  const box = h('div.clock', {
    onclick(e) { if (!editing.peek() && !e.target.closest('.sub')) editing(true) },
    onwheel(e) { const t = untracked(time); if (t) { t.$put('currentValue', Math.max(0, engine('api').$p.playPosition - Math.sign(e.deltaY) * (e.shiftKey ? 10 : 1))) } }
  }, digits)
  effect(() => {
    if (!editing()) return
    const f = untracked(format), o = about()
    const field = textField(timeText(engine('api').$p.playPosition, f, o), {
      label: 'Go to time',
      onset(v) { const t = readTime(v, f, o); field.remove(); editing(false); if (t !== null) untracked(time)?.$put('currentValue', t) },
      oncancel() { field.remove(); editing(false) }
    })
    box.append(field)
    // right where the digits stand, as large as they are unless it wouldn't fit
    const size = parseFloat(getComputedStyle(digits).fontSize)
    field.style.width = box.clientWidth - 4 + 'px'
    field.style.fontSize = size + 'px'
    field.style.fontSize = Math.floor(size * Math.min(1, (field.clientWidth - 2) / field.scrollWidth)) + 'px'
    field.style.top = digits.offsetTop + (digits.offsetHeight - field.offsetHeight) / 2 + 'px'
  })
  const kind = h('button.field.sub', { 'data-tip': 'Time format', onclick: () => menu(formats(format, i => time()?.$put('currentFormat', i)), kind, { side: 'over' }) }, words(() => TIME_FORMATS[format()]?.name, { order: format, around: () => kind }))
  box.append(kind)
  effect(() => { engine('api')?.playPosition; format(); time()?.tempo; draw() })
  live.fns.add(draw)
  onCleanup(() => live.fns.delete(draw))
  return box
}

const formats = (now, pick) => TIME_FORMATS.map((f, i) => ({ title: f.name, enabled: true, checked: untracked(now) === i, run: () => pick(i) }))

// ---- play turns into pause, both halves move
const SHAPES = {
  play: ['M6.500 4.200 L11 7 L11 13 L6.500 15.800 Z', 'M11 7 L15.800 10 L15.800 10 L11 13 Z'],
  pause: ['M5.500 4.500 L8.500 4.500 L8.500 15.500 L5.500 15.500 Z', 'M11.500 4.500 L14.500 4.500 L14.500 15.500 L11.500 15.500 Z']
}
export function playGlyph(goes) {
  const glyph = icon('dot', 26)
  glyph.innerHTML = '<path/><path/>'
  glyph.style.cssText = 'fill:currentColor;stroke-width:1.300'
  effect(() => {
    const going = goes()
    SHAPES[going ? 'pause' : 'play'].forEach((d, i) => { glyph.children[i].style.d = `path("${d}")` })
  })
  return glyph
}
// alone it only plays, a recording has its own button
export function playButton(extra = {}, alone = false) {
  const goes = () => isPlaying() || !alone && isRecording() && !engine('api')?.recordingPaused
  return h('button.play', {
    'data-tip': () => goes() ? 'Pause' : isRecording() ? 'Keep recording' : 'Play', 'data-keys': () => prettyKeys(item(PLAY)?.shortcuts) || 'Space', 'aria-label': 'Play or pause',
    class: () => goes() ? 'going' : '', disabled: () => item(PLAY)?.enabled === false,
    onclick: () => dispatch(isRecording() ? 'action://record/pause' : PLAY), ...extra
  }, playGlyph(goes))
}

// ---- snapping
function snap() {
  const it = () => item('snap')
  const b = button('snap', 'Snap', () => {
    const s = untracked(it)
    menu([
      { title: 'Snap', enabled: true, checked: !!s.isSnapEnabled, run: () => s.$put('isSnapEnabled', !s.isSnapEnabled) }, '-',
      ...(s.availableSnapTypes ?? [])
    ], b, { side: 'middle', pick: i => s.$do('handleMenuItem', i.id) })
  }, { on: () => it()?.isSnapEnabled })
  effect(() => { b.dataset.tip = 'Snap: ' + (it()?.isSnapEnabled ? it().currentValue : 'off') })
  return b
}

// ---- record level and input
export const db = v => v <= -60 ? '−∞' : (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(1) + ' dB'
function input() {
  const it = () => item('action://record/level')
  const b = button('mic', 'Record level', () => {
    const r = untracked(it)
    if (!r) return
    r.$do('listenMainAudioInput', true)
    const s = scope(() => h('div.pop', { style: { width: '290px' }, role: 'dialog', 'aria-label': 'Record level' },
      h('h3', 'Record level'),
      h('div.row', slider({ label: 'Record level', min: -60, max: 0, reset: 0, curve: 1.6, show: db, get: () => r.level, set: v => r.$put('level', v) }), h('span.num', { style: { width: '64px', textAlign: 'right' } }, () => db(r.level))),
      h('div.meter', { style: { width: '100%', marginBottom: '10px' } }, bar(() => r.leftChannelPressure, () => r.leftRecentPeak), follow(h('i', { style: () => ({ display: r.recordingChannelsCount > 1 ? '' : 'none' }) }), () => unit(r.rightChannelPressure))),
      h('div.row', h('span', 'Show level while not recording'), toggle('Show level while not recording', () => r.isMicMeteringOn, v => r.$put('isMicMeteringOn', v))),
      h('div.row', h('span', 'Hear the input'), toggle('Hear the input', () => r.isInputMonitoringOn, v => r.$put('isInputMonitoringOn', v)))))
    popup(s.value, b, { side: 'middle', dispose: s.dispose, onclose: () => r.$do('listenMainAudioInput', false) })
  })
  return b
}

const unit = v => clamp(((v ?? -60) + 60) / 60, 0, 1)
export function bar(level, peak) {
  return follow(h('i', { style: () => { const p = peak?.(); return { '--p': unit(p), '--po': p > -59 && p < 0 ? .9 : 0 } }, class: () => level() >= -.1 ? 'hot' : '' }), () => unit(level()))
}

// ---- anything the person has added that has no place of its own
const PLACED = new Set([PLAY, STOP, RECORD, START, END, 'toggle-loop-region', 'playback-time', 'snap', 'action://record/level', 'action://playback/level', 'playback-bpm', 'playback-time-signature'])
const LOOKS = { 'split-tool': 'split', 'clip-gain': 'gain', 'action://trackedit/global-view-spectrogram': 'spectral', 'zoom-in': 'zoomIn', 'zoom-out': 'zoomOut', metronome: 'metronome', 'clear-loop-region': 'close' }

function tools() {
  const box = h('div.tools')
  // what doesn't fit waits behind the dots
  let hidden = []
  const more = button('more', 'More tools', () => menu([
    ...hidden.map(id => untracked(() => item(id))).filter(Boolean), '-',
    { title: 'Choose tools', enabled: true, run: () => choose(more) }
  ], more, { side: 'middle', pick: i => i.$do('activate') }), { cls: '.quiet' })
  const wrap = h('div.toolbox', box, more)
  const fit = () => {
    const kids = [...box.children]
    for (const k of kids) k.style.display = ''
    let room = wrap.clientWidth - more.offsetWidth - 18
    hidden = []
    for (const k of kids) {
      room -= k.offsetWidth + 2
      if (room < 0 && k.dataset.id) { k.style.display = 'none'; hidden.push(k.dataset.id) }
    }
  }
  const watch = new ResizeObserver(fit), changes = new MutationObserver(fit)
  watch.observe(wrap)
  changes.observe(box, { childList: true })
  onCleanup(() => { watch.disconnect(); changes.disconnect() })
  each(box, () => (engine('transport')?.$rows ?? []).map(r => r.item ?? r.itemRole).filter(i => i && i.type !== 1 && !PLACED.has(i.id)), i => i.id, i => {
    const id = untracked(() => i.id), title = untracked(() => i.title)
    const b = LOOKS[id] ? control(id, LOOKS[id], title) : control(id, null, title, { text: true, cls: '.quiet.small' })
    b.dataset.id = id
    return b
  }, { y: 0, x: 8 })
  return wrap
}

const ALWAYS = new Set([PLAY, 'playback-time', 'playback-bpm', 'playback-time-signature'])
let choosing = false
function choose(at) {
  choosing = true
  const s = scope(() => {
    const list = h('div.picks')
    effect(() => list.replaceChildren(...(engine('transportSetup')?.$rows ?? []).map(r => r.item).filter(i => i?.$p.code && !ALWAYS.has(i.$p.code)).map(i =>
      h('button.tick', { role: 'checkbox', 'aria-checked': () => String(!!i.checked), onclick: () => i.$put('checked', !i.$p.checked) }, icon('check', 14), h('span', () => i.title)))))
    return h('div.pop', { role: 'dialog', 'aria-label': 'Choose tools' }, h('h3', 'Choose tools'), list)
  })
  popup(s.value, at, { side: 'middle', dispose: s.dispose, onclose: () => { choosing = false } })
}
// goes by what was chosen, the meter isn't in the toolbar list when it has its own place
const shown = (id, el) => { effect(() => { const i = (engine('transportSetup')?.$rows ?? []).find(r => r.item?.$p.code === id)?.item; el.style.display = i && !i.checked ? 'none' : '' }); return el }

// ---- numbers of the project and the selection
function facts() {
  const s = () => engine('selectionStatus')
  const api = () => engine('api')
  const editing = signal(null)
  const field = (key, label, text, set, tip, cls = '', full = text) => {
    const box = h('span' + cls)
    effect(() => {
      if (editing() === key) {
        const f = textField(untracked(full), { cls: '.edit.num', label: tip, onset(v) { editing(null); set(v) }, oncancel: () => editing(null) })
        return box.replaceChildren(f)
      }
      const b = h('button.field.num', { 'data-tip': tip, onclick: () => editing(key) }, label ? h('em', label) : null, h('span', text))
      box.replaceChildren(b)
    })
    return box
  }
  const t = v => timeText(v, s()?.currentFormat ?? 5, s()?.$p ?? {})
  const read = v => readTime(v, s().currentFormat, s().$p)
  // empty hours and minutes only take room
  const brief = v => t(v).replace(/^(?:0+\s?(?:h|m|:)\s?)+/, '').replace(/^0+(?=\d)/, '')
  const picked = () => (s()?.endTime ?? 0) > (s()?.startTime ?? 0)
  const signature = h('button.field.num.wide', {
    'data-tip': 'Time signature', onclick: () => menu([[2, 4], [3, 4], [4, 4], [5, 4], [6, 4], [7, 4], [3, 8], [5, 8], [6, 8], [7, 8], [9, 8], [12, 8]].map(([u, l]) => ({
      title: `${u}/${l}`, enabled: true, checked: api().$p.beatsUpper === u && api().$p.beatsLower === l, run: () => api().$do('setTimeSignature', u, l)
    })), signature, { side: 'over' })
  }, words(() => `${api()?.beatsUpper ?? 4}/${api()?.beatsLower ?? 4}`, { around: () => signature }))
  return h('div.facts', { class: () => picked() ? 'picked' : '' },
    h('div.range', { style: () => ({ display: picked() ? '' : 'none' }) },
      field('from', '', () => brief(s()?.startTime), v => { const n = read(v); if (n !== null) s().$put('startTime', n) }, 'Selection start', '', () => t(s()?.startTime)),
      icon('right', 12),
      field('to', '', () => brief(s()?.endTime), v => { const n = read(v); if (n !== null) s().$put('endTime', n) }, 'Selection end', '', () => t(s()?.endTime)),
      h('strong.num', { 'data-tip': 'Selection length' }, () => brief((s()?.endTime ?? 0) - (s()?.startTime ?? 0)))),
    field('tempo', '', () => `${+(api()?.tempo ?? 120).toFixed(2)} bpm`, v => { const n = parseFloat(v); if (n > 0) api().$do('setTempo', n) }, 'Tempo', '.wide'),
    signature)
}

export function deck() {
  // another workspace brings its own choice
  effect(() => { engine('transport')?.$rows.length; if (!choosing) engine('transportSetup')?.$do('load') })
  const master = () => engine('master')
  const setup = button('output', 'Audio setup', () => engineMenu('audioSetupMenu', setup, null, { side: 'end' }))
  const loop = control('toggle-loop-region', 'loop', 'Loop', { on: () => engine('playRegion')?.active })
  const rec = h('button.btn.icon-only.rec', {
    'data-tip': () => isRecording() ? 'Stop recording' : 'Record', 'data-keys': () => prettyKeys(item(RECORD)?.shortcuts) || 'R', 'aria-label': 'Record',
    class: () => isRecording() ? 'going' : '', disabled: () => item(RECORD)?.enabled === false,
    onclick: () => dispatch(untracked(isRecording) ? 'action://record/stop' : RECORD)
  }, h('span.dot'))
  const level = () => master()?.level ?? 0
  return h('footer.deck',
    clock(),
    h('div.keys', shown(START, control(START, 'start', 'To the start')), shown(STOP, control(STOP, 'stop', 'Stop', { on: () => false })), playButton(), shown(RECORD, rec), shown(END, control(END, 'end', 'To the end')), shown('toggle-loop-region', loop)),
    tools(),
    h('div.out',
      facts(),
      h('div', { style: { display: 'flex' } }, shown('action://record/level', input()), shown('snap', snap()), setup),
      shown('action://playback/level', h('div.volume', { 'data-tip': 'Playback level' }, slider({ label: 'Playback level', min: -60, max: 0, reset: 0, curve: 1.6, show: db, get: level, set: v => master()?.$do('volumeLevelChangeRequested', v) }), h('span.num', () => db(level())))),
      shown('action://playback/level', h('div.meter', { 'aria-hidden': 'true' }, bar(() => master()?.leftChannelPressure, () => master()?.leftChannelRMS), bar(() => master()?.rightChannelPressure, () => master()?.rightChannelRMS)))))
}
