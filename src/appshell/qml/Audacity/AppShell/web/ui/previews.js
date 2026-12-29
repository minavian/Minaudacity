import { h, effect, engine, signal, untracked, still, onCleanup } from './core.js'
import { cards } from './form.js'
import { STARTS, startOf } from './starts.js'
import { DIGITS, digitsOf, dial } from './digits.js'

// the starts to choose from, small films of the real thing, and how the time counts, that one is real. only one plays at a time, the one under the pointer or else the picked one

const WAITS = { hush: .93, move: 1.1, ink: 1.03, aperture: 1, breath: 1.33 }     // s, what is shown of it while it waits
const api = () => engine('api')
const heard = (el, name) => new Promise(ok => el.addEventListener(name, ok, { once: true }))
const hue = hex => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)), top = Math.max(r, g, b), d = top - Math.min(r, g, b) || 1
  return 60 * (top === r ? (g - b) / d : top === g ? 2 + (b - r) / d : 4 + (r - g) / d)
}

function film(name, plays) {
  const waits = h('canvas'), video = h('video', { muted: true, loop: true, playsInline: true, tabindex: -1 }), el = h('div.picture.film', { 'aria-hidden': 'true' }, video, waits)
  const there = signal(false)
  let url = '', turn = 0, rest = 0
  async function load(file) {
    const mine = ++turn, blob = await fetch(file).then(r => r.ok ? r.blob() : null, () => null)
    if (!blob || mine !== turn) return
    there(false)
    URL.revokeObjectURL(url)
    video.src = url = URL.createObjectURL(blob)
    await heard(video, 'loadeddata')
    video.currentTime = WAITS[name]
    await heard(video, 'seeked')
    if (mine !== turn) return
    waits.width = video.videoWidth; waits.height = video.videoHeight
    waits.getContext('2d').drawImage(video, 0, 0)
    there(true)
  }
  effect(() => { const file = `start-${name}-${api()?.dark ? 'dark' : 'light'}.webm`; untracked(() => load(file)) })
  effect(() => {
    const on = there() && plays()
    el.classList.toggle('plays', on)
    clearTimeout(rest)
    if (!on) rest = setTimeout(() => video.pause(), 260)
    else if (video.paused) { video.currentTime = 0; video.play().catch(() => {}) }
  })
  // they were filmed in pink
  effect(() => {
    const list = api()?.signalColors ?? [], now = list.find(c => c.name === api()?.signalColor)
    el.style.filter = now && now !== list[0] ? `hue-rotate(${Math.round(hue(now.pastel) - hue(list[0].pastel))}deg)` : ''
  })
  onCleanup(() => { ++turn; clearTimeout(rest); video.pause(); URL.revokeObjectURL(url) })
  return el
}

// the time itself, running. it begins shortly before the tens turn too
function clock(it, plays) {
  const { el, set } = dial({}, it)
  let t = 8.2, last = 0, frame = 0
  const step = now => { t += Math.min(100, now - last) / 1000; last = now; set(t); frame = requestAnimationFrame(step) }
  set(t)
  effect(() => {
    cancelAnimationFrame(frame)
    if (plays()) { last = performance.now(); frame = requestAnimationFrame(step) }
  })
  onCleanup(() => cancelAnimationFrame(frame))
  return h('div.picture.counts', { 'aria-hidden': 'true' }, el)
}

export const startCards = () => moving('Start animation', STARTS, film, () => startOf(api()?.startAnimation).value, v => api().$put('startAnimation', v))
export const digitCards = () => moving('Number animation', DIGITS, (value, plays) => clock(digitsOf(value), plays), () => digitsOf(api()?.numberAnimation).value, v => api().$put('numberAnimation', v))

function moving(label, all, draw, get, set) {
  const over = signal(''), seen = signal(false)
  const host = cards(label, all.map(({ title, value }) => ({ title, value, draw: () => draw(value, () => seen() && !still() && (over() || get()) === value) })), get, set)
  ;[...host.children].forEach((c, i) => {
    c.addEventListener('pointerenter', () => over(all[i].value))
    c.addEventListener('pointerleave', () => over(''))
  })
  const watch = new IntersectionObserver(it => seen(it.at(-1).isIntersecting))
  watch.observe(host)
  onCleanup(() => watch.disconnect())
  return host
}
