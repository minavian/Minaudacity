import { h, animate, engine, untracked, still } from './core.js'

// how a digit of the time turns into the next one, picked in the preferences
// Owner: Mina Vian

// one comes in as the other goes, both in the same place
const swap = (old, face, from, to, time, more = {}, rest = {}) => {
  animate(old, [{ opacity: 1, ...rest }, { opacity: 0, ...to }], time, { fill: 'both', ...more, ...more.old })
  return animate(face, [{ opacity: 0, ...from }, { opacity: 1, ...rest }], time, { fill: 'backwards', ...more, ...more.face })
}

// each gets the old digit, the new one, 1 for counting up and -1 for down, and whether there's only a moment for it
function slide(old, face, d, quick) {
  const time = quick ? 95 : 300
  animate(old, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translateY(${-.42 * d}em)` }], time * .45, { easing: 'linear', fill: 'both' })
  return animate(face, quick ? [{ opacity: .1, transform: `translateY(${.6 * d}em)` }, { opacity: 1, transform: 'none' }]
    : [{ opacity: 0, transform: `translateY(${.5 * d}em)` }, { opacity: 0, transform: `translateY(${.36 * d}em)`, offset: .14 }, { opacity: 1, transform: `translateY(${-.05 * d}em)`, offset: .66 }, { opacity: 1, transform: 'none' }], time, quick ? { easing: 'linear' } : {})
}

// it goes out of focus and the next one comes into it
function blur(old, face, d, quick) {
  const far = { filter: `blur(${quick ? .07 : .2}em)` }
  return swap(old, face, far, far, quick ? 95 : 420, { easing: quick ? 'linear' : 'cubic-bezier(.3,0,.3,1)' }, { filter: 'blur(0em)' })
}

// the digits sit on a wheel, like the ones of an old counter. the quick ones run on w/o a stop
function wheel(old, face, d, quick) {
  const at = a => `perspective(5em) translateZ(-.72em) rotateX(${a}deg) translateZ(.72em)`
  return swap(old, face, { transform: at(-78 * d) }, { transform: at(78 * d) }, quick ? 100 : 460, { easing: quick ? 'linear' : 'cubic-bezier(.45,.05,.2,1)' }, { transform: at(0) })
}

// a flap w/ the old upper half falls over and has the new lower half on its back, like the boards at a station.
// there's no card behind it, so what lies under the flap only shows where the flap isn't
const STEPS = 20
function flip(old, face, d, quick) {
  const time = quick ? 95 : 380, top = 'inset(-1em -1em 50% -1em)', low = 'inset(50% -1em -1em -1em)'
  const flap = (of, clip) => { const el = h('i', { 'aria-hidden': 'true' }, of.textContent); el.dataset.gone = ''; el.style.clipPath = clip; old.after(el); return el }
  // counting down it goes the other way, from the lower half to the upper one
  const [first, second] = d > 0 ? [top, low] : [low, top], a = flap(old, first), b = flap(face, second)
  const under = open => d > 0 ? `inset(-1em -1em ${(100 - 50 * open).toFixed(2)}% -1em)` : `inset(${(100 - 50 * open).toFixed(2)}% -1em -1em -1em)`
  const left = shut => d > 0 ? `inset(${(50 + 50 * shut).toFixed(2)}% -1em -1em -1em)` : `inset(-1em -1em ${(50 + 50 * shut).toFixed(2)}% -1em)`
  const frames = make => Array.from({ length: STEPS + 1 }, (_, i) => { const t = i / STEPS, turned = t * t * (3 - 2 * t) * Math.PI; return make(Math.cos(turned)) })
  const run = (el, make, fill = 'both') => animate(el, frames(make), time, { easing: 'linear', fill })
  run(a, c => ({ transform: `scaleY(${Math.max(0, c).toFixed(4)})`, visibility: c > 0 ? 'visible' : 'hidden' }))
  run(b, c => ({ transform: `scaleY(${Math.max(0, -c).toFixed(4)})`, visibility: c < 0 ? 'visible' : 'hidden' }))
  run(old, c => ({ clipPath: left(Math.max(0, -c)) }))
  return run(face, c => ({ clipPath: under(1 - Math.max(0, c)) }), 'backwards')
}

// the old one comes closer and is gone, the next one was behind it
function zoom(old, face, d, quick) {
  const near = { transform: `scale(${quick ? 1.2 : 1.55})` }, far = { transform: `scale(${quick ? .8 : .5})` }
  return swap(old, face, d > 0 ? far : near, d > 0 ? near : far, quick ? 95 : 380, quick ? { easing: 'linear' } : { old: { easing: 'cubic-bezier(.3,0,.6,1)', duration: 240 } }, { transform: 'scale(1)' })
}

export const DIGITS = [
  { title: 'Slide', value: 'slide', plays: slide },
  { title: 'Blur', value: 'blur', plays: blur },
  { title: 'Wheel', value: 'wheel', plays: wheel },
  { title: 'Flip', value: 'flip', plays: flip },
  { title: 'Zoom', value: 'zoom', plays: zoom }
]
export const digitsOf = name => DIGITS.find(d => d.value === name) ?? DIGITS[0]

// ---- a digit turns over to the next one, too quick for the eye it only changes
export function turn(cell, c, up = true, by = digitsOf(untracked(() => engine('api')?.numberAnimation))) {
  const now = performance.now(), since = now - (cell.$turned ?? -1e9)
  let face = cell.$face
  if (!face) { face = cell.$face = h('i', cell.textContent); cell.replaceChildren(face) }
  if (face.textContent === c) return
  cell.$turned = now
  if (since < 85 || still.peek() || !cell.isConnected) { face.textContent = c; return }
  for (const x of cell.querySelectorAll('[data-gone]')) x.remove()
  for (const a of face.getAnimations()) a.cancel()
  const old = face
  old.dataset.gone = ''
  cell.$face = face = h('i', c)
  cell.append(face)
  const gone = () => { if (cell.$face === face) for (const x of cell.querySelectorAll('[data-gone]')) x.remove() }
  by.plays(old, face, up ? 1 : -1, since < 240).finished.then(gone, () => {})
}

// ---- the time as simple mode shows it, minutes and up only when there are some. by says how it turns, else it's the picked one
export function dial(props, by) {
  const el = h('div.time.num', props)
  let cells = [], shape = '', shown = '', was = 0
  function set(t) {
    t = Math.max(0, t) + 1e-6
    const p = (v, n) => String(Math.floor(v)).padStart(n, '0')
    const text = (t >= 3600 ? p(t / 3600, 1) + ':' + p(t / 60 % 60, 2) : p(t / 60, 1)) + ':' + p(t % 60, 2) + '.' + p(t * 1000 % 1000, 3)
    if (text === shown) return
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
    for (let i = 0; i < text.length; ++i) if (shown[i] !== text[i]) cells[i].tagName === 'B' ? turn(cells[i], text[i], up, by) : cells[i].textContent = text[i]
    shown = text
  }
  return { el, set }
}
