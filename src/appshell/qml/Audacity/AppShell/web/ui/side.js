import { h, effect, each, engine, signal, untracked, animate, motion } from './core.js'
import { icon, button, toggle, menu, engineMenu, also } from './kit.js'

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

export function side() {
  const fx = () => !!engine('effectsSection')?.showEffectsSection
  const open = () => fx() || historyOpen()
  // effects turned on by a shortcut take the place of history
  let had = false
  effect(() => { const on = !!fx(); if (on && !had) untracked(() => historyOpen(false)); had = on })
  // one track needs no names, and the whole mix is the same thing then
  const simple = () => !!engine('api')?.simple, alone = () => (engine('trackHeaders')?.$rows.length ?? 0) < 2
  effect(() => {
    if (!simple() || !fx() || !engine('trackEffects') || engine('trackEffects').trackName) return
    untracked(() => engine('trackHeaders')?.$rows.length && engine('trackHeaders').$do('selectRow', 0, true))
  })
  const effects = () => h('div',
    h('header', h('h3', 'Effects'), button('close', 'Close', () => engine('effectsSection').$put('showEffectsSection', false), { cls: '.small', size: 16 })),
    h('div.scroll', { style: { display: 'flex', flexDirection: 'column' } },
      rack(() => simple() ? alone() ? 'Your sound' : 'This track' : engine('trackEffects')?.trackName || 'No track selected', () => engine('trackEffects'), 'addTrackEffect'),
      h('div', { style: () => ({ display: simple() && alone() && !engine('masterEffects')?.$rows.length ? 'none' : 'contents' }) }, rack(() => simple() ? 'Everything' : 'Whole mix', () => engine('masterEffects'), 'addMasterEffect'))))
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
