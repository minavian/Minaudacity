import { h, effect, engine, signal, untracked, still, onCleanup } from './core.js'
import { cards } from './form.js'
import { STARTS, startOf } from './starts.js'

// the starts to choose from, small films of the real thing. only one plays at a time, the one under the pointer or else the picked one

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

export function startCards() {
  const over = signal(''), seen = signal(false), get = () => startOf(api()?.startAnimation).value
  const host = cards('Start animation', STARTS.map(({ title, value }) => ({ title, value, draw: () => film(value, () => seen() && !still() && (over() || get()) === value) })), get, v => api().$put('startAnimation', v))
  host.classList.add('films')
  ;[...host.children].forEach((c, i) => {
    c.addEventListener('pointerenter', () => over(STARTS[i].value))
    c.addEventListener('pointerleave', () => over(''))
  })
  const watch = new IntersectionObserver(all => seen(all.at(-1).isIntersecting))
  watch.observe(host)
  onCleanup(() => watch.disconnect())
  return host
}
