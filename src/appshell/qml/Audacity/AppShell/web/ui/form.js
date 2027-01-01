import { h, effect, engine, signal, untracked, onCleanup } from './core.js'
import { icon, menu, glide, toggle, clamp, levelOf, words, headed, stir, goes, comes, blobs, byHand } from './kit.js'
import { softEnds } from './typing.js'

// parts of the preferences, export and the small forms

// lists come as plain text, { name, code }, { title, value } or { text, value }
const option = (o, i) => o && typeof o === 'object'
  ? { title: String(o.name ?? o.title ?? o.text ?? o.code ?? ''), value: o.code ?? o.value ?? o.type ?? o.name ?? i, note: o.note, item: o.item }
  : { title: String(o ?? ''), value: o }

export function pick(label, options, get, set, { byIndex = false, enabled, two = false } = {}) {
  const list = () => (options() ?? []).map(option)
  const at = () => byIndex ? get() : list().findIndex(o => o.value === get())
  const choose = (i, o) => { headed(i - untracked(at)); set(byIndex ? i : o.value) }
  const b = h(two ? 'button.pick.two' : 'button.pick', {
    'aria-label': label, 'aria-haspopup': 'listbox', disabled: () => enabled ? !enabled() : false,
    onclick() {
      const now = untracked(at)
      menu(untracked(list).map((o, i) => ({ title: o.item ?? o.title, note: o.note, enabled: true, checked: i === now, selectable: true, selected: i === now, run: () => choose(i, o) })), b, { side: 'over', level: levelOf(b) })
    },
    onkeydown(e) {
      const d = { ArrowDown: 1, ArrowUp: -1 }[e.key]
      if (!d) return
      e.preventDefault(); e.stopPropagation()
      const all = untracked(list), i = clamp(untracked(at) + d, 0, all.length - 1)
      if (all[i]) choose(i, all[i])
    }
  }, two ? h('span', h('b', () => list()[at()]?.title ?? ''), h('small', () => list()[at()]?.note ?? '')) : words(() => list()[at()]?.title, { order: at, around: () => b }), icon('down', 16))
  return b
}

// two to four short words next to each other, the ink slides to the chosen one, or is pulled there
export function segments(label, options, get, set, { enabled = () => true } = {}) {
  const host = h('div.segments', { role: 'radiogroup', 'aria-label': label })
  const slide = glide(host)
  const list = options.map(option)
  const go = (i, v) => { headed(i - list.findIndex(o => o.value === untracked(get))); set(v) }
  const buttons = list.map((o, i) => h('button', {
    role: 'radio', disabled: () => !enabled(o.value), 'aria-checked': () => String(get() === o.value), tabindex: () => get() === o.value || (!list.some(x => x.value === get()) && !i) ? 0 : -1,
    onclick: () => go(i, o.value),
    onkeydown(e) {
      const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]
      if (!d) return
      e.preventDefault(); e.stopPropagation()
      const next = list[(i + d + list.length) % list.length]
      if (!enabled(next.value)) return
      go(list.indexOf(next), next.value)
      buttons[list.indexOf(next)].focus()
    }
  }, o.title))
  host.append(...buttons)
  const pull = byHand(host, slide, buttons, i => { if (list[i].value !== untracked(get)) go(i, list[i].value) }, () => settle())
  // pages that aren't shown yet have no size, so it settles again once they do
  const settle = () => { if (pull.on) return; pull.free(); const b = buttons[list.findIndex(o => o.value === untracked(get))]; slide(b?.offsetWidth ? b : null) }
  effect(() => { get(); requestAnimationFrame(settle) })
  const watch = new ResizeObserver(settle)
  watch.observe(host)
  onCleanup(() => watch.disconnect())
  return host
}

// one of a few longer sentences
export function choices(label, options, get, set) {
  const list = options.map(option)
  const host = h('div.choices', { role: 'radiogroup', 'aria-label': label }, list.map((o, i) => h('button.choice', {
    role: 'radio', 'aria-checked': () => String(get() === o.value), tabindex: () => get() === o.value || (!list.some(x => x.value === get()) && !i) ? 0 : -1, onclick: () => set(o.value),
    onkeydown(e) {
      const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]
      if (!d) return
      e.preventDefault(); e.stopPropagation()
      const n = (i + d + list.length) % list.length
      set(list[n].value)
      host.children[n].focus()
    }
  }, h('i'), h('span', o.title))))
  return host
}

// the one colour everything else goes without
export function tints() {
  const api = () => engine('api'), list = untracked(() => api()?.signalColors) ?? []
  const host = h('div.tints', { role: 'radiogroup', 'aria-label': 'Color' }, list.map((c, i) => h('button.tint', {
    role: 'radio', 'aria-label': c.name, 'data-tip': c.name[0].toUpperCase() + c.name.slice(1), style: { '--c': c.pastel },
    'aria-checked': () => String(api()?.signalColor === c.name), tabindex: () => api()?.signalColor === c.name ? 0 : -1, onclick: () => api().$put('signalColor', c.name),
    onkeydown(e) {
      const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
      if (!d) return
      e.preventDefault(); e.stopPropagation()
      const n = (i + d + list.length) % list.length
      api().$put('signalColor', list[n].name)
      host.children[n].focus()
    }
  }, h('i'))))
  const show = blobs([...host.children])
  effect(() => { const i = list.findIndex(c => c.name === api()?.signalColor); untracked(() => show(i)) })
  return host
}

// a form on its way out has nothing left to save to
export const leaving = el => !!el.closest('[data-gone]')

export function number(label, get, set, { min = -Infinity, max = Infinity, step = 1, digits = 0, unit = '', enabled = () => true, live = true } = {}) {
  const round = v => +clamp(v, min, max).toFixed(digits)
  const text = () => String(+(+get() || 0).toFixed(digits))
  const commit = v => { if (Number.isFinite(v)) set(round(v)); input.value = untracked(text) }
  const nudge = d => commit((untracked(get) || 0) + d)
  let held = 0
  const hold = d => ({
    tabindex: -1, disabled: () => !enabled(),
    onpointerdown(e) { if (e.button) return; e.preventDefault(); nudge(d); held = setTimeout(() => { held = setInterval(() => nudge(d), 60) }, 380) },
    onpointerup: drop, onpointerleave: drop, onpointercancel: drop
  })
  function drop() { clearTimeout(held); clearInterval(held); held = 0 }
  const input = h('input.num', {
    'aria-label': label, inputMode: 'decimal', spellcheck: false, disabled: () => !enabled(),
    onfocus() { input.select() },
    onblur() { if (!leaving(input)) commit(parseFloat(input.value.replace(',', '.'))) },
    onkeydown(e) {
      const d = { ArrowUp: 1, ArrowDown: -1, PageUp: 10, PageDown: -10 }[e.key]
      if (d) { nudge(d * step); e.preventDefault(); e.stopPropagation() }
      if (e.key === 'Enter') { commit(parseFloat(input.value.replace(',', '.'))); input.select() }
    }
  })
  effect(() => { const t = text(); if (document.activeElement !== input || live) input.value = t })
  return h('div.number', { class: () => enabled() ? '' : 'off', onwheel(e) { if (!untracked(enabled) || document.activeElement !== input) return; e.preventDefault(); nudge(-Math.sign(e.deltaY) * step) } },
    h('button', { 'aria-hidden': 'true', ...hold(-step) }, icon('min', 16)), input, unit ? h('em', unit) : null, h('button', { 'aria-hidden': 'true', ...hold(step) }, icon('plus', 16)))
}

export function text(label, get, set, { hint = '', live = false, readOnly = false, onenter } = {}) {
  const input = h('input.text', {
    'aria-label': label, placeholder: hint, spellcheck: false, readOnly,
    oninput() { if (live) set(input.value) },
    onblur() { if (!live && !leaving(input)) set(input.value) },
    onkeydown(e) { if (e.key === 'Enter') { if (!live) set(input.value); onenter?.(input.value) } }
  })
  const ends = softEnds(input)
  effect(() => { const t = get() ?? ''; if (document.activeElement !== input) { input.value = t; ends() } })
  return input
}

export function path(label, get, set, browse) {
  return h('div.path', text(label, get, set), h('button.btn.line', { onclick: async () => { const p = await browse(); if (p) set(p) } }, 'Browse'))
}

// label on the left, control on the right
export function row(label, control, { note, when, tall = false } = {}) {
  const el = h('div.entry' + (tall ? '.tall' : ''), h('div.label', typeof label === 'function' ? words(label) : h('span', label), note ? h('small', note) : null), h('div.control', control))
  if (!when) return el
  let on = null
  effect(() => {
    const is = !!when(), first = on === null
    if (is === on) return
    on = is
    const put = () => { el.style.display = on ? '' : 'none' }
    if (first) put()
    else untracked(() => stir(el, look => { comes(el); is ? put() : goes(el, look, put) }))
  })
  return el
}
export const switchRow = (label, get, set, more) => row(label, toggle(label, get, set), more)
// a second one records at the same time. off says what it is for, two shows name and brand under each other
export function secondMic(off, { two = false, show = m => m, again } = {}) {
  const list = signal([])
  const load = async () => list(await engine('api')?.$call('secondMicrophones') ?? [])
  effect(() => { again?.(); untracked(load) })
  // pulled out or used as the first one already, then it's off
  const get = () => { const id = engine('api')?.secondMicrophone; return list().some(m => m.value === id) ? id : '' }
  return pick('Second microphone', () => [{ title: off, item: 'Off', value: '' }, ...list().map(m => show(m))], get, v => engine('api').$put('secondMicrophone', v), { two })
}
export const computerSound = () => switchRow('Record computer sound', () => engine('api')?.computerSound, v => engine('api').$put('computerSound', v))

export function part(title, ...rows) {
  return h('section.part', title ? h('h2', title) : null, rows)
}

// small drawings of what happens to the clips, a before and an after that moves
export function picture(kind) {
  // the whole window, very small
  if (kind === 'light' || kind === 'dark') return h('div.picture.mini.' + kind, { 'aria-hidden': 'true' }, h('b'), h('i'), h('i'), h('u'), h('em'))
  const parts = {
    leave: [[4, 14, 30], [66, 14, 30]], close: [[4, 14, 30], [66, 14, 30, -28]],
    over: [[4, 14, 34], [44, 14, 52], [30, 14, 34, 0, 1]], push: [[4, 14, 34], [44, 14, 40, 30], [40, 14, 28, 0, 1]],
    colorful: [[4, 6, 44], [52, 6, 44]], classic: [[4, 6, 44], [52, 6, 44]]
  }[kind]
  const el = h('div.picture.' + kind, { 'aria-hidden': 'true' }, parts.map(([x, y, w, dx = 0, ink]) => h(ink ? 'i.new' : dx ? 'i.moves' : 'i', { style: { left: x + '%', width: w + '%', '--dx': dx / w * 100 + '%' } })))
  if (kind === 'colorful' || kind === 'classic') [...el.children].forEach((x, n) => { x.innerHTML = `<svg viewBox="0 0 60 32" preserveAspectRatio="none"><path d="${Array.from({ length: 24 }, (_, i) => { const a = 1.5 + 10 * Math.abs(Math.sin(i * .83 + n * 2) * Math.sin(i * .31 + 1 + n)); return `M${3.5 + i * 2.3} ${16 - a}v${2 * a}` }).join('')}"/></svg>` })
  if (kind === 'leave' || kind === 'close') el.append(h('i.cut', { style: { left: '37%', width: '26%' } }))
  return el
}
export function cards(label, options, get, set) {
  const host = h('div.cards', { role: 'radiogroup', 'aria-label': label }, options.map((o, i) => h('button.card', {
    role: 'radio', 'aria-checked': () => String(get() === o.value), tabindex: () => get() === o.value || (!options.some(x => x.value === get()) && !i) ? 0 : -1, onclick: () => set(o.value),
    onkeydown(e) {
      if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return
      e.preventDefault(); e.stopPropagation()
      const n = (i + (e.key === 'ArrowRight' ? 1 : -1) + options.length) % options.length
      set(options[n].value); host.children[n].focus()
    }
  }, o.draw ? o.draw() : picture(o.picture), h('span', o.title))))
  return host
}

export function finder(hint, query) {
  return h('label.find', icon('search', 18), h('input', { placeholder: hint, 'aria-label': hint, spellcheck: false, value: untracked(query), oninput: e => query(e.target.value || '') }))
}
