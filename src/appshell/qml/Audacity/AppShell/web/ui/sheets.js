import { h, effect, scope, engine, signal, untracked, animate, motion, emitPage, onCleanup, still } from './core.js'
import { dispatch } from './actions.js'
import { icon, button, glide, slider, timeText, readTime, menu, levelOf, closePopups, clamp, roll, bloom, fold, movesWindow, stir, goes, whole, FAINT, snug } from './kit.js'
import { row, switchRow, number, text, choices, cards, picture, pick, part, path, segments, leaving } from './form.js'
import { preferences, CLIPS, FFMPEG, site } from './prefs.js'
import { VERSION, named, asksFor } from './update.js'
import { mina, logo } from './mina.js'
import { history } from './history.js'

// short questions take the place of the deck, long forms come in as a page

const BUTTONS = {
  1: ['OK', 1], 2: ['Continue', 1], 3: ['Restore defaults'], 4: ['Reset'], 5: ['Apply', 1], 6: ['Help'], 7: ['Discard'], 8: ['Cancel', -1], 9: ['Close', -1], 10: ['Ignore'], 11: ['Retry', 1],
  12: ['Abort', -1], 13: ['No to all'], 14: ['No', -1], 15: ['Yes to all'], 16: ['Yes', 1], 17: ['Open', 1], 18: ['Don’t save'], 19: ['Save all'], 20: ['Save', 1], 21: ['Next', 1], 22: ['Back'], 23: ['Select', 1], 24: ['Clear'], 25: ['Done', 1]
}

const act = (label, run, { main = false, enabled, side = false } = {}) => h('button.btn' + (main ? '.solid' : '.line') + (side ? '.aside' : ''), { onclick: run, disabled: () => enabled ? !enabled() : false, 'data-main': main || null }, h('span', label))

function ask({ title, about, body, actions, role = 'dialog', wide = false }) {
  return h('section.ask' + (wide ? '.wide' : ''), { role, 'aria-modal': 'true', 'aria-label': title || 'Question', tabindex: -1 },
    h('div.words', title ? h('h2', title) : null, about ?? null), body ? h('div.body', body) : null, h('div.acts', actions))
}

export function page({ title, side, body, actions, cls = '' }) {
  return h('section.sheet' + cls, { role: 'dialog', 'aria-modal': 'true', 'aria-label': title, tabindex: -1 },
    h('div.aside', h('h1', title), side ?? null, h('div.acts', actions)), h('div.body', body))
}

// text from the engine can carry simple tags, only these get through
const ALLOWED = new Set(['B', 'I', 'EM', 'STRONG', 'BR', 'P', 'UL', 'OL', 'LI', 'A', 'SPAN', 'H1', 'H2', 'H3', 'H4', 'DIV', 'CODE'])
export function rich(source, onlink) {
  const doc = new DOMParser().parseFromString(String(source ?? '').replace(/\n(?![^<]*>)/g, '<br>'), 'text/html')
  const copy = node => {
    if (node.nodeType === 3) return document.createTextNode(node.data)
    if (node.nodeType !== 1 || ['SCRIPT', 'STYLE'].includes(node.tagName)) return null
    const el = ALLOWED.has(node.tagName) ? document.createElement(node.tagName === 'A' ? 'button' : node.tagName) : document.createElement('span')
    if (node.tagName === 'A') { const to = node.getAttribute('href') ?? ''; el.className = 'link'; el.onclick = () => (onlink ?? (u => emitPage('url.open', u)))(to) }
    for (const c of node.childNodes) { const x = copy(c); if (x) el.append(x) }
    return el
  }
  return h('div.rich', [...doc.body.childNodes].map(copy).filter(Boolean))
}
const plain = t => h('div.rich', String(t ?? '').split('\n').flatMap((l, i) => i ? [h('br'), l] : [l]))

// ---- one maker per dialog the engine asks for

// the same questions in words anybody knows
const PLAIN = { 'Mix down to mono': ['Fit it into this track?', 'Left and right become one sound, the same in both ears.'] }

// leaving w/ something unsaved, this one comes out of the round button and stands in the middle
const parting = p => !!(p.buttons?.includes(18) || p.customButtons?.some(b => b.buttonId === 18))

function message({ params: p, answer }) {
  if (parting(p)) p = { ...p, contentTitle: asksFor() ? 'Save before updating?' : 'Save before closing?', text: 'What isn’t saved is gone for good.', textFormat: 0 }
  const easy = untracked(() => engine('api')?.simple) && PLAIN[p.contentTitle || p.dialogTitle]
  if (easy) p = { ...p, contentTitle: easy[0], text: easy[1], textFormat: 0 }
  const again = signal(true)
  const say = id => answer({ buttonId: id, showAgain: again.peek() })
  const custom = p.customButtons ?? []
  const list = custom.length
    ? custom.map(b => ({ id: b.buttonId, label: b.text, main: b.buttonId === p.defaultButtonId || (!p.defaultButtonId && b.isAccent), side: b.isLeftSide }))
    : (p.buttons ?? [1]).map(id => ({ id, label: BUTTONS[id]?.[0] ?? 'OK', main: id === p.defaultButtonId || (!p.defaultButtonId && BUTTONS[id]?.[1] > 0) }))
  if (!list.some(b => b.main)) list.at(-1).main = true
  // the answer you most likely want is always the last one
  list.sort((a, b) => a.main - b.main)
  const more = signal(false)
  const el = ask({
    title: p.contentTitle || p.dialogTitle, role: 'alertdialog', wide: String(p.text ?? '').length > 260,
    about: [p.text ? (p.textFormat === 0 ? plain(p.text) : rich(p.text)) : null,
      p.withDontShowAgainCheckBox ? h('button.tick', { role: 'checkbox', 'aria-checked': () => String(!again()), onclick: () => again(!again.peek()) }, icon('check', 14), h('span', 'Don’t show this message again')) : null,
      p.detailedText ? h('pre.details', { style: () => ({ display: more() ? '' : 'none' }) }, p.detailedText) : null],
    actions: [p.detailedText ? h('button.btn.line.aside', { onclick: () => more(!more.peek()) }, h('span', () => more() ? 'Hide details' : 'Show details')) : null,
      ...list.map(b => act(b.label, () => say(b.id), { main: b.main, side: b.side }))]
  })
  el.classList.toggle('bad', p.type === 'ERROR')
  if (parting(p)) el.classList.add('mid')
  const no = list.find(b => [8, 9, 12, 14].includes(b.id)) ?? (list.length === 1 ? list[0] : null)
  el.$cancel = () => no && say(no.id)
  return el
}

// closing from inside of a page. the project, the new settings or both, whatever is there, and one tap is the answer
function keeping({ params: { project, settings }, answer, reject }) {
  const say = (p, s) => () => answer({ project: p, settings: s })
  const head = (title, about) => h('div.words', h('h2', title), h('div.rich', about))
  let el
  if (project && settings) {
    const one = (title, note, p, s, main = false) => h('button.answer' + (main ? '.main' : ''), { onclick: say(p, s), 'data-main': main || null }, h('span', title), h('small', note))
    const list = h('div.choose', one('Save both', 'The project and the settings', true, true, true),
      one('Only the project', 'The settings go back to how they were', true, false),
      one('Only the settings', 'What’s new in the project is gone for good', false, true),
      one('Save nothing', 'What’s new in both is gone for good', false, false))
    glide(list, '.answer:not(.main)')
    el = h('section.ask.mid.keep', { role: 'alertdialog', 'aria-modal': 'true', 'aria-label': 'Save before closing?', tabindex: -1 },
      head('Save before closing?', 'Your project and your new settings aren’t saved yet.'), list, button('close', 'Don’t close', reject, { cls: '.quiet.shut', size: 18 }))
  } else {
    el = ask({ title: project ? 'Save before closing?' : 'Save your settings?', role: 'alertdialog', about: plain(project ? 'What isn’t saved is gone for good.' : 'You changed something and didn’t save it yet.'),
      actions: [act('Don’t save', say(false, false)), act('Cancel', reject), act('Save', say(project, settings), { main: true })] })
    el.classList.add('mid')
  }
  el.$cancel = reject
  return el
}

function progress({ params: p, model, reject }) {
  const m = () => model.progress
  const part = () => { const to = m()?.to || 0; return to ? clamp((m().value - m().from) / (to - m().from), 0, 1) : 0 }
  const el = ask({
    title: p.title || 'Working', role: 'status',
    about: h('div.rich', () => m()?.statusMessage || ''),
    body: [h('strong.big.num', () => Math.round(part() * 100) + '%')],
    actions: [act('Cancel', () => { m().$do('cancel'); reject() })]
  })
  el.append(h('div.run', { style: () => ({ '--p': part() }) }))
  el.$cancel = () => {}
  el.$busy = true
  return el
}

const units = () => engine('selectionStatus')?.$p ?? { sampleRate: 44100, tempo: 120, upperTimeSignature: 4, lowerTimeSignature: 4 }
const format = () => engine('selectionStatus')?.currentFormat ?? 5
function timeField(label, value, onset) {
  const show = () => timeText(value(), format(), units())
  const input = h('input.text.num', {
    'aria-label': label, spellcheck: false,
    onfocus() { input.select() },
    onblur() { if (leaving(input)) return; const t = readTime(input.value, untracked(format), untracked(units)); if (t !== null) { value(Math.max(0, t)); onset?.(value.peek()) } input.value = untracked(show) },
    onkeydown(e) { if (e.key === 'Enter') input.blur() }
  })
  effect(() => { const s = show(); if (document.activeElement !== input) input.value = s })
  return h('label.stack', h('span', label), input)
}

function rate({ params: p, answer, reject }) {
  const v = signal(p.rate || 44100)
  return ask({
    title: 'Sample rate',
    body: h('label.stack', h('span', 'Samples per second'), h('div.both', number('Sample rate', v, v, { min: 1, max: 768000, step: 100, unit: 'Hz' }),
      p.availableRates?.length ? pick('Common rates', () => p.availableRates.map(r => ({ title: r.toLocaleString('en-US'), value: r })), v, v) : null)),
    actions: [act('Cancel', reject), act('Set rate', () => answer(v.peek()), { main: true })]
  })
}

function moment({ answer, reject }) {
  const v = signal(engine('api')?.$p.playPosition ?? 0)
  return ask({ title: 'Go to', body: timeField('Position', v), actions: [act('Cancel', reject), act('Go', () => answer(v.peek()), { main: true })] })
}

function looping({ params: p, answer, reject }) {
  const play = () => engine('playRegionController')
  const from = signal(p.start ?? 0), to = signal(p.end ?? 0)
  play()?.$do('beginPreview')
  effect(() => play()?.$do('setPreviewStartTime', from()))
  effect(() => play()?.$do('setPreviewEndTime', to()))
  const over = then => () => { play()?.$do('endPreview'); then() }
  const el = ask({
    title: 'Loop region', body: h('div.both', timeField('In', from), timeField('Out', to)),
    actions: [act('Cancel', over(reject)), act('Set loop', over(() => answer({ start: from.peek(), end: to.peek() })), { main: true })]
  })
  el.$cancel = over(reject)
  return el
}

function presetName({ answer, reject }) {
  const v = signal('')
  const wrong = () => /[/\\]/.test(v())
  const good = () => v().trim() && !wrong()
  const done = () => untracked(good) && answer(v.peek().trim())
  return ask({
    title: 'Save preset', about: h('p.warn', { style: () => ({ visibility: wrong() ? 'visible' : 'hidden' }) }, 'A preset name can’t have / or \\ in it.'),
    body: text('Preset name', v, v, { hint: 'Preset name', live: true, onenter: done }),
    actions: [act('Cancel', reject), act('Save preset', done, { main: true, enabled: good })]
  })
}

function newLabels({ model, answer, reject }) {
  const v = signal('')
  const done = async () => { if (!v.peek().trim()) return; const id = await model.labels.$call('createLabelTrack', v.peek().trim()); answer(id) }
  return ask({
    title: 'New label track', body: text('Label track name', v, v, { hint: 'Name', live: true, onenter: done }),
    actions: [act('Cancel', reject), act('Add track', done, { main: true, enabled: () => v().trim() })]
  })
}

function newWorkspace({ params: p, answer, reject }) {
  const taken = String(p.workspaceNames ?? '').split(',')
  const v = signal('New')
  const wrong = () => taken.includes(v().trim()) || /[\\/:*?"<>|]/.test(v())
  const done = () => { const n = v.peek().trim(); if (n && !untracked(wrong)) answer({ name: n }) }
  return ask({
    title: 'New workspace', about: h('p.warn', { style: () => ({ visibility: wrong() ? 'visible' : 'hidden' }) }, 'That name is taken, or has signs a file name can’t have.'),
    body: text('Workspace name', v, v, { hint: 'Name', live: true, onenter: done }),
    actions: [act('Cancel', reject), act('Create', done, { main: true, enabled: () => v().trim() && !wrong() })]
  })
}

export const DELETE = [{ title: 'Leave a gap', value: 1, picture: 'leave' }, { title: 'Close the gap', value: 0, picture: 'close' }]
export const CLOSE_GAP = [{ title: 'Only the selected clip moves back', value: 0 }, { title: 'All clips on the same track move back', value: 1 }, { title: 'All clips on all tracks move back', value: 2 }]

function deleting({ params: p, answer }) {
  const how = signal(p.deleteBehavior ?? 1), gap = signal(p.closeGapBehavior ?? 0)
  const el = ask({
    title: 'When you delete part of a clip', wide: true,
    about: h('div.rich', 'You can change this later in Preferences, under Editing.'),
    body: [cards('Delete behavior', DELETE, how, how), h('div.reveal', { class: () => how() === 0 ? 'open' : '' }, h('div', choices('Closing the gap', CLOSE_GAP, gap, gap)))],
    actions: [act('Use this', () => answer({ deleteBehavior: how.peek(), closeGapBehavior: gap.peek() }), { main: true })]
  })
  el.$cancel = null
  return el
}

function deletingDone({ answer, close }) {
  return ask({
    title: 'Delete is set up',
    about: h('div.rich', 'Change it any time in ', h('button.link', { onclick: () => answer('editing-preferences') }, 'Preferences'), '. Other ways to delete have their own keys, see ', h('button.link', { onclick: () => answer('shortcuts-preferences') }, 'Shortcuts'), '.'),
    actions: [act('OK', close, { main: true })]
  })
}

function missing({ params: p, accept }) {
  return ask({
    title: 'Some plugins are missing', wide: true, about: h('div.rich', 'This project uses plugins that weren’t found on this computer.'),
    body: h('ul.found', (p.missingPlugins ?? []).map(x => h('li', h('strong', x.name), h('span', x.vendor || 'Unknown vendor'), h('small.pickable', x.path)))),
    actions: [act('OK', accept, { main: true })]
  })
}

function where({ params: p, answer, reject }) {
  const out = p.purpose === 'export'
  const again = signal(p.askAgain !== false)
  const go = to => () => answer({ askAgain: again.peek(), locationType: to })
  return ask({
    title: out ? 'Where should it go?' : 'Where should it be kept?',
    about: [h('div.rich', out ? 'Sharing uploads the audio to audio.com and gives you a link.' : 'The cloud keeps a private copy on audio.com that you can open from any device.'),
      h('button.tick', { role: 'checkbox', 'aria-checked': () => String(!again()), onclick: () => again(!again.peek()) }, icon('check', 14), h('span', 'Remember my choice'))],
    actions: [act('Cancel', reject), act(out ? 'Share to audio.com' : 'Save to the cloud', go(2)), act('This computer', go(1), { main: true })]
  })
}

function pitch({ model, accept }) {
  const c = () => model.clip
  const set = v => c().$put('pitch', clamp(Math.round(v), -1200, 1200))
  return ask({
    title: 'Pitch and speed', wide: true, about: h('div.rich', () => c()?.clipTitle ?? ''),
    body: h('div.both',
      h('label.stack', h('span', 'Semitones'), number('Semitones', () => Math.trunc((c()?.pitch ?? 0) / 100), v => set(v * 100 + c().$p.pitch % 100), { min: -12, max: 12 })),
      h('label.stack', h('span', 'Cents'), number('Cents', () => (c()?.pitch ?? 0) % 100, v => set(Math.trunc(c().$p.pitch / 100) * 100 + v), { min: -100, max: 100 })),
      h('label.stack', h('span', 'Speed'), number('Speed', () => c()?.speedPercentage ?? 100, v => c().$put('speedPercentage', v), { min: 1, max: 1000, digits: 3, unit: '%', enabled: () => c()?.canChangeSpeed !== false })),
      h('button.tick', { role: 'checkbox', 'aria-checked': () => String(!!c()?.optimizeForVoice), onclick: () => c().$put('optimizeForVoice', !c().$p.optimizeForVoice) }, icon('check', 14), h('span', 'Optimize for voice'))),
    actions: [act('Done', accept, { main: true })]
  })
}

// ---- export
const CHANNELS = [{ title: 'Mono', value: 1 }, { title: 'Stereo', value: 2 }, { title: 'Custom', value: 3 }]
function exportParts(model) {
  const m = () => model.main
  const split = () => m()?.separateFilesExport
  const options = h('div.dynamic')
  // a row that is still there w/ the next format stays the same one, only its words change
  const kind = o => o.type === 0 || o.type === 3 ? o.type + '' : [o.type, o.title, o.min, o.max].join()
  const make = (first, i) => {
    const now = signal(first), at = signal(i), o = k => now()?.[k], title = () => o('title')
    const set = v => engine('api').$do('setRow', model.options, at.peek(), 'value', v), get = () => o('value'), on = () => !o('readOnly')
    const s = scope(() => first.type === 0 ? row(title, optionPick(o, set, on))
      : first.type === 1 ? switchRow(first.title, () => !!get(), set)
        : first.type === 2 ? row(first.title, first.max - first.min < 20 ? h('div.both.slide', slider({ label: first.title, min: first.min, max: first.max, get, set, done: set }), h('span.num', () => String(get())))
          : number(first.title, get, set, { min: first.min, max: first.max, enabled: on }))
          : row(title, h('span', () => String(get() ?? ''))))
    return { el: s.value, dispose: s.dispose, now, at, kind: kind(first) }
  }
  let shown = []
  effect(() => {
    const list = m()?.customFFmpegOptionsVisible ? [] : (model.options?.$rows ?? []).map((o, i) => ({ o, i })).filter(x => !x.o.hidden)
    untracked(() => {
      const free = new Set(shown), next = list.map(({ o }) => { const s = [...free].find(s => s.kind === kind(o) && s.now.peek().title === o.title); free.delete(s); return s })
      list.forEach(({ o }, n) => { if (!next[n]) { const s = [...free].find(s => s.kind === kind(o)); free.delete(s); next[n] = s } })
      const same = !free.size && next.length === shown.length && next.every((s, n) => s === shown[n])
      const put = look => {
        for (const s of free) { s.dispose(); goes(s.el, look, () => s.el.remove()) }
        list.forEach(({ o, i }, n) => {
          const s = next[n] ??= make(o, i)
          s.now(o); s.at(i)
          let before = n ? next[n - 1].el.nextSibling : options.firstChild
          while (before?.$ghost) before = before.nextSibling
          if (s.el !== before) options.insertBefore(s.el, before)
        })
      }
      same ? put(null) : stir(options, put)
      shown = next
    })
  })
  onCleanup(() => { for (const s of shown) s.dispose() })
  // after an export it says 44100 Hz (custom) for one that is in the list
  const hertz = () => { const all = m()?.exportSampleRateList ?? [], r = m()?.exportSampleRate; return all.includes(r) ? r : all.find(x => parseInt(x) === parseInt(r)) ?? r }
  const sound = () => part('Sound',
    row('Channels', segments('Channels', CHANNELS, () => m()?.exportChannelsType, v => m().$do('setExportChannelsType', v), { enabled: v => { const n = m()?.maxExportChannels ?? 0; return v === 3 ? n > 2 && !split() : n >= v } })),
    row('Channel mapping', h('button.btn.line', { onclick: () => m().$do('openCustomMappingDialog') }, 'Edit mapping'), { when: () => m()?.exportChannelsType === 3 }),
    row('Sample rate', pick('Sample rate', () => m()?.exportSampleRateList, hertz, v => m().$do('setExportSampleRate', v))),
    options,
    row('FFmpeg format', h('div.both', h('span.sample', () => [model.ffmpeg?.ffmpegFormat, model.ffmpeg?.ffmpegCodec].filter(Boolean).join(', ')), h('button.btn.line', { onclick: () => m().$do('openCustomFFmpegDialog') }, 'Edit options')), { when: () => m()?.customFFmpegOptionsVisible }),
    row('', h('span.sample', 'The real bit rate may vary'), { when: () => m()?.oggFormatOptionsVisible }))
  const edges = () => part('Edges',
    switchRow('Trim blank space before the first clip', () => m()?.trimBlankSpace, v => m().$put('trimBlankSpace', v), { when: () => m()?.trimBlankSpaceEnabled }),
    switchRow('Include audio before the first label', () => m()?.includeAudioBeforeFirstLabel, v => m().$put('includeAudioBeforeFirstLabel', v), { when: () => m()?.separateFilesByLabels }))
  // no folder till somebody picks one, the app never picks it by itself
  const busy = { with: null }
  const choose = async () => {
    busy.with = model.files.$call('selectAny')
    const f = await busy.with
    if (f) m().$do('setFileDialogPath', f)
    busy.with = null
    return !!f
  }
  const placed = async () => !!untracked(() => m()?.directoryPath) || choose()
  return { model, m, split, sound, edges, busy, choose, placed }
}

// there is a file w/ that name already, the question comes out of the button that was pressed, the name can still be changed
function taken(from, { count, of, newName, number }, byKey) {
  return new Promise(done => {
    const many = of > 1, [, start, end] = newName?.match(/^(.*\S)( \d+(?:\.[^.]*)?)$/) ?? []
    const title = !many ? 'This file already exists' : count === of ? 'These files already exist' : count === 1 ? 'One of the files already exists' : count + ' of the files already exist'
    // the number is what matters, a long name gets cut before it
    const name = many ? `All of them get a ${number} at the end` : h('span.cut', h('span', start ?? newName), h('span', end ?? ''))
    from.dataset.asks = ''
    const { el } = menu([{ node: h('h3', title) },
      { title: 'Overwrite', note: many ? 'The old files are gone for good' : 'The old one is gone for good', run: () => done('old') },
      { title: many ? 'New files' : 'New file', note: name, run: () => done('new') }
    ], from, { side: 'end', level: levelOf(from), cls: '.taken', keep: true, asks: true, onclose: () => queueMicrotask(() => done(null)) })
    el.setAttribute('aria-label', title)
    const long = el.querySelector('.cut > span')
    if (long) long.classList.toggle('long', long.scrollWidth > long.clientWidth)
    if (byKey) el.querySelector('.item:last-child').focus({ preventScroll: true })
  })
}

// exports, or doesn't when the name is changed first
async function exportTo(main, from, e, before) {
  if (!await main.$call('verifyExportPossible')) return true
  const there = await main.$call('takenFiles')
  const how = there?.count ? await taken(from, there, !(e?.detail > 0)) : 'free'
  if (!how) return false
  before?.()
  main.$do('apply')
  await (how === 'free' ? main.$call('exportData') : main.$call('exportAnyway', how === 'new'))
  return true
}

// a few formats are written by ffmpeg, not everybody has it. the button says so and brings you to it.
// at the end of its row it grows to the left, the letters stay where they are
function exportAct({ model, m }, go, end = false) {
  const lacks = () => /ffmpeg/i.test(m()?.currentFormat ?? '') && !model.ffmpeg?.ffmpegLibraryPath, says = () => lacks() ? 'Needs FFmpeg' : 'Export'
  const run = e => untracked(lacks) ? site(FFMPEG) : go(e)
  let el, word, from = 0, had = 0, grows = null
  effect(() => { says(); if (el) { from = parseFloat(getComputedStyle(el).width); had = word.offsetWidth } })
  word = roll(says, () => +lacks())
  el = act(word, run, { main: true })
  el.classList.add('says')
  el.classList.toggle('end', end)
  effect(() => {
    el.setAttribute('aria-label', says())
    // switched again on its way, it measured itself mid-air, saw no change and jumped at the end
    grows?.cancel()
    const to = parseFloat(getComputedStyle(el).width), by = word.offsetWidth - had
    if (!(from > 0) || !(to > 0) || !by && Math.abs(to - from) < .5) return
    let i = 0
    for (const b of word.querySelectorAll('[data-gone]')) {
      if (end) b.style.left = parseFloat(b.style.left) + by + 'px'
      if (b.$fast) continue
      b.$fast = true
      // a whole word has to be gone before the next one is there
      for (const a of b.getAnimations()) a.effect.updateTiming({ delay: i++ * 5, duration: 90 })
    }
    grows = animate(el, [{ width: from + 'px' }, { width: to + 'px' }], 420)
  })
  return { el, run }
}

function exporting({ model, reject }) {
  const all = exportParts(model), { m, split, sound, edges } = all
  let el, busy = false
  const go = async e => { if (busy) return; busy = true; if (await all.placed()) await exportTo(m(), el.querySelector('[data-main]'), e); busy = false }
  const stop = () => { m().$do('cancel'); m().$do('setExportSampleRate', ''); reject() }
  if (untracked(() => engine('api')?.simple)) return el = brief(all, go, stop)
  const out = exportAct(all, go)
  el = page({
    title: 'Export', cls: '.export',
    side: h('div.summary', h('strong', () => split() ? m()?.fileNamePreview : m()?.filename), h('span', () => m()?.currentFormat ?? '')),
    actions: [out.el, act('Cancel', stop), act('Edit metadata', () => m().$do('openMetadataDialog'), { enabled: () => m()?.hasMetadata })],
    body: [
      part('What', row('Export', pick('What to export', () => m()?.processList, () => m()?.currentProcess, v => m().$do('setCurrentProcess', v)))),
      part('File',
        row('Files will be named', h('span.sample', () => m()?.fileNamePreview ?? ''), { when: split }),
        row('Name', text('File name', () => m()?.filename, v => m().$do('setFilename', v), { live: true }), { when: () => !split() }),
        row('Start of the name', text('File name prefix', () => m()?.fileNamePrefix, v => m().$put('fileNamePrefix', v), { live: true }), { when: split }),
        switchRow('Number the files', () => m()?.includeNumbers, v => m().$put('includeNumbers', v), { when: split }),
        row('Folder', path('Folder', () => m()?.directoryPath, v => m().$do('setFilePickerPath', v), all.choose)),
        row('Format', pick('Format', () => m()?.formatsList, () => m()?.currentFormat, v => m().$do('setCurrentFormat', v)))),
      sound(), edges()
    ]
  })
  el.$cancel = stop
  return el
}

// a name, a format and a folder, the rest slides up from behind Advanced
const SHORT = [['WAV', /^wav\b(?!pack)/i], ['MP3', /mp3/i], ['FLAC', /flac/i], ['OGG', /ogg/i], ['M4A', /m4a|aac/i]]
function briefParts(all_, go) {
  const { model, m, split, sound, edges } = all_, out = exportAct(all_, go, true)
  const all = untracked(() => m()?.formatsList) ?? []
  const formats = SHORT.map(([title, is]) => ({ title, value: all.find(f => is.test(f)) })).filter(f => f.value)
  const now = () => formats.find(f => f.value === m()?.currentFormat)
  const more = signal(false)
  const folder = () => { const p = (m()?.directoryPath ?? '').split(/[\\/]/).filter(Boolean); return p.at(-1) ?? 'Choose a folder' }
  const { choose, busy } = all_
  const name = text('Name', () => split() ? m()?.fileNamePrefix : m()?.filename, v => split() ? m().$put('fileNamePrefix', v) : m().$do('setFilename', v), { hint: 'Name', live: true, onenter: out.run })
  const deep = h('div.reveal.folds', { inert: () => !more() }, h('div', h('div.deep',
      part('What', row('Export', pick('What to export', () => m()?.processList, () => m()?.currentProcess, v => m().$do('setCurrentProcess', v))),
        switchRow('Number the files', () => m()?.includeNumbers, v => m().$put('includeNumbers', v), { when: split }),
        row('Format', pick('Format', () => m()?.formatsList, () => m()?.currentFormat, v => m().$do('setCurrentFormat', v))),
        row('Song details', h('button.btn.line', { onclick: () => m().$do('openMetadataDialog') }, 'Edit'), { when: () => m()?.hasMetadata })),
      sound(), edges()))), turn = fold(deep)
  effect(() => turn(more()))
  return { more, busy, deep,
    // the whole line is the field, not only the bit under the letters
    name: h('div.name', { onpointerdown(e) { if (e.target === name || e.button) return; e.preventDefault(); name.focus(); name.setSelectionRange(name.value.length, name.value.length) } }, name, roll(() => now() ? '.' + now().title.toLowerCase() : '', () => formats.indexOf(now()))),
    pickers: h('div.pickers', segments('Format', formats, () => m()?.currentFormat, v => m().$do('setCurrentFormat', v)),
      h('button.btn.line.folder', { 'data-tip': () => m()?.directoryPath, 'aria-label': () => 'Folder: ' + (m()?.directoryPath ?? ''), onclick: choose }, icon('folder', 18), h('span', folder))),
    acts: h('div.acts', h('button.btn.quiet.more', { 'aria-expanded': () => String(more()), onclick: () => more(!more.peek()) }, h('span', 'All settings'), icon('down', 16)), out.el) }
}

function brief(all, go, stop) {
  const p = briefParts(all, go)
  const el = h('section.ask.take', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Export', tabindex: -1 }, p.deep, p.name, p.pickers, p.acts,
    button('close', 'Close', stop, { cls: '.quiet.shut', size: 18 }))
  el.$cancel = stop
  return el
}

// the same thing w/o a card of its own, on top of the panel behind the round button
export function quickExport(model, { begin, back, end }) {
  const all = exportParts(model), m = all.m
  let sent = false
  const go = async e => {
    if (sent) return
    sent = true
    if (!await all.placed()) { sent = false; return }
    begin()
    const main = m()
    let good = false
    const off = main.$on('exportCompleted', () => { good = true })
    const over = await exportTo(main, el.querySelector('[data-main]'), e, closePopups)
    off()
    if (!over) { sent = false; return back() }
    closePopups()
    end(good)
  }
  const p = briefParts(all, go)
  const el = h('div.quick', p.name, p.pickers, p.acts, p.deep)
  el.$busy = p.busy
  return el
}

// what simple mode answers by itself, nobody has to know about it
const SETTLED = {
  'audacity://project/asklocationtype': o => o.$do('answer', { askAgain: true, locationType: 1 })
}
const settled = new Set()
// a short wait needs no card, the page is moving already
const patience = new Map(), waited = signal(0)
function early(o) {
  if (untracked(() => o.uri) !== 'muse://interactive/progress') return false
  const now = performance.now()
  if (!patience.has(o.$id)) { patience.set(o.$id, now); setTimeout(() => waited(waited.peek() + 1), 1500) }
  return now - patience.get(o.$id) < 1480
}
function optionPick(o, set, on) {
  const at = () => o('values')?.findIndex(v => v === o('value')) ?? -1
  return pick(() => o('title'), () => o('names'), () => at() >= 0 ? at() : o('value'), i => set(untracked(() => o('values'))?.[i] ?? i), { byIndex: true, enabled: on })
}

function exportingLabels({ model, reject, accept }) {
  const m = () => model.main
  const ready = () => m()?.selectedTracks?.length && m().fileName?.trim() && m().directoryPath?.trim()
  return page({
    title: 'Labels', cls: '.export',
    actions: [act('Export', () => { m().$do('exportData'); accept() }, { main: true, enabled: ready }), act('Cancel', reject)],
    body: [
      part('File',
        row('Name', text('File name', () => m()?.fileName, v => m().$put('fileName', v), { live: true })),
        row('Type', pick('File type', () => m()?.fileTypes?.map(t => ({ title: t.title, value: t.type })), () => m()?.currentFileType, v => m().$put('currentFileType', v))),
        row('Folder', path('Folder', () => m()?.directoryPath, v => m().$put('directoryPath', v), () => model.files.$call('selectDirectory')))),
      part('Label tracks', tracksOf(m))
    ]
  })
}
function tracksOf(m) {
  const host = h('div')
  effect(() => host.replaceChildren(...(m()?.labelTracks ?? []).map(t => switchRow(t.title, () => (m()?.selectedTracks ?? []).includes(t.itemId), on => m().$do('changeSelectionForTrack', t.itemId, on)))))
  return host
}

function tags({ model, reject, accept }) {
  const m = () => model.tags
  const list = h('div.table')
  effect(() => {
    const rows = m()?.$rows ?? []
    list.replaceChildren(...rows.map((r, i) => {
      const fixed = signal(true)
      m().$call('isStandardTag', i).then(v => fixed(!!v))
      return h('div.tr', h('div', { style: () => ({ display: fixed() ? '' : 'none' }) }, h('span', r.tag)),
        h('div', { style: () => ({ display: fixed() ? 'none' : '' }) }, text('Tag', () => r.tag, v => v !== r.tag && m().$do('renameTag', i, v))),
        text(r.tag, () => r.value, v => v !== r.value && m().$do('setTagValue', i, v), { hint: '—' }),
        button('close', 'Remove tag', () => m().$do('deleteTag', i), { cls: '.small.quiet', size: 14, style: () => ({ visibility: fixed() ? 'hidden' : '' }) }))
    }))
  })
  return page({
    title: 'Metadata',
    side: h('div.links', [['Add a tag', 'addTag'], ['Load a template', 'loadTemplate'], ['Save as template', 'saveTemplate'], ['Set as default', 'setAsDefault']].map(([t, f]) => h('button.btn.quiet.flush', { onclick: () => m().$do(f) }, t))),
    actions: [act('Apply', () => { document.activeElement?.blur(); m().$do('apply'); accept() }, { main: true }), act('Cancel', reject)], body: list
  })
}

function about({ model, close }) {
  const m = () => model.about
  const tab = signal(0)
  const words = h('div.credits')
  const body = h('div', segments('About', [{ title: 'Credits', value: 0 }, { title: 'License', value: 1 }], tab, tab), words)
  const all = Promise.all([m().$call('creditList'), m().$call('gplText'), m().$call('appUrl')])
  effect(() => {
    const t = tab()
    all.then(([credits, gpl, url]) => {
      words.replaceChildren(...(t ? [rich(gpl)] : [
        ...(credits ?? []).map(g => h('section', h('h3', g.title), g.subtitle ? h('p', g.subtitle) : null, h('div.names', (g.credits ?? []).map(c => c.raw ? rich(c.raw) : c.url ? h('button.link', { onclick: () => emitPage('url.open', c.url) }, c.name) : h('span', c.name, c.role ? h('small', c.role) : null))))),
        h('section', h('p', 'Audacity® software is copyright © 1999–' + new Date().getFullYear() + ' Audacity Team. The name Audacity is a registered trademark. Audacity website: ', h('button.link', { onclick: () => emitPage('url.open', url.url) }, url.displayName), '.'),
          h('p', 'Changes in Minaudacity are copyright © 2026 Mina Vian, under the GNU GPL version 3. There is no warranty. You may share and change it under the same license.'))]))
      animate(words, [{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], motion.slow)
    })
  })
  return page({
    title: 'Minaudacity', cls: '.about',
    side: h('div.summary', h('strong', 'Version ' + named(VERSION)), h('span', 'A modified version of Audacity 4.0.2, the free, open source software for recording and editing sounds. It is not made, reviewed or endorsed by the Audacity team.'), h('span.by', 'Made simple by ', mina())),
    actions: [act('Close', close, { main: true }), logo()], body
  })
}

// what a setup asks before anything is open elsewhere. simple mode never asks, these come w/ the first look at advanced mode.
// a tap is the answer and brings the next one, the page behind already shows it
function hello({ model, accept }) {
  const l = () => model.look, a = () => model.account, at = signal(0), room = h('div.room')
  const done = () => { engine('api').$put('greeted', true); accept() }
  const windows = () => { const el = picture('light'), night = picture('dark'); night.classList.add('half'); el.append(night); return el }
  const later = 'You can change it later in Preferences.'
  const steps = [
    ['Light or dark?', () => [h('p.rich', later), cards('Theme', [
      ...untracked(() => (l()?.highContrastEnabled ? l().highContrastThemes : l()?.generalThemes) ?? []).map(t => /dark|black/i.test(t.codeKey) ? { title: 'Dark', value: t.codeKey, picture: 'dark' } : { title: 'Light', value: t.codeKey, picture: 'light' }),
      ...untracked(() => l()?.isFollowSystemThemeAvailable) ? [{ title: 'Like Windows', value: 'windows', draw: windows }] : []
    ], () => l()?.isFollowSystemTheme ? 'windows' : l()?.currentThemeCode, v => v === 'windows' ? l().$put('isFollowSystemTheme', true) : l().$put('currentThemeCode', v))]],
    ['How should sounds look?', () => [h('p.rich', later), cards('Track style', CLIPS, () => l()?.clipStyle, v => l().$do('setClipStyle', v))]],
    ['Share your sounds online?', () => [h('p.rich', 'That goes over audio.com and needs an account there. Everything else works without one.'),
      h('div.acts', act('Not now', done), act('Sign in', () => { done(); setTimeout(dispatch, 420, 'audacity://cloud/open-signin-dialog') }, { main: true }))]]
  ]
  const makes = i => scope(() => h('div.step', h('h2', steps[i][0]), steps[i][1]()))
  let now = makes(0), timer = 0
  room.append(now.value)
  onCleanup(() => { clearTimeout(timer); now.dispose() })
  const parts = el => [...el.children].flatMap(x => x.matches('.cards, .acts') ? [...x.children] : [x])
  function go(i) {
    clearTimeout(timer)
    if (i === at.peek()) return
    if (i >= steps.length || i === 2 && untracked(() => a()?.isAuthorized)) return done()
    const d = i > at.peek() ? 1 : -1, old = now
    old.value.inert = true
    old.dispose()
    parts(old.value).forEach((x, k) => animate(x, [{ opacity: getComputedStyle(x).opacity, transform: 'none' }, { opacity: 0, transform: `translateY(${-18 * d}px)` }], 170, { delay: k * 18, easing: motion.out, fill: 'both' }))
    setTimeout(() => old.value.remove(), still.peek() ? 0 : 330)
    now = makes(i)
    room.append(now.value)
    at(i)
    parts(now.value).forEach((x, k) => animate(x, [{ opacity: FAINT, transform: `translateY(${26 * d}px)` }, { opacity: 1, transform: 'none' }], 520, { delay: 120 + k * 55, fill: 'backwards' }))
    first(now.value).focus({ preventScroll: true })
  }
  const first = el => el.querySelector('.card[aria-checked=true]') ?? el.querySelector('.card, .acts .btn')
  // long enough to see what it does
  room.addEventListener('click', e => { if (!e.target.closest('.card')) return; clearTimeout(timer); timer = setTimeout(go, still.peek() ? 0 : 520, at.peek() + 1) })
  const el = h('section.ask.mid.hello', { role: 'dialog', 'aria-modal': 'true', 'aria-label': () => steps[at()][0], tabindex: -1 }, room,
    h('div.dots', steps.map(([title], i) => h('button', { 'aria-label': title, 'aria-current': () => at() === i ? 'step' : null, onclick: () => go(i) }, h('i')))),
    button('close', 'Close', done, { cls: '.quiet.shut', size: 18 }))
  el.$cancel = done
  el.$focus = () => first(now.value)
  return el
}

const KINDS = {
  'audacity://firstLaunchSetup': hello,
  'muse://interactive/standard': message, 'muse://interactive/progress': progress,
  'audacity://trackedit/custom_rate': rate, 'audacity://trackedit/custom_time': moment,
  'audacity://trackedit/delete_behavior': deleting, 'audacity://trackedit/delete_behavior_followup': deletingDone,
  'audacity://playback/loop_region_in_out': looping, 'audacity://effects/presets/input_name': presetName,
  'audacity://effects/missing_plugins': missing, 'audacity://project/asklocationtype': where,
  'audacity://projectscene/addnewlabeltrack': newLabels, 'audacity://projectscene/editpitchandspeed': pitch,
  'audacity://project/export': exporting, 'audacity://project/export/metadata': tags, 'audacity://project/export/labels': exportingLabels,
  'keeping': keeping, 'audacity://history': history, 'audacity://about/audacity': about, 'audacity://preferences': preferences, 'muse://workspace/create': newWorkspace
}

// ---- the stack
const live = new Map()
export const sheetOpen = () => live.size > 0

// ---- closing the app while a page is open. what would be lost gets asked about at once, then the pages go and the window after them
const own = signal(null)      // a question of ours, on top of what the engine has open
let closing = false, kept = 0 // the answer for the engine's own question about the project, nobody is asked twice
const next = () => new Promise(ok => setTimeout(ok, 16))
export async function closeAll({ asks, goes }) {
  if (closing) return false
  closing = true
  try {
    const p = untracked(() => engine('api'))?.$p, prefs = [...live.values()].find(s => s.el.$changed)
    const project = !!(p?.needSave && p?.hasProject), settings = !!await prefs?.el.$changed()
    let say = { project: false, settings: false }
    // still at work, or it needs its own answer
    if ([...live.values()].some(s => s.el.$cancel === null || s.el.$busy)) return false
    if (project || settings) {
      asks()
      // it is on its way to the middle first
      await new Promise(ok => setTimeout(ok, still.peek() ? 0 : 70))
      say = await new Promise(done => own({ $id: 'own' + performance.now(), uri: 'keeping', params: { project, settings }, $do: (name, v) => { own(null); done(name === 'answer' ? v : null) } }))
      if (!say) return false
    } else goes()
    const told = new Set()
    if (say.settings) { if (!await prefs.el.$save()) return false; told.add(prefs) }
    for (let i = 0; live.size; ++i) {
      if (i > 180) return false
      const top = [...live.values()].at(-1)
      if (!told.has(top)) { told.add(top); top.el.$cancel?.() }
      await next()
    }
    if (project) { kept = say.project ? 20 : 18; setTimeout(() => { kept = 0 }, 2000) }
    emitPage('window.close')
    return true
  } finally { closing = false }
}
const focusable = 'button:not(:disabled):not([tabindex="-1"]),input:not(:disabled),[tabindex="0"]'

// keys that reach the page while something is open
export function sheetKey(e) {
  const el = [...live.values()].at(-1).el
  const on = document.activeElement
  if (el.$key?.(e)) return
  if (e.key === 'Escape') {
    e.preventDefault()
    if (on?.matches('input') && el.classList.contains('sheet')) el.focus({ preventScroll: true })
    else el.$cancel?.()
  } else if (e.key === 'Enter' && !on?.closest?.('button') && el.classList.contains('ask')) {
    e.preventDefault()
    on?.blur()
    // the field hands its value over first
    queueMicrotask(() => el.querySelector('[data-main]:not(:disabled)')?.click())
  } else if (e.key === 'Tab') {
    const all = [...el.querySelectorAll(focusable)].filter(x => x.offsetParent && getComputedStyle(x).visibility !== 'hidden')
    const i = all.indexOf(on), n = i + (e.shiftKey ? -1 : 1)
    if (i < 0 || n < 0 || n >= all.length) { e.preventDefault(); all.at(e.shiftKey ? -1 : 0)?.focus() }
  }
}

export function sheets(behind, knob) {
  const veil = h('div.veil', { onpointerdown: e => { e.preventDefault(); nudge() } })
  const host = h('div.sheets', veil), middle = h('div.sheets.middle')
  movesWindow(host, e => e.clientY < document.querySelector('.bar').offsetHeight)

  function nudge() {
    const el = [...live.values()].at(-1)?.el
    if (el) animate(el, [{ transform: 'none' }, { transform: 'scale(1.008)' }, { transform: 'none' }], motion.base)
  }

  function enter(o) {
    const s = scope(() => {
      const el = KINDS[o.uri]({
        params: o.params ?? {}, model: o.model,
        answer: v => o.$do('answer', v ?? null), accept: () => o.$do('accept'), reject: () => o.$do('reject'), close: () => o.$do('hide')
      })
      if (el.$cancel === undefined) el.$cancel = () => o.$do('reject')
      return el
    })
    const el = s.value
    const back = document.activeElement
    const long = el.classList.contains('sheet'), mid = el.classList.contains('mid')
    ;(mid ? middle : host).append(el)
    if (mid) {
      snug(el)
      ;[...el.children].forEach(snug)
      el.$bloom = bloom(el, knob.lift())
      ;[...el.children].flatMap(x => x.matches('.choose') ? [...x.querySelectorAll('.answer')] : [x]).forEach((x, i) => animate(x, [{ opacity: FAINT, transform: `translateY(${whole(16)}px)` }, { opacity: getComputedStyle(x).opacity, transform: 'none' }], 420, { delay: 130 + i * 55, fill: 'backwards' }))
    } else animate(el, [{ opacity: long ? 0 : 1, transform: long ? 'translateX(56px)' : 'translateY(calc(100% + 12px))' }, { opacity: 1, transform: 'none' }], motion.slow)
    if (long) [...el.querySelectorAll('.aside > *, .body > .part')].slice(0, 14).forEach((x, i) => animate(x, [{ opacity: 0, transform: 'translateX(26px)' }, { opacity: 1, transform: 'none' }], motion.slow, { delay: 30 + i * 24, fill: 'backwards' }))
    ;(el.$focus?.() ?? (long ? null : el.querySelector('input.text, input.num')) ?? el.querySelector('[data-main]:not(:disabled)') ?? el).focus({ preventScroll: true })
    if (document.activeElement?.matches('input')) document.activeElement.select()
    return { el, dispose: s.dispose, back }
  }

  function leave({ el, dispose, back }) {
    dispose()
    el.dataset.gone = ''
    el.inert = true
    const long = el.classList.contains('sheet')
    if (el.$bloom) el.$bloom.back(knob.spot, speed => { knob.land(speed); el.remove() })
    else animate(el, [{ opacity: 1, transform: 'none' }, { opacity: long ? 0 : 1, transform: long ? 'translateX(36px)' : 'translateY(calc(100% + 12px))' }], long ? motion.base : 260, { easing: motion.out, fill: 'forwards' }).finished.then(() => el.remove(), () => el.remove())
    back?.focus?.({ preventScroll: true })
  }

  effect(() => {
    waited()
    // those w/ a control of their own are in tune.js
    const list = (engine('sheets')?.open ?? []).filter(o => o && o.uri !== 'tune').filter(o => {
      if (early(o)) return false
      if (settled.has(o.$id)) return false
      if (kept && untracked(() => o.uri) === 'muse://interactive/standard' && parting(untracked(() => o.params) ?? {})) { const buttonId = kept; kept = 0; settled.add(o.$id); untracked(() => o.$do('answer', { buttonId, showAgain: true })); return false }
      const settle = untracked(() => engine('api')?.simple) && SETTLED[untracked(() => o.uri)]
      if (settle) { settled.add(o.$id); untracked(() => settle(o)) }
      return !settle
    })
    if (own()) list.push(own())
    untracked(() => {
      const before = live.size
      for (const [id, s] of live) if (!list.some(o => o.$id === id)) { live.delete(id); leave(s) }
      if (list.length && !before) closePopups()
      behind(list.length > 0)
      for (const o of list) if (!live.has(o.$id)) live.set(o.$id, enter(o))
      host.classList.toggle('busy', live.size > 0)
      // what is under a question steps back
      middle.classList.toggle('over', live.size > 1 && [...live.values()].at(-1).el.classList.contains('mid'))
      const all = [...live.values()]
      all.forEach((s, i) => { s.el.inert = i < all.length - 1 })
    })
  })
  return [host, middle]
}
