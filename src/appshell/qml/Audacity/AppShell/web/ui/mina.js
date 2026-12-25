import { h, emitPage } from './core.js'

const PORTFOLIO = 'https://minavian.com'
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
