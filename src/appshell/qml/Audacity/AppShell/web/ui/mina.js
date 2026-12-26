import { h, emitPage } from './core.js'

const PORTFOLIO = 'https://minavian.com', SITE = 'https://minaudacity.minavian.com'
// the logo by itself, w/o the square of the icon
const LOGO = '<svg viewBox="24 90 208 70" aria-hidden="true"><circle cx="48" cy="128" r="24"/><circle cx="208" cy="128" r="24"/><path d="M89 111C91.3 134.4 96.8 150 108.5 150C120.2 150 118.2 100 128 100C137.8 100 135.8 150 147.5 150C159.2 150 164.7 134.4 167 111"/></svg>'
const FACES = [':3', '>w<', '^w^', 'uwu', '<3']

// a name on a highlight, point at it and a little face shows up next to it, press it and it's another one.
// in the app the engine opens the browser, on the website it's a real link
export function mina() {
  const spot = h('span.m-faces', { 'aria-hidden': 'true' })
  let n = -1, now = null, since = 0
  const leave = up => {
    const old = now
    now = null
    if (!old) return
    old.classList.remove('on')
    old.classList.toggle('off', up)
    setTimeout(() => old.remove(), 500)
  }
  const show = () => {
    // the old one goes first
    const late = now ? 3 : 0
    leave(true)
    n = (n + 1) % FACES.length
    spot.append(now = h('span', [...FACES[n]].map((c, i) => h('i', { style: { '--i': i + late } }, c))))
    now.offsetWidth
    now.classList.add('on')
    since = performance.now()
  }
  const on = {
    onpointerenter: () => now || show(), onpointerleave: () => el.matches(':focus-visible') || leave(false),
    onfocus: () => now || el.matches(':focus-visible') && show(), onblur: () => el.matches(':hover') || leave(false),
    // a finger arrives and presses at once
    onpointerdown: () => performance.now() - since > 120 && show()
  }
  const inside = [h('b', 'Mina Vian'), spot]
  // the website pretends to be the app for the parts it borrows, only the address tells
  const el = location.hostname.startsWith('ui.')
    ? h('button.mina', { 'aria-label': 'Mina Vian, opens the portfolio', onclick: () => emitPage('url.open', PORTFOLIO), ...on }, inside)
    : h('a.mina', { href: PORTFOLIO, target: '_blank', rel: 'noopener', ...on }, inside)
  return el
}

// the logo, press it and it's the website. the website itself has another answer for that, so it says what a press does
export function logo(press) {
  const go = press ?? (location.hostname.startsWith('ui.') ? () => emitPage('url.open', SITE) : null), name = 'Minaudacity, opens the website'
  const el = go ? h('button.logo', { type: 'button', 'aria-label': name, onclick: go }) : h('a.logo', { href: SITE, target: '_blank', rel: 'noopener', 'aria-label': name })
  el.innerHTML = LOGO
  return el
}
