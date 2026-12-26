import { h, effect, each, engine, signal, untracked, animate, motion, emitPage } from './core.js'
import { icon, engineMenu, menu, loads } from './kit.js'

export function home() {
  const projects = () => engine('projects')
  const query = signal('')
  const recents = () => (engine('recent')?.$rows ?? []).map(r => r.item).filter(r => r && !r.isCreateNew && !r.isNoResultsFound)
  const shown = () => { const q = query().trim().toLowerCase(); return q ? recents().filter(r => r.name.toLowerCase().includes(q)) : recents() }
  const list = h('div.recents')
  const openIt = r => r.isCloud ? projects().$do('openCloudProject', r.itemId) : projects().$do('openProject', r.path, r.name)

  each(list, shown, r => r.path || r.itemId, (r, index) => h('button.recent', {
    onclick: () => openIt(r), title: '',
    oncontextmenu(e) {
      e.preventDefault()
      const m = r.contextMenuModel, of = e.currentTarget
      if (m) loads(of, () => m.$call('load')).then(is => is && menu(m.items ?? [], { x: e.clientX, y: e.clientY, of }, { pick: i => m.$do('handleMenuItem', i.id) }))
    }
  }, h('i.num', () => String(index() + 1).padStart(2, '0')), h('strong', r.name), h('small', [r.timeSinceModified, r.fileSize].filter(Boolean).join('  ·  '))), { y: 14 })

  const title = h('h1', 'Projects')
  const start = h('div.start',
    h('p', 'Record something new, or carry on where you left off.'),
    h('button.btn.solid', { onclick: () => projects().$do('createNewProject') }, icon('plus'), h('span', 'New project')),
    h('button.btn.line', { onclick: () => projects().$do('openOther') }, h('span', 'Open a file')),
    h('button.btn.quiet', { style: () => ({ display: projects()?.cloudEnabled ? '' : 'none', marginLeft: '-26px' }), onclick: () => projects().$do('openProjectManager') }, h('span', 'Cloud projects')))
  const page = h('main.home', title, start, h('section',
    h('label.find', { style: () => ({ display: recents().length > 5 || query() ? '' : 'none' }) }, icon('search', 18), h('input', { placeholder: 'Search', 'aria-label': 'Search projects', oninput: e => query(e.target.value || ''), onkeydown: e => { if (e.key !== 'Escape') return; e.target.value = ''; query(''); e.target.blur() } })),
    list,
    h('p.none', { style: () => ({ display: shown().length ? 'none' : '' }) }, () => query() ? 'Nothing by that name.' : 'Projects you save show up here.')))

  // files dropped here open, w/ a project already open they belong on its tracks
  const takes = e => e.dataTransfer?.types.includes('Files') && !untracked(() => engine('api')?.hasProject)
  const say = text => { if (title.textContent === text) return; title.textContent = text; animate(title, [{ opacity: 0, transform: 'translateY(22px)' }, { opacity: 1, transform: 'none' }], motion.base) }
  page.addEventListener('dragover', e => { if (!takes(e)) return; e.dataTransfer.dropEffect = 'copy'; page.classList.add('dropping'); say('Drop to open') })
  const calm = () => { page.classList.remove('dropping'); say('Projects') }
  page.addEventListener('dragleave', e => { if (page.classList.contains('dropping') && !page.contains(e.relatedTarget)) calm() })
  page.addEventListener('drop', e => { if (!takes(e)) return; calm(); emitPage('files.open', {}, [...e.dataTransfer.files]) })

  requestAnimationFrame(() => {
    // it ends at whatever spacing the font has, every font has its own
    animate(title, [{ opacity: 0, transform: 'translate(-3vw, 0)', letterSpacing: 'calc(-.09em * var(--snug))' }, { opacity: 1, transform: 'none' }], 700)
    ;[...start.children, ...list.children].forEach((el, i) => animate(el, [{ opacity: 0, transform: 'translateY(18px)' }, { opacity: 1, transform: 'none' }], motion.slow, { delay: 60 + i * 35, fill: 'backwards' }))
  })
  return page
}
