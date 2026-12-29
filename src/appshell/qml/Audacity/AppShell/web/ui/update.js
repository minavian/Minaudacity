import { h, engine, effect, signal, untracked, animate, emitPage, motion } from './core.js'

// what comes from outside: a newer version, and where to write when something is wrong
// Owner: Mina Vian

// goes up w/ every release, also in Minaudacity.iss
export const VERSION = '0.14'
// everything before 1.0 is a beta
export const named = v => v?.startsWith('0.') ? 'beta ' + v : v

const ISSUES = 'https://github.com/minavian/Minaudacity/issues'
const up = () => engine('update')
const is = (...states) => states.includes(up()?.state)
// what an answer from before says would be old by the time the menu opens again
const SAYS = {
  looking: () => 'Looking on GitHub', newest: () => 'You have the newest version', found: v => 'Update to ' + v,
  loading: v => v ? 'Getting ' + v : 'Getting the update', ready: v => 'Install ' + v, asking: v => 'Install ' + v, leaving: v => 'Installing ' + v,
  offline: () => 'GitHub didn’t answer, try again', broken: () => 'That broke off, try again'
}
const LASTS = ['looking', 'found', 'loading', 'ready', 'asking', 'leaving']

// once a day, long after everything moved to its place
export const look = () => up()?.$do('start', VERSION)

// something new nobody has seen yet
const seen = signal('')
export const news = () => is('found', 'ready') && seen() !== up().state + up().version

// one row for all of it. it stays open and says how far it is, and as long as somebody watches it goes all the way by itself
export function updates() {
  const asked = signal(false)
  const says = () => { const s = up()?.state; return SAYS[s] && (asked() || LASTS.includes(s)) ? SAYS[s](named(up().version)) : 'Check for updates' }
  return {
    get title() { return says() },
    get note() { return is('loading') ? Math.round(up().progress * 100) + '%' : '' },
    enabled: true, stay: true,
    run() {
      const s = up()?.state
      asked(true)
      up()?.$do(s === 'found' || s === 'broken' ? 'load' : s === 'ready' ? 'install' : 'look')
    },
    dress(el) {
      if (untracked(news)) seen(untracked(() => up().state + up().version))
      el.classList.add('news')
      let last = null
      effect(() => {
        const now = says()
        if (last !== null && now !== last) animate(el.children[1], [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], 260)
        last = now
      })
      effect(() => {
        el.classList.toggle('new', is('found', 'ready'))
        el.classList.toggle('runs', is('loading', 'asking', 'leaving'))
        el.style.setProperty('--p', is('asking', 'leaving') ? 1 : is('loading') ? up().progress : 0)
      })
      // once, whoever says no to saving isn't asked again
      let was = untracked(() => up()?.state)
      effect(() => { const s = up()?.state; if (s === 'ready' && was === 'loading' && untracked(asked)) up().$do('install'); was = s })
    }
  }
}

// the question about saving says why it comes
export const asksFor = () => untracked(() => is('asking'))

// the app goes and the setup takes its place. nothing can be pressed anymore, all of it fades but the record button, and right there
// the setup goes on, see appupdate.cpp. when it doesn't come everything is back as it was
export const parted = () => untracked(() => is('leaving'))
export function parting() {
  let lid = null
  effect(() => {
    if (is('leaving') === !!lid) return
    if (lid) {
      const old = lid
      lid = null
      animate(old, [{ opacity: getComputedStyle(old).opacity }, { opacity: 0 }], motion.base, { fill: 'forwards' }).finished.then(() => old.remove(), () => {})
      return
    }
    const r = document.querySelector('.simple .disc')?.getBoundingClientRect(), there = r?.width > 8
    const x = there ? r.left + r.width / 2 : innerWidth / 2, y = there ? r.top + r.height / 2 : innerHeight / 2, size = there ? r.width : 72
    const dot = h('i', { style: { left: x - size / 2 + 'px', top: y - size / 2 + 'px', width: size + 'px', height: size + 'px' } })
    const now = lid = h('div.parting', { role: 'status', 'aria-label': 'Updating' }, dot, h('p', 'Updating'))
    document.body.append(now)
    document.activeElement?.blur?.()
    if (!there) animate(dot, [{ scale: 0 }, { scale: 1 }], motion.slow)
    // two pictures later at the earliest, the setup must not come before it
    animate(now, [{ opacity: 0 }, { opacity: 1 }], 200, { easing: 'ease-out' }).finished.then(() => requestAnimationFrame(() => requestAnimationFrame(() => {
      if (lid === now) up()?.$do('covered', x * devicePixelRatio, y * devicePixelRatio, size / 2 * devicePixelRatio)
    })), () => {})
  })
}

export const report = () => ({ title: 'Report a problem', enabled: true, run: () => emitPage('url.open', ISSUES) })
