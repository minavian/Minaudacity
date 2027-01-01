import { h, effect, engine, signal, untracked, animate, motion, emitPage } from './core.js'
import { icon, button, glide, menu } from './kit.js'
import { row, switchRow, number, text, path, pick, segments, choices, cards, part, finder, tints, computerSound, secondMic } from './form.js'
import { written } from './keys.js'
import { DELETE, CLOSE_GAP } from './sheets.js'
import { startCards } from './previews.js'

const PASTE = [{ title: 'Lands on top of other clips', value: 0, picture: 'over' }, { title: 'Pushes other clips', value: 1, picture: 'push' }]
const PUSH = [{ title: 'Only clips on the same track move', value: 0 }, { title: 'Clips on all tracks move', value: 1 }]
const WHEN = [{ title: 'Always', value: 0 }, { title: 'In some workspaces', value: 1 }, { title: 'Never', value: 2 }]
const QUALITY = ['Low', 'Medium', 'High', 'Best'].map((title, value) => ({ title, value }))
const DITHER = ['None', 'Rectangle', 'Triangle', 'Shaped'].map((title, value) => ({ title, value }))
export const FFMPEG = 'https://support.audacityteam.org/basics/installing-ffmpeg'

// numbered so it reads like a table of contents
const PAGES = [
  ['general', 'General', general], ['appearance', 'Look', look], ['audio-settings', 'Audio', audio], ['editing', 'Editing', editing],
  ['playback-recording', 'Playback', playback], ['spectral-display', 'Spectrogram', spectrogram], ['music', 'Music', music],
  ['export', 'Saving', saving], ['shortcuts', 'Shortcuts', shortcuts], ['plugin', 'Plugins', plugins]
]

export function preferences({ params, model, reject, close }) {
  const at = signal(PAGES.some(p => p[0] === params.currentPageId) ? params.currentPageId : 'general')
  const body = h('div.body')
  const nav = h('nav.index', { 'aria-label': 'Preference pages' })
  glide(nav, 'button')
  const tabs = PAGES.map(([id, name], i) => h('button', {
    'aria-current': () => at() === id ? 'page' : null, onclick: () => at(id),
    onkeydown(e) { const d = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (!d) return; e.preventDefault(); const n = (i + d + PAGES.length) % PAGES.length; at(PAGES[n][0]); tabs[n].focus() }
  }, h('i.num', String(i + 1).padStart(2, '0')), h('span', name)))
  nav.append(...tabs)

  // pages stay as they were left while the preferences are open
  const all = PAGES.map(([id, , make]) => { const el = h('div.leaf', { style: 'display:none' }, make(model, params)); return el })
  body.append(...all)
  let before = -1
  effect(() => {
    const i = PAGES.findIndex(p => p[0] === at())
    all.forEach((el, n) => { el.style.display = n === i ? '' : 'none' })
    body.scrollTop = 0
    if (before >= 0 && before !== i) [...all[i].children].slice(0, 8).forEach((x, n) => animate(x, [{ opacity: 0, transform: `translateY(${(i > before ? 1 : -1) * 22}px)` }, { opacity: 1, transform: 'none' }], motion.slow, { delay: n * 22, fill: 'backwards' }))
    before = i
  })

  const stop = () => { model.main.$do('cancel'); reject() }
  const save = async () => {
    document.activeElement?.blur()
    const ok = [await model.audio.$call('apply'), await model.shortcuts.$call('apply')].every(v => v !== false)
    if (ok) { model.main.$do('apply'); close() }
    return ok
  }
  const reset = () => { model.audio.$do('reset'); model.shortcuts.$do('reset'); model.main.$do('resetFactorySettings') }
  const el = h('section.sheet.prefs', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Preferences', tabindex: -1 },
    h('div.aside', h('h1', 'Preferences'), nav, h('div.acts',
      h('button.btn.solid', { onclick: save, 'data-main': true }, 'Save'), h('button.btn.line', { onclick: stop }, 'Cancel'), h('button.btn.quiet', { onclick: reset, 'data-tip': 'Everything back to how it was at first' }, 'Reset'))), body)
  el.$cancel = stop
  // for when the app gets closed from in here
  el.$save = save
  el.$changed = async () => { document.activeElement?.blur(); return (await Promise.all(['main', 'audio', 'shortcuts'].map(m => model[m].$call('changed')))).some(Boolean) }
  el.$focus = () => tabs[PAGES.findIndex(p => p[0] === at.peek())]
  return el
}

export const site = u => emitPage('url.open', u)
const folder = model => () => model.files.$call('selectDirectory')

function general(model) {
  const g = () => model.general, s = () => model.usage, f = () => model.ffmpeg
  const can = signal({})
  Promise.all([s().$call('isCrashReportingAvailable'), s().$call('isUsageInfoAvailable')]).then(([crash, usage]) => can({ crash, usage }))
  return [
    part('Language', row('Language', pick('Language', () => g()?.languages, () => g()?.currentLanguageCode, v => g().$put('currentLanguageCode', v))),
      row('', h('span.sample', 'Takes effect the next time the app starts'), { when: () => g()?.restartRequired })),
    part('Storage', row('Temporary files', path('Temporary files', () => g()?.temporaryDir, v => g().$do('setTemporaryDir', v), folder(model)), { note: 'Unsaved projects and other working data' }),
      row('Free space', h('span.sample', () => g()?.availableSpace ?? ''))),
    part('FFmpeg', row('Version', h('span.sample', () => f()?.ffmpegVersion || 'Not found')),
      row('Library', path('FFmpeg library', () => f()?.ffmpegLibraryPath, v => f().$do('setFFmpegLibraryPath', v), async () => { f().$do('locateFFmpegLibrary') }), { note: 'Opens and saves more kinds of files' }),
      row('', h('span.sample', 'ffmpeg.exe alone is not enough, it needs its library files too'), { when: () => f() && !f().ffmpegLibraryPath }),
      row('', h('button.btn.line', { onclick: () => site(FFMPEG) }, 'How to get FFmpeg'))),
    part('Updates', switchRow('Look for new versions', () => engine('update')?.automatic, v => engine('update').$put('automatic', v), { note: 'Once a day, on GitHub' })),
    h('div', { style: () => ({ display: can().crash || can().usage ? '' : 'none' }) }, part('Privacy',
      switchRow('Send crash reports', () => s()?.sendCrashReports, v => s().$put('sendCrashReports', v), { when: () => can().crash }),
      switchRow('Send anonymous usage info', () => s()?.sendAnonymousUsageInfo, v => s().$put('sendAnonymousUsageInfo', v), { when: () => can().usage })))
  ]
}

// light and dark, drawn small, high contrast has its own pair
export function themes(l) {
  const light = h('div')
  effect(() => {
    const list = ((l()?.highContrastEnabled ? l().highContrastThemes : l()?.generalThemes) ?? []).map(t => /dark|black/i.test(t.codeKey) ? { title: 'Dark', value: t.codeKey, picture: 'dark' } : { title: 'Light', value: t.codeKey, picture: 'light' })
    untracked(() => light.replaceChildren(cards('Theme', list, () => l()?.currentThemeCode, v => l().$put('currentThemeCode', v))))
  })
  return light
}
export const CLIPS = [{ title: 'Plain', value: 1, picture: 'classic' }, { title: 'Colored', value: 0, picture: 'colorful' }]

function look(model) {
  const l = () => model.look
  const fonts = signal([])
  l().$call('allFonts').then(v => fonts(v ?? []))
  return [
    part('', switchRow('Simple mode', () => engine('api')?.simple, v => engine('api').$put('simple', v), { note: 'Only recording and the tracks, the rest waits behind the round button' }),
      switchRow('Animations', () => !engine('api')?.reducedMotion, v => engine('api').$put('reducedMotion', !v), { note: 'Only this switch counts, not the one in Windows' }),
      switchRow('Keep record in view', () => engine('api')?.buttonInView, v => engine('api').$put('buttonInView', v), { note: 'Slide the window partly off the screen and the record button moves to where you still see it', when: () => engine('api')?.simple })),
    h('div.reveal', { class: () => engine('api')?.reducedMotion ? '' : 'open' }, h('div', part('Start animation', startCards()))),
    part('Theme', themes(l), row('Color', tints(), { note: 'Recording, the playhead and warnings' }),
      switchRow('Same as Windows', () => l()?.isFollowSystemTheme, v => l().$put('isFollowSystemTheme', v), { when: () => l()?.isFollowSystemThemeAvailable }),
      switchRow('High contrast', () => l()?.highContrastEnabled, v => l().$put('highContrastEnabled', v))),
    part('Tracks', cards('Track style', CLIPS, () => l()?.clipStyle, v => l().$do('setClipStyle', v))),
    part('Text', row('Font', pick('Font', fonts, () => l()?.currentFontIndex, v => l().$put('currentFontIndex', v), { byIndex: true })),
      row('Size', number('Text size', () => l()?.bodyTextSize, v => l().$put('bodyTextSize', v), { min: 10, max: 18, unit: 'pt' })))
  ]
}

function audio(model) {
  const a = () => model.audio, m = () => model.meter
  const hosts = signal([])
  a().$call('audioApiList').then(v => hosts(v ?? []))
  const ranges = signal([])
  Promise.all((m()?.dbRangeList ?? []).map(id => m().$call('description', id))).then(v => ranges(v))
  return [
    part('Devices', row('Host', pick('Host', hosts, () => a()?.currentAudioApiIndex, v => a().$put('currentAudioApiIndex', v), { byIndex: true })),
      row('Playback device', pick('Playback device', () => a()?.outputDeviceList, () => a()?.currentOutputDeviceIndex, v => a().$do('outputDeviceSelected', v), { byIndex: true })),
      row('Recording device', pick('Recording device', () => a()?.inputDeviceList, () => a()?.currentInputDeviceIndex, v => a().$do('inputDeviceSelected', v), { byIndex: true })),
      row('Recording channels', pick('Recording channels', () => a()?.inputChannelsList, () => (a()?.inputChannelsList ?? []).findIndex(c => c === a()?.currentInputChannelsSelected), v => a().$do('inputChannelsSelected', v), { byIndex: true })),
      row('Second microphone', secondMic('Off', { again: () => a()?.currentInputDeviceIndex })),
      computerSound(),
      switchRow('Use the device’s sample rate', () => a()?.asioUseDeviceSampleRate, v => a().$do('setAsioUseDeviceSampleRate', v), { when: () => a()?.isAsio }),
      row('ASIO driver', h('button.btn.line', { onclick: () => a().$do('showAsioControlPanel') }, 'Driver settings'), { when: () => a()?.isAsio })),
    part('New tracks', row('Sample rate', pick('Sample rate', () => a()?.defaultSampleRateList, () => a()?.defaultSampleRate, v => a().$do('defaultSampleRateSelected', v)), { note: 'Recording into an existing track keeps that track’s own rate and format' }),
      row('Custom sample rate', number('Custom sample rate', () => a()?.defaultSampleRateValue, v => a().$do('defaultSampleRateValueSelected', v), { min: 1, max: 999999, step: 100, unit: 'Hz' }), { when: () => a()?.otherSampleRate }),
      row('Sample format', pick('Sample format', () => a()?.defaultSampleFormatList, () => a()?.defaultSampleFormat, v => a().$do('defaultSampleFormatSelected', v)))),
    part('Timing', row('Buffer length', number('Buffer length', () => a()?.bufferLength, v => a().$do('bufferLengthSelected', String(v)), { min: 0, max: 10000, step: 10, unit: 'ms' })),
      switchRow('Work out the latency automatically', () => a()?.automaticCompensationEnabled, v => a().$do('setAutomaticCompensationEnabled', v)),
      row('Latency compensation', number('Latency compensation', () => a()?.latencyCompensation, v => a().$do('latencyCompensationSelected', String(v)), { min: -10000, max: 10000, step: 1, unit: 'ms', enabled: () => !a()?.automaticCompensationEnabled }))),
    part('Meters', row('Range', pick('Meter range', ranges, () => m()?.meterDbRange, v => m().$put('meterDbRange', v), { byIndex: true })))
  ]
}

function workspaces(model, get, add, drop) {
  const host = h('div.inset')
  effect(() => host.replaceChildren(...(model.workspaces?.$rows ?? []).map(w => switchRow(w.name, () => (get() ?? []).includes(w.name), on => on ? add(w.name) : drop(w.name)))))
  return host
}

function editing(model) {
  const e = () => model.edit
  return [
    part('When you press Delete', cards('Delete', DELETE, () => e()?.deleteBehavior, v => e().$do('setDeleteBehavior', v)),
      h('div.reveal', { class: () => e()?.deleteBehavior === 0 ? 'open' : '' }, h('div', choices('Closing the gap', CLOSE_GAP, () => e()?.closeGapBehavior, v => e().$do('setCloseGapBehavior', v)))),
      h('p.also', 'Backspace always leaves a gap.')),
    part('Deleting everything', switchRow('Go back to the start', () => e()?.rewindAfterDeletingAll, v => e().$do('setRewindAfterDeletingAll', v), { note: 'The cursor returns to 0 once nothing is left' })),
    part('Pasting audio', cards('Paste', PASTE, () => e()?.pasteBehavior, v => e().$do('setPasteBehavior', v)),
      h('div.reveal', { class: () => e()?.pasteBehavior === 1 ? 'open' : '' }, h('div', choices('Making room', PUSH, () => e()?.pasteInsertBehavior, v => e().$do('setPasteInsertBehavior', v)))),
      switchRow('Always paste audio as a new clip', () => e()?.pasteAsNewClip, v => e().$do('setPasteAsNewClip', v))),
    part('Effects', switchRow('Apply effects to all audio when nothing is selected', () => e()?.applyEffectToAllAudio, v => e().$do('setApplyEffectToAllAudio', v))),
    part('Stereo tracks', row('Drag the center line to change channel heights', segments('Channel heights', WHEN, () => e()?.stereoHeightsPref, v => e().$do('setStereoHeightsPref', v))),
      h('div', { style: () => ({ display: e()?.stereoHeightsPref === 1 ? '' : 'none' }) }, workspaces(model, () => e()?.asymmetricWorkspaces, n => e().$do('appendToAsymmetricWorkspaces', n), n => e().$do('removeFromAsymmetricWorkspaces', n))),
      switchRow('Convert to mono without asking', () => !e()?.askBeforeConvertingToMonoOrStereo, v => e().$put('askBeforeConvertingToMonoOrStereo', !v))),
    part('Zoom toggle', row('First zoom', pick('First zoom', () => e()?.zoomPresetList, () => e()?.zoomPreset1, v => e().$do('setZoomPreset1', v)), { note: 'Zoom toggle jumps between these two' }),
      row('Second zoom', pick('Second zoom', () => e()?.zoomPresetList, () => e()?.zoomPreset2, v => e().$do('setZoomPreset2', v))))
  ]
}

function playback(model) {
  const p = () => model.playback, r = () => model.recording
  const on = () => { const s = model.state; return !(s?.isPlaying || s?.isPaused) }
  return [
    part('Playback', row('Quality', segments('Playback quality', QUALITY, () => p()?.currentPlaybackQuality, v => p().$do('setPlaybackQuality', v), { enabled: on })),
      row('Dithering', segments('Dithering', DITHER, () => p()?.currentDithering, v => p().$do('setDithering', v), { enabled: on }))),
    part('Skipping while it plays', row('Short skip', number('Short skip', () => p()?.shortSkip, v => p().$do('setShortSkip', v), { min: 0, max: 3600, digits: 2, unit: 's', enabled: on })),
      row('Long skip', number('Long skip', () => p()?.longSkip, v => p().$do('setLongSkip', v), { min: 0, max: 3600, digits: 2, unit: 's', enabled: on }))),
    part('Recording', switchRow('Hear yourself while recording', () => r()?.isInputMonitoringOn, v => r().$put('isInputMonitoringOn', v)),
      switchRow('Show the input level when not recording', () => r()?.isMicMeteringOn, v => r().$put('isMicMeteringOn', v)),
      row('Lead-in time', number('Lead-in time', () => r()?.leadInTimeDuration, v => r().$do('setLeadInTimeDuration', v), { min: 0, max: 30, digits: 1, unit: 's', enabled: on }), { note: 'Plays this much before recording starts' }),
      row('Crossfade', number('Crossfade', () => r()?.crossfadeDuration, v => r().$do('setCrossfadeDuration', v), { min: 0, max: 100, digits: 1, unit: 'ms', enabled: on })))
  ]
}

// rows the engine makes itself, a number or a list each
function numbers(list, name) {
  const host = h('div')
  const k = s => name ? name + s : s[0].toLowerCase() + s.slice(1)
  effect(() => host.replaceChildren(...(list()?.$rows ?? []).map((r, i) => row(r[k('ControlLabel')], number(r[k('ControlLabel')], () => r[k('ControlCurrentValue')], v => engine('api').$do('setRow', list(), i, k('ControlCurrentValue'), v),
    { min: r[k('ControlMinValue')], max: r[k('ControlMaxValue')], unit: r[k('ControlUnits')] ?? '' })))))
  return host
}

function spectrogram(model) {
  const s = () => model.spectrogram
  const method = h('div')
  effect(() => method.replaceChildren(...(model.spectrogramMethod?.$rows ?? []).map((r, i) => row(r.controlLabel, pick(r.controlLabel, () => r.controlPossibleValues, () => r.controlCurrentIndex, v => engine('api').$do('setRow', model.spectrogramMethod, i, 'controlCurrentIndex', v), { byIndex: true })))))
  return [
    part('Selection', switchRow('Select frequencies in the spectrogram', () => s()?.spectralSelectionEnabled, v => s().$put('spectralSelectionEnabled', v))),
    part('Scale', row('Scale', pick('Scale', () => s()?.scaleNames, () => s()?.scale, v => s().$put('scale', v), { byIndex: true })), numbers(() => model.spectrogramScale)),
    part('Colors', row('Scheme', pick('Color scheme', () => s()?.colorSchemeNames, () => s()?.colorScheme, v => s().$put('colorScheme', v), { byIndex: true })), numbers(() => model.spectrogramColors, 'color')),
    part('Method', method)
  ]
}

function music(model) {
  const m = () => model.music
  return [
    part('Imported files', row('Find their tempo', segments('Find the tempo', WHEN, () => m()?.tempoDetectionPref, v => m().$do('setTempoDetectionPref', v))),
      h('div', { style: () => ({ display: m()?.tempoDetectionPref === 1 ? '' : 'none' }) }, workspaces(model, () => m()?.tempoDetectionWorkspaces, n => m().$do('appendToTempoDetectionWorkspaces', n), n => m().$do('removeFromTempoDetectionWorkspaces', n))),
      switchRow('Ask each time music is found in a file', () => m()?.askBeforeSubsequentImport, v => m().$put('askBeforeSubsequentImport', v)))
  ]
}

function saving(model) {
  const s = () => model.saving
  return [
    part('Projects', row('Keep new projects', segments('Save', [{ title: 'Ask', value: 0 }, { title: 'In the cloud', value: 1 }, { title: 'On this computer', value: 2 }], () => s()?.saveBehavior, v => s().$do('setSaveBehavior', v)))),
    part('Export', switchRow('Ask where to export', () => s()?.askExportLocationType, v => s().$put('askExportLocationType', v)))
  ]
}

const spell = (key, keys) => {
  const code = String(key).split(keys && key.endsWith(keys) ? keys : '\0')[0].replace(/^nav-/, 'move ').replace(/^action:\/\//, '').replace(/[-_/]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().trim()
  return code[0].toUpperCase() + code.slice(1)
}

function shortcuts(model, params) {
  const s = () => model.shortcuts
  const query = signal(params.params?.shortcutCodeKey ?? '')
  const listening = signal(null)
  const clash = signal(null)
  const list = h('div.table.combos')
  const say = v => v || 'None'

  async function press(e, i) {
    if (e.key === 'Tab') return listening(null)
    e.preventDefault(); e.stopPropagation()
    if (e.key === 'Escape') return listening(null)
    const seq = written(e)
    if (!seq) return
    const all = await s().$call('shortcuts')
    const at = all.findIndex((x, n) => n !== i && (x.context === all[i].context || [x.context, all[i].context].some(c => !c || c === 'any')) && x.sequence.split(/; ?/).includes(seq))
    listening(null)
    if (at >= 0) return clash({ i, at, seq, name: all[at].title || 'another shortcut' })
    await model.$call('pickShortcut', i)
    s().$do('applySequenceToCurrentShortcut', seq, -1)
  }
  async function settle(take) {
    const c = clash.peek()
    clash(null)
    if (!take) return
    await model.$call('pickShortcut', c.i)
    s().$do('applySequenceToCurrentShortcut', c.seq, c.at)
  }
  effect(() => {
    const q = query().trim().toLowerCase(), rows = s()?.$rows ?? []
    // a few have no name in the engine, they go last with one made from their code
    const named = rows.map((r, i) => ({ r, i, title: r.title || spell(r.searchKey, r.sequence) })).sort((a, b) => !a.r.title - !b.r.title)
    list.replaceChildren(...named.map(({ r, i, title }) => {
      if (q && !(title + r.searchKey).toLowerCase().includes(q)) return ''
      const one = f => async () => { await model.$call('pickShortcut', i); s().$do(f) }
      return h('div.tr', h('span', title), h('div.asks', { style: () => ({ display: clash()?.i === i ? '' : 'none' }) },
        h('small', () => clash()?.i === i ? `${clash().seq} is used by ${clash().name}` : ''), h('button.btn.solid.small', { onclick: () => settle(true) }, 'Use it here'), h('button.btn.line.small', { onclick: () => settle(false) }, 'Keep')),
        h('button.cap.num', {
          'aria-label': `Shortcut for ${title}, ${say(r.sequence)}`, class: () => (listening() === i ? 'on' : '') + (r.sequence ? '' : ' none'), style: () => ({ display: clash()?.i === i ? 'none' : '' }),
          onclick(e) { listening(i); e.currentTarget.focus() }, onblur: () => listening.peek() === i && listening(null), onkeydown: e => { if (listening.peek() === i) press(e, i) },
          oncontextmenu(e) { e.preventDefault(); menu([{ title: 'Clear', enabled: !!r.sequence, run: one('clearSelectedShortcuts') }, { title: 'Back to default', enabled: true, run: one('resetToDefaultSelectedShortcuts') }], { x: e.clientX, y: e.clientY, of: e.currentTarget }) }
        }, () => listening() === i ? 'Press the keys' : say(r.sequence)))
    }))
  })
  return [h('div.tools-row', finder('Find a shortcut', query), h('button.btn.line', { onclick: () => s().$do('importShortcutsFromFile') }, 'Import'), h('button.btn.line', { onclick: () => s().$do('exportShortcutsToFile') }, 'Export')), list]
}

function places(title, model, has, paths, kind) {
  const p = () => model.plugins
  const host = h('div.places')
  effect(() => host.replaceChildren(...(paths() ?? []).map((v, i) => {
    const ok = signal(true)
    if (v) p().$call('pathExists', v).then(x => ok(x !== false))
    const set = x => p().$do(`set${kind}Path`, i, x)
    return h('div', h('div.both', path(title, () => v, set, folder(model)), button('close', 'Remove', () => p().$do(`remove${kind}Path`, i), { cls: '.small.quiet', size: 14 })), h('p.warn', { style: () => ({ display: ok() ? 'none' : '' }) }, 'This folder doesn’t exist'))
  }), h('button.btn.line', { disabled: (paths() ?? []).some(x => !x), onclick: () => p().$do(`add${kind}Path`) }, 'Add a folder')))
  return row(title, host, { when: has, tall: true })
}

function plugins(model) {
  const p = () => model.plugins
  const more = h('div')
  effect(() => more.replaceChildren(...(p()?.extensionPreferences ?? []).map(g => part(g.title, ...(g.items ?? []).map(x => {
    const set = v => p().$do('setExtensionPreference', g.extensionId, x.id, v), get = () => x.value
    if (x.type === 'bool') return switchRow(x.title, get, set, { note: x.description })
    return row(x.title, x.type === 'enum' ? pick(x.title, () => x.choices, get, set) : x.type === 'directory' ? path(x.title, get, set, folder(model)) : text(x.title, get, set), { note: x.description })
  })))))
  return [
    part('Effect menu', row('Show effects', segments('Effect menu', [{ title: 'In groups', value: 0 }, { title: 'In one list', value: 1 }], () => p()?.effectMenuOrganization, v => p().$do('setEffectMenuOrganization', v)))),
    part('Extra plugin folders', places('VST3', model, () => p()?.vst3Supported, () => p()?.vst3CustomPaths, 'Vst3'), places('LV2', model, () => p()?.lv2Supported, () => p()?.lv2CustomPaths, 'Lv2')),
    more
  ]
}
