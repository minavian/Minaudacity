import { engine, untracked } from './core.js'

// any engine action by its name, w/ its state and keys, found in the app menu
export function action(id) {
  const find = items => {
    for (const i of items ?? []) {
      if (!i) continue
      if (i.$p.id === id || i.$p.code === id) return i
      const sub = i.$p.subitems?.length ? find(i.subitems) : null
      if (sub) return sub
    }
    return null
  }
  const menu = engine('menu')
  if (!menu) return null
  const kept = cache.get(id)
  if (kept?.$alive) return kept
  // not there: look again a second later, not on every frame
  if (performance.now() - (missed.get(id) ?? -1e9) < 1000) return null
  const hit = untracked(() => find(menu.items))
  hit ? cache.set(id, hit) : missed.set(id, performance.now())
  return hit
}
const cache = new Map(), missed = new Map()

export const dispatch = id => engine('api')?.$do('dispatch', id)
// an entry for a menu
export const does = (title, id, more = {}) => ({ title, run: () => dispatch(id), get enabled() { return action(id)?.enabled !== false }, ...more })
