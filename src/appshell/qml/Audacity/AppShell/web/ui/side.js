import { h, effect, each, engine, signal, untracked, animate, motion } from './core.js'
import { icon, button, toggle, menu, engineMenu, glide, also } from './kit.js'
import { dispatch } from './actions.js'

export const historyOpen = signal(false)
also['toggle-history'] = () => historyOpen()

function effectRow(e, index, list, model) {
  const name = signal('')
  e.$call('effectName').then(n => name(n || 'Missing effect'))
  let from = null
  const row = h('div.fx', {
    role: 'button', tabindex: 0, class: () => e.isActive ? '' : 'off', 'aria-label': () => name(),
    onclick: x => { if (!x.target.closest('button') && !row.$moved) e.$do('showEffectDialog') },
    onkeydown: x => { if (x.key === 'Enter' && x.target === row) e.$do('showEffectDialog') },
    oncontextmenu: x => { x.preventDefault(); options({ x: x.clientX, y: x.clientY }) },
    onpointerdown(x) { row.$moved = false; if (x.button || x.target.closest('button')) return; from = x.clientY; row.setPointerCapture(x.pointerId) },
    onpointermove(x) {
      if (from === null) return
      const d = x.clientY - from
      if (Math.abs(d) > 5) row.$moved = true
      if (row.$moved) { row.style.transform = `translateY(${d}px)`; row.style.zIndex = 2 }
    },
    onpointerup(x) {
      if (from === null) return
      const by = Math.round((x.clientY - from) / 46)
      from = null
      const was = row.style.transform
      row.style.transform = row.style.zIndex = ''
      const i = index.peek(), to = Math.max(0, Math.min(untracked(() => model().$rows.length) - 1, i + by))
      if (row.$moved && to !== i) model().$do('moveRow', i, to)
      else if (was) animate(row, [{ transform: was }, { transform: 'none' }])
    }
  }, toggle('On', () => e.isActive, v => e.$put('isActive', v)), h('span', () => name()), button('more', 'Effect options', x => options(x.currentTarget), { cls: '.small', size: 16 }))
  async function options(at) {
    const m = engine('effectMenu')
    const state = await e.$call('effectState')
    m.$put('isMasterTrack', untracked(() => e.isMasterEffect))
    m.$put('effectState', state)
    engineMenu('effectMenu', at, null, { side: 'end' })
  }
  return row
}

function rack(title, model, add) {
  const list = h('div', { style: { position: 'relative' } })
  each(list, () => model()?.$rows.map(r => r.itemData).filter(Boolean), (e, i) => e.$id, (e, i) => effectRow(e, i, list, model), { x: 14, y: 0 })
  const plus = h('button.btn.line', { style: { alignSelf: 'flex-start', margin: '6px 0 26px' }, disabled: () => !model() || (!model().isMasterTrack && !model().trackSupportsEffects), onclick: () => engineMenu(add, plus) }, icon('plus', 16), h('span', 'Add effect'))
  return [
    h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' } }, h('h2', title),
      h('span', { style: () => ({ visibility: model()?.$rows.length ? '' : 'hidden' }) }, toggle('Effects on', () => model()?.trackEffectsActive, v => model().$put('trackEffectsActive', v)))),
    list, plus
  ]
}

// ---- simple mode, the ones people look for in plain words, the engine takes the whole sound when no part is marked
const EASY = [
  ['Amplify', 'Louder or quieter'],
  ['Graphic EQ', 'Shape the tone, low to high', 'EQ'],
  ['Bass and Treble', 'More or less of each'],
  ['Noise reduction', 'Take out hiss and hum'],
  ['Compressor', 'Even out loud and quiet parts'],
  ['Normalize', 'Bring it up to full volume'],
  ['Reverb', 'Put it in a room'],
  ['Delay', 'Add an echo'],
  ['Change pitch', 'Higher or lower'],
  ['Fade In', 'Start softly'],
  ['Fade Out', 'End softly'],
  ['Truncate silence', 'Cut out long pauses']
]
const groups = () => ((engine('menu')?.items ?? []).find(i => i?.id === 'menu-effect')?.subitems ?? []).filter(i => i?.subitems?.length)
const known = name => { for (const g of groups()) for (const i of g.subitems) if (i?.id?.includes(`_${name}_`)) return i.id }

function easy() {
  const busy = () => !!engine('playback')?.isRecording
  const list = h('div.easy')
  const slide = glide(list, 'button')
  each(list, () => EASY.filter(([name]) => known(name)), ([name]) => name, ([name, note, short]) => h('button', { disabled: busy, onclick: () => dispatch(untracked(() => known(name))), onfocus: e => e.currentTarget.matches(':focus-visible') && slide(e.currentTarget) },
    h('b', short ?? name), h('span', note)), { x: 18, y: 0 })
  const all = h('button.btn.line', { disabled: busy, 'aria-haspopup': 'menu', onclick: () => menu(untracked(() => [
    ...groups().filter(g => !g.subitems.every(i => /spectral/i.test(i?.id ?? 'spectral'))).map(g => ({ title: g.title, enabled: true, subitems: g.subitems.filter(i => i?.id).map(i => ({ title: i.title, enabled: true, run: () => dispatch(i.id) })) })), '-',
    { title: 'Manage plugins', enabled: true, run: () => dispatch('plugin-manager') }
  ]), all, { side: 'end' }) }, h('span', 'All effects'), icon('right', 14))
  // ones put on in advanced mode are heard here too, so they are shown
  const kept = (title, name, add) => h('div.kept', { style: () => ({ display: engine(name)?.$rows.length ? '' : 'none' }) }, rack(title, () => engine(name), add))
  return h('div',
    h('header', h('h2', 'Effects'), button('close', 'Close', () => engine('effectsSection').$put('showEffectsSection', false), { cls: '.small', size: 16 })),
    h('div.scroll', list, kept('Always on', 'trackEffects', 'addTrackEffect'), kept('Always on, everything', 'masterEffects', 'addMasterEffect')), all)
}

export function side() {
  const fx = () => !!engine('effectsSection')?.showEffectsSection
  const open = () => fx() || historyOpen()
  // effects turned on by a shortcut take the place of history
  let had = false
  effect(() => { const on = !!fx(); if (on && !had) untracked(() => historyOpen(false)); had = on })
  const effects = () => untracked(() => engine('api')?.simple) ? easy() : h('div',
    h('header', h('h3', 'Effects'), button('close', 'Close', () => engine('effectsSection').$put('showEffectsSection', false), { cls: '.small', size: 16 })),
    h('div.scroll', { style: { display: 'flex', flexDirection: 'column' } },
      rack(() => engine('trackEffects')?.trackName || 'No track selected', () => engine('trackEffects'), 'addTrackEffect'),
      rack('Whole mix', () => engine('masterEffects'), 'addMasterEffect')))
  const history = () => {
    const m = () => engine('history')
    const list = h('div.scroll')
    each(list, () => m()?.$rows.map((r, i) => ({ text: r.text, i })), r => r.i + r.text, (r, index) => h('button.past', {
      class: () => index() === m()?.currentIndex ? 'here' : index() > m()?.currentIndex ? 'undone' : '', onclick: () => m().$do('undoRedoToIndex', index.peek())
    }, h('i.num', () => index() + 1), h('span', r.text)), { y: 10 })
    effect(() => { m()?.currentIndex; requestAnimationFrame(() => list.querySelector('.here')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })) })
    return h('div', h('header', h('h3', 'History'), button('close', 'Close', () => historyOpen(false), { cls: '.small', size: 16 })), list)
  }
  const box = h('aside.side', { class: () => open() ? 'open' : '', inert: () => !open() })
  effect(() => {
    const which = historyOpen() ? 'history' : fx() ? 'effects' : null
    if (!which || box.dataset.shows === which) return
    box.dataset.shows = which
    untracked(() => { box.replaceChildren(which === 'history' ? history() : effects()) })
    animate(box.firstChild, [{ opacity: 0, transform: 'translateX(20px)' }, { opacity: 1, transform: 'none' }], motion.slow)
  })
  return box
}
