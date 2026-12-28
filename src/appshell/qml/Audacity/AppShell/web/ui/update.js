import { engine, effect, signal, untracked, animate, emitPage } from './core.js'

// what comes from outside: a newer version, and where to write when something is wrong
// Owner: Mina Vian

// goes up w/ every release, also in Minaudacity.iss
export const VERSION = '0.10'
// everything before 1.0 is a beta
export const named = v => v?.startsWith('0.') ? 'beta ' + v : v

const ISSUES = 'https://github.com/minavian/Minaudacity/issues'
const up = () => engine('update')
const is = (...states) => states.includes(up()?.state)
// what an answer from before says would be old by the time the menu opens again
const SAYS = {
  looking: () => 'Looking on GitHub', newest: () => 'You have the newest version', found: v => 'Update to ' + v,
  loading: v => v ? 'Getting ' + v : 'Getting the update', ready: v => 'Install ' + v, leaving: v => 'Installing ' + v,
  offline: () => 'GitHub didn’t answer, try again', broken: () => 'That broke off, try again', others: () => 'Close the other windows first'
}
const LASTS = ['looking', 'found', 'loading', 'ready', 'leaving']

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
      up()?.$do(s === 'found' || s === 'broken' ? 'load' : s === 'ready' || s === 'others' ? 'install' : 'look')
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
        el.classList.toggle('new', is('found', 'ready', 'others'))
        el.classList.toggle('runs', is('loading', 'leaving'))
        el.style.setProperty('--p', is('leaving') ? 1 : is('loading') ? up().progress : 0)
      })
      // once, whoever says no to saving isn't asked again
      let was = untracked(() => up()?.state)
      effect(() => { const s = up()?.state; if (s === 'ready' && was === 'loading' && untracked(asked)) up().$do('install'); was = s })
    }
  }
}

export const report = () => ({ title: 'Report a problem', enabled: true, run: () => emitPage('url.open', ISSUES) })
