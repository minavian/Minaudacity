import { h, effect, engine, scope, signal, untracked, connect, connected, emitPage, animate, motion, still, onPage } from './core.js'
import { icon, button, menu, glide, closePopups, popupOpen, prettyKeys, movesWindow, whole, byHand } from './kit.js'
import { action, dispatch } from './actions.js'
import { stage, openEffects } from './stage.js'
import { deck } from './deck.js'
import { sequences } from './keys.js'
import { sheets, sheetOpen, sheetKey } from './sheets.js'
import { side, historyOpen } from './side.js'
import { home } from './home.js'
import { simplePage, firstWords, record, key } from './simple.js'
import { knob } from './knob.js'
import { tune, tuning } from './tune.js'
import { smoothTyping } from './typing.js'
import { look, parting, parted } from './update.js'

const PROJECT = 'audacity://project'
const shell = () => engine('shell')
const api = () => engine('api')
const simple = () => !!api()?.simple

// ---- shape of the window, square when it fills the screen
const pulls = ['t', 'b', 'l', 'r', 'tl', 'tr', 'bl', 'br'].map(c => h('div.pull.' + c, { onpointerdown: e => { if (!e.button) { e.preventDefault(); emitPage('window.resize', c) } } }))
document.body.append(...pulls)
function shape() {
  const s = shell(), [round, wide, high] = (s?.shape ?? '').split(' ').map(Number), px = devicePixelRatio
  if (!high) return
  // at odd sizes the engine makes the page up to a pixel bigger than the place it has, while the window gets another size the two don't fit at all
  const own = document.documentElement.getBoundingClientRect(), st = document.documentElement.style
  const over = (is, has) => Math.abs(is * px - has) < 2 ? is - has / px + 'px' : '0px'
  st.setProperty('--round', round / px + 'px')
  st.setProperty('--gap', whole(10) + 'px')
  st.setProperty('--r3', (round ? Math.max(8, round / px - whole(10)) : 26) + 'px')
  st.setProperty('--ox', over(own.width, wide))
  st.setProperty('--oy', over(own.height, high))
  for (const p of pulls) p.hidden = s.maximized || s.fullScreen
}
effect(shape)
addEventListener('resize', shape)

// ---- closing, like windows does it w/ its own windows: a quick fade while it gets a bit smaller. the edge and the background belong to it, so it's the whole page
let leaves = null
onPage('window.leave', () => {
  leaves = document.documentElement.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.95)' }], { duration: still.peek() ? 0 : 160, easing: 'cubic-bezier(.3,0,.6,1)', fill: 'forwards' })
  leaves.finished.then(() => emitPage('window.left'), () => {})
})
onPage('window.back', () => { leaves?.cancel(); leaves = null })

// ---- title bar
const menus = h('nav.menus', { role: 'menubar', 'aria-label': 'Menu' })
const glideMenus = glide(menus, 'button')
let openAt = -1

function openMenu(i, focusFirst = false) {
  const b = [...menus.querySelectorAll('button')].filter(x => x.style.display !== 'none')
  const n = (i + b.length) % b.length
  const el = b[n], item = el.$item
  if (openAt === n) return
  openAt = n
  glideMenus(el)
  menu(item.subitems ?? [], el, {
    focusFirst, arrows: d => { openAt = -1; openMenu(n + d, true) },
    pick: x => pickMenu(x),
    onclose: () => { el.classList.remove('open'); el.setAttribute('aria-expanded', 'false'); if (openAt === n) openAt = -1 }
  })
  openAt = n
  el.classList.add('open')
  el.setAttribute('aria-expanded', 'true')
}

// a few entries turn page parts on and off, the rest belongs to the engine
function pickMenu(x) {
  const id = x.$p.id
  if (id === 'toggle-effects') { const s = engine('effectsSection'); if (s) { historyOpen(false); return s.$put('showEffectsSection', !s.$p.showEffectsSection) } }
  if (tune.busy) return
  tune.launch(id)
  engine('menu').$do('handleMenuItem', id)
}

effect(() => {
  const items = (engine('menu')?.items ?? []).filter(i => i?.id)
  menus.querySelectorAll('button').forEach(b => b.remove())
  for (const [i, item] of items.entries()) {
    const b = h('button', { role: 'menuitem', tabindex: i ? -1 : 0, 'aria-haspopup': 'menu', innerHTML: '' })
    // letter to press w/ alt comes underlined from the engine
    const [, a, k, z] = (item.$p.titleWithMnemonicUnderline || '').match(/^(.*)<u>(.)<\/u>(.*)$/) ?? [null, item.$p.title, '', '']
    b.append(a, k ? h('u', k) : '', z)
    b.$item = item
    b.$key = k.toLowerCase()
    b.addEventListener('pointerdown', e => { if (e.button === 0 && openAt !== i) { e.preventDefault(); openMenu(i) } })
    b.addEventListener('pointerenter', () => { if (openAt >= 0 && openAt !== i) openMenu(i) })
    b.addEventListener('keydown', e => {
      const all = [...menus.querySelectorAll('button')].filter(x => x.style.display !== 'none')
      if (e.key === 'ArrowRight') all[(i + 1) % all.length].focus()
      else if (e.key === 'ArrowLeft') all[(i + all.length - 1) % all.length].focus()
      else if (['ArrowDown', 'Enter', ' '].includes(e.key)) openMenu(i, true)
      else if (e.key === 'Escape') { b.blur(); menus.classList.remove('keys') }
      else return
      e.preventDefault(); e.stopPropagation()
    })
    menus.append(b)
  }
  requestAnimationFrame(fitMenus)
})

// menus that don't fit go behind the dots
const others = h('button.others', { role: 'menuitem', tabindex: -1, 'aria-haspopup': 'menu', 'aria-label': 'More menus' }, icon('more', 18))
others.addEventListener('pointerdown', e => { if (e.button === 0) { e.preventDefault(); openMenu(-1) } })
others.addEventListener('pointerenter', () => { if (openAt >= 0) openMenu(-1) })
function fitMenus() {
  const all = [...menus.querySelectorAll('button:not(.others)')]
  others.remove()
  for (const b of all) b.style.display = ''
  let room = menus.parentElement.clientWidth - menus.offsetLeft - 6
  if (all.reduce((w, b) => w + b.offsetWidth, 0) <= room) return
  room -= 38
  const rest = all.filter(b => (room -= b.offsetWidth) < 0)
  for (const b of rest) b.style.display = 'none'
  others.$item = { subitems: rest.map(b => ({ title: b.$item.$p.title, enabled: true, subitems: untracked(() => b.$item.subitems) })) }
  menus.append(others)
}

function projectTitle() {
  const name = api()?.projectName ?? ''
  return /[\\/]/.test(name) || /unsaved$/.test(name) ? 'Untitled' : name || 'Untitled'
}

const homeTab = h('button', { class: () => shell()?.page !== PROJECT ? 'here' : '', 'aria-current': () => shell()?.page !== PROJECT ? 'page' : null, onclick: () => go('home') }, 'Home')
const projectTab = h('button', { class: () => shell()?.page === PROJECT ? 'here' : '', 'aria-current': () => shell()?.page === PROJECT ? 'page' : null, disabled: () => !api()?.hasProject, onclick: () => go('project') },
  () => projectTitle(), h('i.unsaved', { style: () => ({ display: api()?.needSave && api()?.hasProject ? '' : 'none' }), role: 'img', 'aria-label': 'Unsaved changes' }))
const switcher = h('nav.switcher', { 'aria-label': 'Pages' }, homeTab, projectTab)
const slide = glide(switcher)
const reslide = () => { if (pull.on) return; pull.free(); slide(untracked(() => shell()?.page) === PROJECT ? projectTab : homeTab) }
const pull = byHand(switcher, slide, [homeTab, projectTab], i => { if ((untracked(() => shell()?.page) === PROJECT ? 1 : 0) !== i) go(i ? 'project' : 'home') }, () => reslide())
effect(() => { projectTitle(); api()?.needSave; api()?.hasProject; shell()?.page; requestAnimationFrame(reslide) })
document.fonts?.ready.then(reslide)
new ResizeObserver(() => switcher.offsetWidth && reslide()).observe(switcher)   // it is hidden in simple mode and has no size there

function go(page) { emitPage('page.open', 'audacity://' + page) }

const inProject = () => shell()?.page === PROJECT
const theme = button('sun', 'Light or dark', () => api().$put('dark', !api().$p.dark), { cls: '.quiet', size: 18 })
effect(() => { theme.replaceChildren(icon(api()?.dark ? 'sun' : 'moon', 18)); animate(theme.firstChild, [{ transform: 'rotate(-70deg) scale(.5)', opacity: 0 }, { transform: 'none', opacity: 1 }], motion.slow) })
const undoRow = n => engine('undoRedo')?.$rows.map(r => r.item ?? r.itemRole)[n]
const undo = (n, name, label) => button(name, label, () => untracked(() => undoRow(n))?.$do('activate'), { cls: '.quiet', size: 18, enabled: () => undoRow(n)?.enabled, 'data-keys': () => prettyKeys(undoRow(n)?.shortcuts) })
const only = el => { effect(() => { el.style.display = inProject() ? '' : 'none' }); return el }

const bar = h('header.bar',
  h('div.left', icon('mark', 22), switcher, menus),
  h('div.right',
    only(undo(0, 'undo', 'Undo')), only(undo(1, 'redo', 'Redo')),
    only(button('effects', 'Effects', () => { historyOpen(false); const s = engine('effectsSection'); s.$put('showEffectsSection', !s.$p.showEffectsSection) }, { cls: '.quiet', size: 18, on: () => engine('effectsSection')?.showEffectsSection && !historyOpen() })),
    only(button('history', 'History', () => historyOpen(!historyOpen.peek()), { cls: '.quiet', size: 18, on: () => historyOpen() })),
    only(button('share', 'Share audio', () => dispatch('file-share-audio'), { cls: '.quiet', size: 18 })),
    button('orb', 'Simple mode', () => api().$put('simple', true), { cls: '.quiet', size: 18 }),
    theme, h('span.seat')))
new ResizeObserver(fitMenus).observe(bar.firstChild)
effect(() => { bar.classList.toggle('plain', simple()); requestAnimationFrame(fitMenus) })
movesWindow(bar)

// ---- pages, the old one leaves while the new one comes in
const page = h('div.page')
// the pulse and the round button wait till somebody can see them, see .waits in style.css
document.documentElement.classList.add('waits')
onPage('page.shown', () => document.documentElement.classList.remove('waits'))
const round = knob(pickMenu)
document.getElementById('app').append(bar, page)
const asked = signal(false)
document.getElementById('app').after(tune.el, ...sheets(asked, round), round.el)
effect(() => {
  // the round button stays usable, the rest waits
  const busy = asked() || tuning()
  page.inert = busy
  for (const el of [...bar.firstChild.children, ...bar.lastChild.children]) el.inert = busy
  document.documentElement.classList.toggle('asked', busy)
})

let shown = null
function show(name) {
  if (shown?.name === name) return
  closePopups()
  const old = shown
  const s = scope(() => {
    if (name === 'home') return home()
    if (name === 'simple') return simplePage()
    const st = stage()
    return h('main.project', h('div.stage', st.head, st.area, side()), deck())
  })
  shown = { name, ...s }
  page.append(s.value)
  const d = name === 'home' ? -1 : 1
  // the other mode comes up from below, or lifts off
  if (old && [name, old.name].includes('simple')) {
    const up = name !== 'simple'
    old.value.style.pointerEvents = 'none'
    old.value.inert = true
    old.value.style.zIndex = up ? 0 : 2
    animate(old.value, up ? [{ opacity: 1 }, { opacity: 0 }] : [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(40px)' }], motion.base, { easing: motion.out, fill: 'forwards' }).finished.then(() => { old.dispose(); old.value.remove() }, () => {})
    animate(s.value, up ? [{ opacity: 0, transform: 'translateY(56px)' }, { opacity: 1, transform: 'none' }] : [{ opacity: 0, transform: 'scale(.985)' }, { opacity: 1, transform: 'none' }], motion.slow * 1.2)
    return
  }
  if (old) {
    old.value.style.pointerEvents = 'none'
    old.value.inert = true
    animate(old.value, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translateX(${-d * 28}px)` }], motion.base, { easing: motion.out }).finished.then(() => { old.dispose(); old.value.remove() }, () => {})
  }
  if (old && name !== 'home') animate(s.value, [{ opacity: 0, transform: `translateX(${d * 36}px)` }, { opacity: 1, transform: 'none' }], motion.slow)
}
let plainly = false
effect(() => {
  if (!connected() || !shell() || !api()) return
  const p = shell().page, plain = simple(), open = api().hasProject
  // there is no home here, coming over from it shows the open project, any other time the engine does that
  if (plain && !plainly && open && p !== PROJECT) go('project')
  plainly = plain
  untracked(() => show(plain ? 'simple' : p === PROJECT ? 'project' : 'home'))
})

// ---- advanced mode asks its few questions the first time it's there, once it stands still, then about plugins if there are new ones.
// simple mode asks nothing
let greets = 0
effect(() => {
  const a = api()
  clearTimeout(greets)
  if (!connected() || !shell() || !a || a.simple) return
  const next = a.greeted === false ? () => emitPage('page.open', 'audacity://firstLaunchSetup') : () => a.$do('askAboutNewPlugins')
  const ask = () => { greets = 0; if (sheetOpen() || tuning.peek()) greets = setTimeout(ask, 600); else next() }
  greets = setTimeout(ask, still.peek() ? 0 : 700)
})

// ---- a newer version, looked for once a day when the start is long over
let looks = 0
effect(() => { if (connected() && api() && !looks) looks = setTimeout(look, 5000) })
parting()

// ---- look
// while the page fades between light and dark everything takes its colours from there, a fade of its own on top would come late
function turned() {
  const root = document.documentElement, all = document.getAnimations()
  for (const x of all) if (x.effect?.target !== root && /color|fill|stroke|shadow/.test(x.transitionProperty ?? '')) x.finish()
  if (all.some(x => x.effect?.target === root)) requestAnimationFrame(turned)
}
let dyed = '', dressed = false, paints = 0
// see .blank in style.css, this is for when the app never answers
setTimeout(() => document.documentElement.classList.remove('blank'), 2500)
// the exe has its window up before the page and plays the first look there, w/ what it gets from here
function keepColors(words = null) {
  const root = document.documentElement, look = getComputedStyle(root), g = document.createElement('canvas').getContext('2d')
  // while they fade it's the colour they fade to
  const fades = root.getAnimations(), color = n => fades.find(x => x.transitionProperty === n)?.effect.getKeyframes().at(-1)[n] ?? look.getPropertyValue(n)
  emitPage('page.first', { colors: ['--ground', '--ink', '--pastel'].map(n => (g.fillStyle = color(n), g.fillStyle)).join(' '), words })
}
effect(() => {
  const a = api()
  if (!a) return
  const root = document.documentElement, c = root.classList
  const tint = (a.signalColors ?? []).find(x => x.name === a.signalColor)
  if (c.contains('light') === !!a.dark || (dyed && tint && tint.pastel !== dyed)) requestAnimationFrame(turned)
  c.toggle('light', !a.dark)
  c.toggle('contrast', !!a.highContrast)
  c.toggle('tinted', !a.plainClips)
  if (tint) {
    root.style.setProperty('--pastel', tint.pastel)
    dyed = tint.pastel
  }
  // the first look is just there, only what is changed after it fades, in light mode it came up out of the dark every time
  if (!dressed) {
    dressed = true
    requestAnimationFrame(() => requestAnimationFrame(() => root.style.setProperty('--dye', 'var(--slow)')))
    // the picture w/ them is there after a few more, and it's shown anyway if they never come
    const drawn = () => emitPage('page.drawn'), after = n => requestAnimationFrame(() => n ? after(n - 1) : drawn())
    after(2)
    setTimeout(drawn, 1500)
  }
  c.remove('blank')
  // windows default looks better in its newer cut
  const own = a.fontFamily && !/^Segoe UI( Variable.*)?$/.test(a.fontFamily) ? JSON.stringify(a.fontFamily) + ', ' : ''
  document.documentElement.style.setProperty('--snug', own ? .6 : 1)
  for (const cut of ['Text', 'Display']) document.documentElement.style.setProperty('--' + cut.toLowerCase(), `${own}"Segoe UI Variable ${cut}", "Segoe UI", system-ui, sans-serif`)
  // only what is picked in the preferences, never what windows says
  const quiet = !!a.reducedMotion
  c.toggle('still', quiet)
  // the colours at once, when the window was closed before that the next start came up in the old ones and flipped. the words once nothing moves
  if (paints) keepColors()
  clearTimeout(paints)
  paints = setTimeout(() => keepColors(firstWords()), 2500)
  still(quiet)
})

// ---- keys, matched w/ the engine's own list
const typing = el => el?.matches?.('input,textarea,[contenteditable]')
const OURS = new Set(['Tab', 'Shift+Tab', 'Ctrl+Tab', 'Ctrl+Shift+Tab'])
let altAlone = false

function mods(e) { api()?.$do('setModifiers', e.ctrlKey, e.shiftKey, e.altKey) }

addEventListener('keydown', e => {
  if (parted()) return e.preventDefault()
  if (['Control', 'Shift', 'Alt'].includes(e.key)) {
    if (!e.repeat) mods(e)
    altAlone = e.key === 'Alt' && !e.ctrlKey && !e.shiftKey
    if (e.key === 'Alt') { e.preventDefault(); menus.classList.add('keys') }
    return
  }
  altAlone = false
  if (popupOpen()) return
  if (sheetOpen()) return sheetKey(e)
  if (tuning()) return tune.key(e, e.target === reached)
  if (typing(e.target) && !(e.ctrlKey && e.key.toLowerCase() === 's')) return
  const list = api()?.$p.shortcuts ?? {}
  // no project yet, the record key makes one like the button does
  if (untracked(() => simple() && !api().hasProject) && e.code === 'KeyR' && !e.ctrlKey && !e.altKey && !e.shiftKey) { e.preventDefault(); if (!e.repeat) record(); return }
  // a button reached w/ keys keeps its own keys, one that was only clicked lets them go, space plays then
  if ([' ', 'Enter'].includes(e.key) && e.target.matches?.('button,[role=button]')) {
    if (e.target === reached) return
    e.target.blur()
  }
  if (e.altKey && !e.ctrlKey && e.key.length === 1 && !untracked(simple)) {
    const i = [...menus.querySelectorAll('button')].filter(b => b.style.display !== 'none').findIndex(b => b.$key === e.key.toLowerCase())
    if (i >= 0 && !sequences(e).some(s => s in list)) { e.preventDefault(); return openMenu(i, true) }
  }
  const s = sequences(e).find(s => s in list && !OURS.has(s))
  if (!s) return
  e.preventDefault()
  if (untracked(simple) && s in list && (e.repeat ? ['Space', 'R'].includes(s) : key(s))) return
  if (e.repeat && !list[s]) return
  api().$do('activateShortcut', s)
})
let keyed = false, reached = null
addEventListener('keydown', () => { keyed = true }, true)
const walks = to => { reached = to; document.documentElement.classList.toggle('walks', !!to) }
addEventListener('pointerdown', () => { keyed = false; walks(null) }, true)
addEventListener('focusin', e => walks(keyed ? e.target : null))
addEventListener('keyup', e => {
  if (['Control', 'Shift', 'Alt'].includes(e.key)) mods(e)
  if (e.key === 'Alt') {
    e.preventDefault()
    if (altAlone && !popupOpen() && !untracked(simple)) menus.querySelector('button')?.focus()
    else menus.classList.remove('keys')
  }
  altAlone = false
})
addEventListener('blur', () => { api()?.$do('setModifiers', false, false, false); menus.classList.remove('keys') })
addEventListener('pointerdown', () => { altAlone = false; menus.classList.remove('keys') })
addEventListener('contextmenu', e => { if (!typing(e.target)) e.preventDefault() })
for (const n of ['dragover', 'drop']) addEventListener(n, e => e.preventDefault())
document.addEventListener('dragstart', e => e.preventDefault())

effect(() => { engine('api')?.$on('historyRequested', () => untracked(simple) ? emitPage('history.open') : historyOpen(!historyOpen.peek())) })

// the project file keeps a small picture of the tracks
effect(() => {
  engine('api')?.$on('pictureRequested', () => {
    let png = ''
    try {
      const from = document.querySelector('.canvas canvas')
      if (from?.width) {
        const to = document.createElement('canvas'), k = Math.min(1, 960 / from.width)
        to.width = from.width * k; to.height = from.height * k
        const g = to.getContext('2d')
        g.imageSmoothingQuality = 'high'
        g.drawImage(from, 0, 0, to.width, to.height)
        png = to.toDataURL('image/png').split(',')[1]
      }
    } finally { api().$do('setPicture', png) }
  })
})

smoothTyping()
connect()
