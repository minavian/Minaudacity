import { h, effect, each, engine, onPage, onBatch, onCleanup, emitPage, signal, untracked, motion, still, animate } from './core.js'
import { icon, button, slider, menu, engineMenu, textField, follow, clamp, closePopups, popupOpen } from './kit.js'
import { action, dispatch } from './actions.js'
import { chain } from './aperture.js'
import { curve as along, PACE } from './move.js'
import { clipInfo, drawWave, drawSpectrogram, onTile, reach, outline, listen, heard, inherit, moves, outdated, FINE } from './waves.js'

const PAD = 14        // time zero starts a little inside, so its edge can be grabbed
const TITLE = 22      // clip title strip, clips are moved by it
const EDGE = 7
const LABEL_ROW = 26
const CLOSE = 170     // a track that is thrown away has this long before the others move up
const FALL = 70       // the lanes close in on their new height by e in this time, the heads next to them too
const shut = { time: FALL * 6, as: { delay: CLOSE, fill: 'backwards', easing: `linear(${Array.from({ length: 25 }, (_, i) => i < 24 ? (1 - Math.exp(-i / 4)).toFixed(4) : 1)})` } }
const SCALE = 46      // vertical ruler, when it is on
export const TYPE = { mono: 1, stereo: 2, label: 3 }
// one more like the ones that are there
export function addTrack() {
  const rows = untracked(() => engine('tracks')?.$rows) ?? [], model = engine('trackHeaders')
  // the clip that was picked is let go, else delete would still mean that one
  if (rows.length) model?.$do('selectRow', rows.length - 1, true)
  model?.$do('addTrack', rows.findLast(r => r.trackType !== TYPE.label)?.trackType ?? TYPE.mono)
}

// ---- colour math for the canvas
const parsed = new Map()
function rgb(c) {
  let v = parsed.get(c)
  if (!v) {
    if (c[0] === '#') v = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16))
    else if (c.startsWith('color(srgb')) v = c.match(/[\d.]+/g).slice(0, 3).map(n => n * 255)
    else v = c.match(/[\d.]+/g).slice(0, 3).map(Number)
    if (parsed.size > 800) parsed.clear()
    parsed.set(c, v)
  }
  return v
}
const mix = (a, b, t) => { const p = rgb(a), q = rgb(b); return `rgb(${p.map((v, i) => Math.round(v + (q[i] - v) * t)).join(',')})` }
const fade = (c, a) => { const [r, g, b] = rgb(c); return `rgba(${r | 0},${g | 0},${b | 0},${a})` }

// the time on screen, moves on w/ every frame while the engine only tells it now and then
export const live = { time: 0, runs: false, fns: new Set(), spot: null }

const TOP = 56          // as far down as the round button reaches
export function stage({ simple = false, onmenu, opens } = {}) {
  const RULER = simple ? 0 : 44, UNDER = simple ? 52 : RULER + 4   // the scrollbar starts below the round button
  const stripOf = height => !simple && height > 46 ? TITLE : 0
  const canvas = h('canvas', { tabindex: 0, role: 'application', 'aria-label': 'Tracks' })
  const g = canvas.getContext('2d', { alpha: false })
  const playhead = h('div.playhead')
  const barH = h('div.scrollbar.h'), barV = h('div.scrollbar.v')
  const area = h('div.canvas', canvas, playhead, barH, barV, simple ? null : empty())
  const heads = new Map()
  const headList = h('div.list')

  let W = 0, H = 0, dpr = 1, S = 0
  let scene = []
  let stale = true
  let total = 0
  let frame = 0
  let before = 0
  let guide = null
  let theme = null
  const face = () => theme?.text || 'sans-serif'
  let themeUntil = 0, fading = false

  // shown view runs after the wanted one
  const view = { start: 0, zoom: 60, y: 0 }
  const want = { start: 0, zoom: 60, y: 0 }
  let anchor = null
  let quick = 55        // how fast it follows, ms
  let known = false
  let fitted = false
  const sent = []
  const soft = new Map() // per clip: hover, selection and entrance, eased
  const laneH = new Map(), born = new Map()
  let shows = null      // the newest track, until it's in view
  let resizing = null
  let hover = { zone: 'none' }
  let drag = null
  let asking = null     // what the open menu is about
  let editing = null
  let changes = new WeakMap()
  let into = null       // track that files are held over
  const kept = new Map(), asked = new Map()

  const tl = () => engine('timeline')
  const tracks = () => engine('tracks')
  const request = () => { if (!frame) frame = requestAnimationFrame(paint) }
  const X = t => PAD + (t - view.start) * view.zoom
  const T = x => (x - PAD) / view.zoom + view.start
  live.spot = {
    X, T, area,
    // how far down the middle of what is picked is
    get y() { const all = scene.filter(l => l.selected), of = all.length ? all : scene; return of.length ? RULER - view.y + (of[0].y + of.at(-1).y + of.at(-1).h) / 2 : area.clientHeight / 2 }
  }
  const recording = () => !!engine('playback')?.$p.isRecording
  const playing = () => { const p = engine('playback')?.$p; return !!p?.isPlaying && !p.isPaused }
  const endOf = c => c.tip ?? c.end
  // how the very first track comes in, every start has its own part here and leaves it alone at rest, see starts.js
  const rise = { open: 1, head: 1, wave: 1, reach: 0, tint: 1 }      // hush.js, out of the line of silence, 1 is the normal view
  const bud = { on: false, from: 0, seen: 0, at: 0, point: 1, line: 1, lane: 1, run: 1 }   // move.js, a point, that draws the line, that draws the track
  let wet = null                     // ink.js, the first line and the first sound are still ink
  let iris = null, folds = null      // aperture.js, the pink inside of the button lies down as the track
  let ajar = 1, frozen = false       // breath.js, the first lane opens from a line, going home the last picture stays
  const quiet = onTile(request)
  let tick = 16         // ms since the last frame
  let hand = null       // where the pointer was last

  // ---- what is on the stage, rebuilt when the engine sent something
  function build() {
    stale = false
    const ends = recording(), old = scene
    const timeline = tl()
    scene = []
    let y = 0
    for (const row of tracks()?.$rows ?? []) {
      const host = engine('track:' + row.trackId)
      const state = host?.view
      const goal = state?.trackHeight || 144
      let now = laneH.get(row.trackId)
      if (now === undefined) {
        // next to others it opens up from nothing and is run in from the left, the way one leaves
        const joins = known && !still.peek() && old.some(l => !l.gone)
        now = joins ? 0 : known && !bud.on && ajar === 1 ? goal * .6 : goal
        if (joins) born.set(row.trackId, performance.now())
        if (known && old.length) shows = { id: row.trackId, until: performance.now() + 900 }
      }
      const lane = {
        id: row.trackId, type: row.trackType, host, state, y, goal, h: now, row,
        labels: row.trackType === TYPE.label, stereo: row.isStereo ?? row.trackType === TYPE.stereo,
        automation: !!row.isAutomationEnabled, waves: row.isWaveformViewVisible !== false, spectral: !!row.isSpectrogramViewVisible, freq: row.frequencySelection, db: row.dbRange || -60,
        linear: state?.isLinear !== false, selected: !!row.isDataSelected, chosen: simple && tracks().$rows.length > 1 && !!engine('trackHeaders')?.$rows[scene.length]?.itemData?.isSelected, audible: row.isTrackAudible !== false, ratio: state?.channelHeightRatio > .02 && state.channelHeightRatio < .98 ? state.channelHeightRatio : .5, clips: []
      }
      laneH.set(row.trackId, now)
      // only the newest clip of a track can be the one that is recorded
      const newest = ends ? (host?.items?.$rows ?? []).reduce((m, r) => Math.max(m, r.item?.$p.key.$k[1] ?? 0), 0) : 0
      for (const r of host?.items?.$rows ?? []) {
        const it = r.item
        if (!it) continue
        if (!changes.has(it)) {
          changes.set(it, 0)
          it.$on('contentChanged', () => { changes.set(it, changes.get(it) + 1); stale = true; request() })
        }
        const time = it.time ?? {}
        const own = row.trackId + ':' + it.$p.key.$k[1]
        // what was there before keeps its length, what gets longer is being recorded
        if (!ends || grown.get(own)?.over) lengths.set(own, time.end ?? 0)
        else if (!grown.has(own) && !lane.labels && +it.$p.key.$k[1] === newest && (!(lengths.get(own) > time.start + 1e-6) || time.end > lengths.get(own) + 1e-6)) grown.set(own, { over: false, have: time.start, edge: Math.max(time.start, Math.min(pos.shown, time.end)) })
        lane.clips.push({
          grows: ends && grown.get(own)?.over === false, tip: grown.get(own)?.edge,
          item: it, key: it.$p.key, id: it.$p.key.$k[1], start: time.start ?? 0, end: time.end ?? 0, title: it.title || '', color: it.color,
          selected: !!it.selected, focused: !!it.focused, ghost: !!it.isDragGhost, dragged: !!it.dragged, grouped: !!it.isGrouped,
          pitch: it.isPitchModified ? it.pitch : 0, speed: it.isSpeedModified ? it.speedPercentage : 0, point: !!it.isPoint, changes: changes.get(it)
        })
      }
      if (lane.labels) layoutLabels(lane)
      scene.push(lane)
      y += now
    }
    for (const own of grown.keys()) if (!scene.some(l => l.clips.some(c => own === l.id + ':' + c.id))) grown.delete(own)
    compare(old, ends)
    if (simple) even()
    if (iris) for (const l of scene) { l.goal = l.h = fair(scene.length); laneH.set(l.id, l.h) }
    total = scene.reduce((s, l) => s + l.goal, 0)
    if (simple && total && total < H && !resizing) { const y = Math.round((total - H) / 2); if (want.y !== y) { if (!known || view.y > 0 || !view.y) view.y = y; want.y = y } }
    // a new one further down is brought into view
    if (shows && performance.now() < shows.until && !drag) {
      const i = scene.findIndex(l => l.id === shows.id), low = scene.slice(0, i + 1).reduce((s, l) => s + l.goal, 0) - (H - RULER)
      if (i >= 0 && low > Math.max(0, want.y)) { want.y = low; quick = 90; tellY() }
    }
    for (const id of laneH.keys()) if (!scene.some(l => l.id === id)) laneH.delete(id)
    if (timeline && !known && W) adopt(true)
    const wide = !simple && tracks()?.$p.isVerticalRulersVisible ? SCALE : 0
    if (wide !== S) { S = wide; tl()?.$do('onResizeFrameWidth', W - PAD - S) }
    if (scene.some(l => l.automation)) wantGain(hover.clip && !hover.lane?.labels ? hover.clip : gainClip ?? scene.find(l => l.automation && l.clips.length)?.clips[0])
  }

  // tracks share the height among them, the project gets its own heights back later. the end of a sound doesn't lie under the round button
  const fair = (n, taken = 0) => Math.round(clamp((H - TOP * 2 - taken) / n, 104, 270))
  function even() {
    const waves = scene.filter(l => !l.labels && l.state)
    if (!waves.length || !H) return
    const tall = fair(waves.length, scene.reduce((s, l) => s + (l.labels ? l.goal : 0), 0)), now = performance.now()
    for (const l of waves) {
      if (l.goal === tall) continue
      if (!kept.has(l.id)) kept.set(l.id, l.goal)
      const last = asked.get(l.id)
      if (last?.tall === tall && now - last.at < 200) continue
      asked.set(l.id, { tall, at: now })
      l.state.$do('changeTrackHeight', tall - l.goal)
      setTimeout(() => { stale = true; request() }, 240)
    }
  }

  function layoutLabels(lane) {
    g.font = '400 12px ' + face()
    const ends = []
    for (const c of [...lane.clips].sort((a, b) => a.start - b.start)) {
      c.text = Math.min(260, g.measureText(c.title || ' ').width + 20)
      const x0 = c.start * want.zoom
      const x1 = Math.max(x0 + c.text, c.end * want.zoom) + 6
      let level = ends.findIndex(e => e <= x0)
      if (level < 0) level = ends.length
      ends[level] = x1
      c.level = level
    }
  }

  // ---- recording, the engine hands over a bite every fifth of a second, here it's one long line
  const grown = new Map(), lengths = new Map()
  const HOP = 170, FLY = 320   // the line glides to a new place this long, w/ the view turning too
  const pos = { at: 0, base: null, shown: 0, x: 0, rec: false, held: false, lag: 0, waits: [], began: 0, glide: 0, last: 0, hop: 0, hopAt: 0, fly: null }

  // a stopped take only glides to its end. it still counted as growing when the next one came right after, and the line waited for it
  function takeEnds() {
    for (const e of grown.values()) e.over = true
    if (pos.rec) { pos.rec = false; pos.glide = performance.now() + 700 }
  }
  effect(() => { if (!engine('playback')?.isRecording) untracked(takeEnds) })

  function advance(now, dt) {
    const api = engine('api')?.$p, play = engine('playback')?.$p
    if (!api) return false
    const rec = !!play?.isRecording, paused = rec ? !!api.recordingPaused : !!play?.isPaused
    const runs = (rec || !!play?.isPlaying) && !paused
    if (!runs) pos.base = null
    if (api.playPosition !== pos.at) {
      pos.at = api.playPosition
      const off = pos.at - now / 1000
      if (runs) pos.base = pos.base === null || Math.abs(off - pos.base) > .12 ? off : pos.base + (off - pos.base) * .15
    }
    const ahead = pos.base === null ? pos.at : Math.min(pos.at + .15, now / 1000 + pos.base)
    const near = tau => 1 - Math.exp(-dt / tau)
    if (rec) {
      if (!pos.rec) {
        Object.assign(pos, { rec: true, held: true, waits: [], began: ahead, shown: ahead, hop: 0 })
        fitted = false
        if (simple) { want.zoom = clamp(want.zoom, 80, 150); quick = 170; scrollTo({ start: Math.max(0, ahead - W * .3 / want.zoom) }, 170) }
      }
      // a take stopped before any sound came leaves an empty clip, nobody waits for that one
      let have = Infinity, empty = Infinity
      for (const l of scene) for (const c of l.clips) {
        const e = c.grows && grown.get(l.id + ':' + c.id)
        if (!e || e.over) continue
        const r = clipInfo(l.id, c, api.audioVersion ?? 0)
        if (r.ready) {
          listen(r, l.id, c.id)
          const x = X(pos.shown), y = l.y - view.y
          // down to single samples only the stored peaks are fine enough, those are loaded for what is on screen
          const close = r.perSec / view.zoom / dpr < 2 ** FINE && l.waves && x > 0 && x < W && y < H - RULER && y + l.h > 0
          e.have = Math.max(e.have, close ? reach(r, l.stereo && r.channels > 1 ? 2 : 1, view, dpr, pos.shown) : heard(r) ?? e.have)
        }
        if (e.have > c.start + 1e-6) have = Math.min(have, e.have)
        else empty = Math.min(empty, e.have)
      }
      if (have === Infinity) have = empty
      const t = now / 1000
      if (have === Infinity) { if (ahead - pos.began > 1.5) pos.shown = ahead }
      else if (paused || have <= pos.began) { pos.shown = Math.max(pos.shown, pos.shown + (have - pos.shown) * near(60)); pos.held = true }
      else {
        // the sound card hands over a bite now and then, the tip runs on evenly behind by the longest wait of late
        if (pos.held) { pos.held = false; pos.waits = []; pos.lag = t - pos.shown }
        const wait = t - have
        while (pos.waits.length && pos.waits.at(-1).wait <= wait) pos.waits.pop()
        pos.waits.push({ at: now, wait })
        while (now - pos.waits[0].at > 1200) pos.waits.shift()
        const most = pos.waits[0].wait + .004
        pos.lag += (most - pos.lag) * near(most > pos.lag ? 90 : 260)
        pos.shown = Math.max(pos.shown, Math.min(t - pos.lag, have))
      }
      pos.last = ahead
    } else {
      if (pos.rec) takeEnds()
      const d = ahead - pos.shown, jump = ahead - pos.last - (runs ? dt / 1000 : 0)
      pos.last = ahead
      if (now >= pos.glide && !still.peek() && (Math.abs(jump) > .06 || !runs && Math.abs(jump) * view.zoom > 3)) { pos.hop = pos.shown - ahead; pos.hopAt = now }
      const edge = pos.hop > 0 && !runs ? wiped(now, ahead, ahead + pos.hop) : null
      const left = 1 - (now - pos.hopAt) / HOP
      if (left <= 0 && edge === null) pos.hop = 0
      pos.shown = edge !== null ? edge : pos.hop ? ahead + pos.hop * left ** 3 : now < pos.glide ? pos.shown + d * near(80) : Math.abs(d) < .06 && Math.abs(d) * view.zoom > .05 ? pos.shown + d * (runs ? .5 : .35) : ahead
    }
    for (const l of scene) for (const c of l.clips) {
      const own = l.id + ':' + c.id, e = grown.get(own)
      if (!e) continue
      const grows = rec && !e.over, to = grows ? Math.max(c.start, Math.min(pos.shown, Math.max(c.end, e.have))) : c.end
      e.edge = grows ? Math.max(e.edge, to) : e.edge + (to - e.edge) * near(80)
      c.tip = e.edge
      if (!grows && Math.abs(to - e.edge) * view.zoom < .3) { grown.delete(own); lengths.set(own, c.end); c.tip = undefined }
    }
    live.time = pos.shown
    live.runs = rec || runs || pos.shown !== ahead
    for (const fn of live.fns) fn()
    return runs || pos.shown !== ahead || grown.size > 0
  }

  // the edge that wipes out the sound takes the line along on its way back
  function wiped(now, to, from) {
    let at = null
    for (const c of cuts.values()) {
      if (!c.out || c.a > to + .01) continue
      const a = Math.max(c.a, T(0), to), b = Math.max(Math.min(c.b, T(W)), from)
      at = Math.max(at ?? to, a + (b - a) * (1 - (c.born ? inOut((now - c.born) / SWEEP) : 0)))
    }
    return at === null ? null : Math.min(from, at)
  }

  // the page keeps up w/ a recording by itself, the engine would turn it over page by page
  const follow = { until: 0, off: 0, on: false, told: 0 }
  const follows = () => recording() || simple && playing()
  const byHand = () => { follow.until = performance.now() + 3000; follow.on = fitted = false }
  function chase(now, dt) {
    const t = tl()?.$p, was = follow.on
    if (!known || !t || !follows() || t.updateDisplayWhilePlayingEnabled === false || now < follow.until || drag) { follow.on = false; if (was) tell(); return }
    const lead = W * (t.pinnedPlayHeadEnabled ? .5 : simple ? .7 : .8), x = X(pos.shown)
    if (x < 0) return scrollTo({ start: Math.max(0, pos.shown - W * .2 / view.zoom) }, 90)
    if (!follow.on && x <= lead) return
    const goal = Math.max(0, pos.shown - (lead - PAD) / view.zoom)
    if (!follow.on) { follow.on = true; follow.off = goal - view.start }
    follow.off *= Math.exp(-dt / 160)
    view.start = want.start = Math.max(0, goal - follow.off)
    anchor = null
    if (now - follow.told > 250) { follow.told = now; tell() }
  }

  // ---- view, the page moves it and tells the engine, the engine can move it too
  function adopt(now) {
    const t = tl()
    if (!t || !(t.zoom > 0)) return
    known = true
    want.start = t.$p.frameStartTime
    want.zoom = t.$p.zoom
    anchor = null
    quick = now ? 0 : 90
    if (now) { view.start = want.start; view.zoom = want.zoom }
    request()
  }

  function tell() {
    const t = tl()
    if (!t || !known) return
    const at = sent.at(-1)
    if (at && at[0] === want.start && at[1] === want.zoom) return
    sent.push([want.start, want.zoom])
    if (sent.length > 40) sent.shift()
    t.$do('applyView', want.start, want.zoom)
  }

  const near = (a, b) => Math.abs(a - b) <= 1e-7 * Math.max(1, Math.abs(a), Math.abs(b))

  function limits() {
    const end = Math.max(engine('api')?.$p.totalTime ?? 0, 30)
    want.zoom = clamp(want.zoom, Math.max(.001, (W - PAD) / Math.max(240, end * 2.5)), 6e6)
    want.start = clamp(want.start, 0, Math.max(0, end * 1.05 + 60, view.start))
    want.y = simple && total < H ? total ? Math.round((total - H) / 2) : want.y : clamp(want.y, 0, Math.max(0, total + (simple ? 0 : 90) - (H - RULER)))
  }

  function scrollTo({ start = want.start, y = want.y }, follow = 55) {
    want.start = start; want.y = y; anchor = null; quick = follow
    limits(); tell(); tellY(); request()
  }

  let toldY = 0
  function tellY() {
    const y = Math.max(0, Math.round(want.y))
    if (y !== toldY) { toldY = y; engine('tracksView')?.$do('changeTracksVerticalOffset', y) }
  }

  // the whole thing on one screen
  function fit(pace = 170) {
    const end = engine('api')?.$p.totalTime ?? 0
    if (!(end > 0) || !W) return
    want.zoom = (W - PAD * 2 - 8) / Math.max(end, 1.5)
    want.start = 0
    fitted = true
    anchor = null; quick = pace
    limits()
    if (!pace) Object.assign(view, { zoom: want.zoom, start: want.start })
    tell(); stale = true; request()
  }

  // heights of the first wave in columns across the page, for the drop animation
  function shape(pitch, n, left) {
    if (stale) build()
    const l = scene.find(l => !l.labels && l.clips.length), c = l?.clips[0]
    if (!l || !known) return null
    const rec = clipInfo(l.id, c, engine('api')?.$p.audioVersion ?? 0), last = asked.get(l.id)
    if (!rec.ready || last && last.tall !== l.goal && performance.now() - last.at < 200) return null
    const { known: got, values } = outline(rec, 0, -left, pitch, n, view, PAD)
    const p = parts(l, rec.channels, l.y - want.y + 3, l.goal - 6)[0], x0 = X(c.start), x1 = X(c.end)
    return got ? { values: values.map((v, i) => { const x = (i + .5) * pitch - left; return x < x0 || x > x1 || x > W ? -1 : v }), y: p.y + p.h / 2, half: (p.h - 4) / 2 } : null
  }

  function zoomBy(factor, x) {
    fitted = false
    const t = anchor && Math.abs(anchor.x - x) < 2 ? anchor.t : T(x)
    want.zoom *= factor
    limits()
    want.start = Math.max(0, t - (x - PAD) / want.zoom)
    anchor = want.start > 0 ? { x, t } : null
    quick = 70
    tell(); stale = true; request()
  }

  // ---- painting
  function colours() {
    const s = getComputedStyle(document.documentElement)
    const c = n => s.getPropertyValue(n).trim()
    theme = { stage: c('--stage'), raise: c('--raise'), ink: c('--ink'), ink2: c('--ink2'), ink3: c('--ink3'), signal: c('--signal'), pastel: c('--pastel'), deep: c('--deep'), text: getComputedStyle(document.body).fontFamily, dark: !document.documentElement.classList.contains('light'), contrast: document.documentElement.classList.contains('contrast'), plain: !!untracked(() => engine('api')?.plainClips) }
  }

  const ease = (now, to, k) => Math.abs(to - now) < .002 ? to : now + (to - now) * k

  function paint(time) {
    frame = 0
    if (!W || !H || frozen) return
    ajar = opens?.(time) ?? 1
    const dt = clamp(time - (before || time - 16), 0, 50)
    before = time
    tick = dt
    if (!theme || fading || time < themeUntil || tinge !== +!theme.plain) {
      colours()
      tinge = tinge === null || still.peek() ? +!theme.plain : ease(tinge, +!theme.plain, 1 - Math.exp(-dt / 90))
      // the fade ends later than planned when the page is busy, stay with it till it's done, however long one picture takes
      fading = document.documentElement.getAnimations().length > 0
      if (fading || time < themeUntil || tinge !== +!theme.plain) request()
    }
    if (stale) build()

    const k = still.peek() || !quick ? 1 : 1 - Math.exp(-dt / quick)
    let moving = false
    if (view.zoom !== want.zoom || view.start !== want.start) {
      const z = Math.exp(Math.log(view.zoom) + (Math.log(want.zoom) - Math.log(view.zoom)) * k)
      view.zoom = Math.abs(z / want.zoom - 1) < .0005 ? want.zoom : z
      if (anchor) view.start = view.zoom === want.zoom ? want.start : anchor.t - (anchor.x - PAD) / view.zoom
      else {
        view.start += (want.start - view.start) * k
        if (Math.abs(view.start - want.start) * view.zoom < .1) view.start = want.start
      }
      if (view.zoom === want.zoom && view.start === want.start) anchor = null
      moving = true
    }
    if (advance(time, dt)) moving = true
    chase(time, dt)
    // before the sound area shows everything is in its place at once, a short project keeps to the middle while its tracks change their height, together w/ them
    if (view.y !== want.y) { view.y += (want.y - view.y) * (!rise.open ? 1 : simple && total < H && !still.peek() ? 1 - Math.exp(-dt / FALL) : k); if (Math.abs(view.y - want.y) < .2) view.y = want.y; moving = true }

    if (buds(time)) moving = true
    if (louder(dt)) moving = true
    if (moves(time)) moving = true

    let y = 0
    const alone = !scene.some(l => !l.gone)
    for (const l of scene) {
      // swept away first, then the others move up, w/o others it only has to be gone
      if (l.gone) moving = true
      const h = resizing === l.id || !rise.open ? l.goal : l.gone && alone ? time - l.since < SWEEP ? l.h : 0 : l.gone && time - l.since < CLOSE ? l.h : ease(l.h, l.goal, 1 - Math.exp(-dt / FALL))
      if (l.gone && l.h < 1.5) { gone.delete(l.id); stale = moving = true }
      if (h !== l.h) { l.h = Math.abs(h - l.goal) < .4 ? l.goal : h; laneH.set(l.id, l.h); moving = true }
      l.y = y
      y += l.h
      const el = heads.get(l.id)
      if (el && el.$h !== l.h) { el.$h = l.h; el.style.height = l.h + 'px'; el.classList.toggle('low', l.h < 92) }
    }
    headList.style.transform = `translateY(${-view.y}px)`

    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    g.globalAlpha = 1
    g.fillStyle = theme.stage
    // one more, or half a pixel at the edge stays black
    g.fillRect(0, 0, W + 1, H + 1)
    const marks = simple ? null : ticks()
    if (marks) grid(marks)

    g.save()
    g.beginPath(); g.rect(0, RULER, W, H - RULER); g.clip()
    const soften = 1 - Math.exp(-dt / 60)
    if (iris) lay(dt)
    if (selection()) moving = true
    for (const l of scene) {
      const top = RULER + l.y - view.y
      if (top > H || top + l.h < RULER) continue
      if (l.gone) {
        const p = (time - l.since) / SWEEP, tall = l.picture.height / dpr
        g.save(); g.beginPath(); g.rect(0, top, W, l.h); g.clip()
        g.save(); swept(-40, l.edge, top, tall, inOut(p)); g.drawImage(l.picture, 0, top, W, tall); g.restore()
        // the empty rest of its line
        if (p < .4) { g.globalAlpha = 1 - clamp(p / .4, 0, 1); g.beginPath(); g.rect(l.edge, top, W, l.h); g.clip(); g.drawImage(l.picture, 0, top, W, tall) }
        g.restore()
        continue
      }
      if (after(l, top, soften, time)) moving = true
    }
    silence()
    frequencies()
    leadIn()
    if (S) scales()
    if (guide !== null) {
      const x = X(guide)
      g.strokeStyle = theme.ink
      g.lineWidth = 1
      g.setLineDash([2, 4])
      g.beginPath(); g.moveTo(x, RULER); g.lineTo(x, H); g.stroke()
      g.setLineDash([])
    }
    splitGuide()
    for (const [text, x, y] of chips) {
      g.font = '400 12px ' + face()
      const w = g.measureText(text).width + 18, left = clamp(x - w / 2, 4, W - w - 4)
      g.fillStyle = theme.ink
      g.beginPath(); g.roundRect(left, Math.max(RULER + 4, y - 24), w, 24, 10); g.fill()
      g.fillStyle = theme.stage
      g.textBaseline = 'middle'
      g.fillText(text, left + 9, Math.max(RULER + 4, y - 24) + 12.5)
    }
    chips = []
    g.restore()

    if (marks) ruler(marks)
    head()
    bars()
    mark()
    if (stale || moving || softMoving || ajar < 1 || playing() || recording()) request()
    softMoving = false
    if (editing) editing()
  }

  let softMoving = false
  function softly(id, name, to, k) {
    let s = soft.get(id)
    if (!s) { const at = bud.on || ajar < 1; soft.set(id, s = { sel: 0, hover: 0, rec: +at, ring: 0, mark: 0, left: 0, right: 0, in: still.peek() || !known || at ? 1 : 0 }); if (soft.size > 4000) soft.delete(soft.keys().next().value) }
    const v = still.peek() ? to : ease(s[name], to, k)
    if (v !== s[name]) { s[name] = v; softMoving = true }
    return v
  }

  // a clip that is pointed at stays lit while it is pressed or its menu is open, and a moment longer, it blinked on every click before
  const touched = l => (drag ? drag.clip ? drag : drag.from : asking ?? hover.on ?? hover)?.lane?.id === l.id
  const clipOf = () => (drag ? drag.clip ? drag : drag.from : asking ?? hover.on ?? hover)?.clip
  function lit(l, c, k) {
    const key = l.id + ':' + c.id, s = soft.get(key), on = clipOf()?.id === c.id && (touched(l) || drag?.from && c.ghost)
    if (on && s) s.seen = before
    const stays = !on && s?.seen > before - 150
    if (stays) softMoving = true
    return softly(key, 'hover', on || stays ? 1 : 0, k)
  }
  const about = z => { asking = z; request(); return { onclose() { if (asking === z) { asking = null; request() } } } }

  const STEPS = [.0001, .0002, .0005, .001, .002, .005, .01, .02, .05, .1, .2, .5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 14400, 43200, 86400]
  function ticks() {
    const beats = (engine('timelineMenu')?.items ?? []).some(i => i?.$p.id === 'beats-measures-ruler' && i.$p.checked)
    const api = engine('api')?.$p
    const out = []
    let step, name, sub = 5
    if (beats && api) {
      const beat = 60 / api.tempo * 4 / api.beatsLower, bar = beat * api.beatsUpper
      let n = 1
      if (bar * view.zoom < 70) { while (bar * n * view.zoom < 70) n *= 2; step = bar * n; sub = n > 1 ? 2 : api.beatsUpper; name = t => String(Math.round(t / bar) + 1) }
      else {
        step = beat * view.zoom < 70 ? bar : beat
        sub = step === bar ? api.beatsUpper : 4
        while (step <= beat && step / 2 * view.zoom > 90) { step /= 2; if (step < beat / 32) break }
        name = t => { const b = Math.floor(t / bar + 1e-6), r = (t - b * bar) / beat; return r < 1e-6 ? String(b + 1) : `${b + 1}.${Math.floor(r + 1e-6) + 1}` }
      }
    } else {
      step = STEPS.find(s => s * view.zoom > 84) ?? 86400
      sub = step >= 60 && step < 900 ? 4 : step === 15 || step === 30 ? 3 : String(step).endsWith('2') ? 4 : 5
      const digits = step < 1 ? Math.min(4, Math.ceil(-Math.log10(step) - 1e-9)) : 0
      name = t => {
        const s = t % 60, m = Math.floor(t / 60) % 60, hrs = Math.floor(t / 3600)
        const sec = digits ? s.toFixed(digits).padStart(3 + digits, '0') : String(Math.round(s)).padStart(2, '0')
        return (hrs ? hrs + ':' + String(m).padStart(2, '0') : m) + ':' + sec
      }
    }
    const from = Math.max(0, Math.floor(T(0) / step)), to = T(W)
    for (let i = from; i * step <= to && out.length < 400; ++i) out.push({ x: X(i * step), t: i * step, name })
    out.step = step; out.sub = sub
    return out
  }

  function grid(marks) {
    g.fillStyle = fade(theme.ink, .045)
    for (const m of marks) g.fillRect(Math.round(m.x), RULER, 1, H - RULER)
  }

  function ruler(marks) {
    g.fillStyle = theme.stage
    g.fillRect(0, 0, W + 1, RULER)
    const r = engine('playRegion')?.$p
    if (r && r.end > r.start) {
      const x0 = Math.max(-20, X(r.start)), x1 = Math.min(W + 20, X(r.end))
      if (x1 > 0 && x0 < W) {
        const on = softly('loop', 'sel', r.active ? 1 : 0, .25), over = softly('loop', 'hover', hover.zone === 'loop' ? 1 : 0, .25)
        g.fillStyle = mix(mix(theme.stage, theme.ink, .16 + over * .08), theme.ink, on)
        g.beginPath(); g.roundRect(x0, 7, Math.max(4, x1 - x0), 10, 5); g.fill()
      }
    } else if (hover.zone === 'loop') {
      g.fillStyle = fade(theme.ink, .06)
      g.beginPath(); g.roundRect(PAD, 7, W - PAD * 2, 10, 5); g.fill()
    }
    g.font = '400 11px ' + face()
    g.textBaseline = 'alphabetic'
    const small = marks.step / marks.sub * view.zoom
    for (const m of marks) {
      g.fillStyle = theme.ink3
      g.fillText(m.name(m.t), m.x + 5, 37)
      g.fillRect(Math.round(m.x), 28, 1, 11)
      if (small > 7) { g.fillStyle = fade(theme.ink, .2); for (let i = 1; i < marks.sub; ++i) g.fillRect(Math.round(m.x + i * small), 35, 1, 4) }
    }
  }

  // where a sample value goes, on a dB scale the quiet parts get more room
  const place = l => {
    const b = l.state?.$p.displayBounds, lo = b?.min ?? -1, hi = b?.max ?? 1
    const range = Math.abs(l.db)
    const scale = l.linear ? v => v : v => { const a = Math.abs(v); return a < 1e-6 ? 0 : Math.sign(v) * Math.max(0, (20 * Math.log10(a) + range) / range) }
    return { lo, hi, to: v => (hi - clamp(scale(v), lo, hi)) / (hi - lo) }
  }

  // the parts of a clip: channels, and wave over spectrogram when both are on
  function parts(l, channels, y, height) {
    const out = []
    const views = l.spectral && l.waves ? [['spectral', 0], ['wave', .5]] : [[l.spectral ? 'spectral' : 'wave', 0]]
    const n = l.stereo && channels > 1 ? 2 : 1
    for (const [kind, at] of views) {
      const vy = y + height * at, vh = height / views.length
      for (let ch = 0; ch < n; ++ch) {
        const hh = n === 1 ? vh : vh * (ch ? 1 - l.ratio : l.ratio)
        out.push({ kind, ch, y: vy + (ch ? vh * l.ratio : 0), h: hh })
      }
    }
    return out
  }

  // ---- how the first track comes in. hush: where silence is drawn, before there is a track where it will be
  function middle() {
    if (stale && W) build()
    const l = scene.find(l => !l.labels && !l.gone), tall = H || parseFloat(getComputedStyle(area).height)
    if (l) return l.y + l.h / 2 - view.y - 2
    const goal = Math.round(clamp(tall - 44, 104, 270))
    return goal / 2 - (goal < tall ? Math.round((goal - tall) / 2) : 0) - 2
  }
  function comes(next, drawn) {
    Object.assign(rise, next, { drawn })
    const st = playhead.style
    if (rise.head === 1) for (const n of ['--grown', '--mid']) st.removeProperty(n)
    else { st.setProperty('--grown', rise.head.toFixed(4)); if (rise.head) st.setProperty('--mid', middle().toFixed(2) + 'px') }
    request()
  }
  // the part of the line nothing was recorded on yet, the playhead draws it in
  function silence() {
    if (!rise.reach) return
    const x = Math.max(PAD, X(pos.shown)), y = middle(), wave = waveOf(toneOf(null, 1))
    g.fillStyle = mix(theme.ink, wave, rise.tint)
    g.fillRect(x, y - .4, (W + 1 - x) * rise.reach, .8)
    rise.drawn?.()
    // the bit behind the playhead gets as much thinner as the wave itself comes up
    if (rise.wave < 1) g.fillRect(PAD, y - .4 * (1 - rise.wave), x - PAD, .8 * (1 - rise.wave))
  }

  // move: a point draws the line, the line draws the track, all of it goes from 0 to 1. not before the given ms have passed, null leaves it at once
  function sprout(wait) {
    const on = wait !== null && !still.peek(), v = on ? 0 : 1
    Object.assign(bud, { on, from: performance.now() + (wait ?? 0), seen: 0, point: v, line: v, lane: v, run: v })
    request()
  }
  function buds(now) {
    if (!bud.on) return false
    if (!bud.seen) { if (!scene.some(l => !l.gone)) return false; bud.seen = now; bud.at = Math.max(now + 60, bud.from) }
    const t = now - bud.at
    bud.point = along(now - bud.seen, 26)
    bud.line = along(t)
    bud.lane = along(t - 50)
    bud.run = along(t - 50, PACE * .8)
    if (t > 1400) { bud.on = false; bud.point = bud.line = bud.lane = bud.run = 1 }
    return true
  }
  // the point starts where the track will be and goes up to its place, the line follows it to both sides
  let told = ''
  function budHead() {
    const l = scene.find(l => !l.gone), y = l ? RULER + l.y - view.y + l.h / 2 : H / 2, now = bud.on ? [bud.line.toFixed(4), bud.point.toFixed(3), y.toFixed(2) + 'px'] : []
    if (now.join() === told) return
    told = now.join()
    for (const [i, n] of ['--open', '--point', '--mid'].entries()) now.length ? playhead.style.setProperty(n, now[i]) : playhead.style.removeProperty(n)
  }

  // ink: the first sound swells out of the line like a drop on a thread and takes the shape of a clip from there
  function soaked(a, b, mid, half, r, { tall, least, wide, bend, square }) {
    const h = half * tall, w = Math.min(b - a, least + (b - a - least) * wide), n = 40
    if (h < .5 || b - a < 1) return
    // how far its round ends reach in, and how hollow they are
    const rx = w * (Math.min(r, w) / w) ** square, ry = h * (Math.min(r, h) / h) ** square
    g.moveTo(b, mid - h)
    for (let i = 0; i <= n; ++i) {
      const y = h * Math.sin((i / n - .5) * Math.PI), u = Math.max(0, Math.abs(y) - h + ry) / ry
      g.lineTo(b - w + rx * (1 - Math.max(0, 1 - u * u) ** bend), mid + y)
    }
    g.lineTo(b, mid + h)
    g.closePath()
  }

  // aperture: the area opens out of the record button, the pink inside lies down as the track,
  // and once something is recorded it gathers behind the line, until it is only as long as the recording
  const GATHER = 13
  const lerp = (a, b, v) => a + (b - a) * v, part = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v) }
  const opening = {
    // spot is the button it comes out of, null when there is nothing to record
    begin(spot) { folds?.cancel(); lands(); iris = spot && !still.peek() ? { ...spot, p: 0, clip: null, pull: chain(GATHER), on: 1, leaves: false } : null; request() },
    // how far the area is open by now
    at(p) { if (iris) { iris.p = p; request() } },
    // home again, the line folds up and what lies there is swept away
    leave() {
      // caught on its way it folds up where it is
      const at = playhead.style, line = { opacity: at.opacity || 1, ...(iris ? { transform: at.transform } : {}) }, from = at.clipPath || 'inset(0px -12px)'
      if (iris && scene.length) lands()
      if (iris) iris.leaves = true
      if (known && !still.peek()) folds = playhead.animate([{ ...line, clipPath: from }, { ...line, clipPath: 'inset(50% -12px)' }], { duration: 280, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' })
    },
    end() { folds?.cancel(); lands(); request() }
  }
  function lands() { iris = null; playhead.style.opacity = playhead.style.clipPath = ''; playhead.style.removeProperty('--dot') }
  function lay(dt) {
    const f = iris, lane = scene.find(l => !l.gone), c = lane?.clips.find(c => c.grows) ?? lane?.clips[0]
    if (c && !f.clip) soft.set(lane.id + ':' + c.id, { sel: 0, hover: 0, rec: c.grows ? 1 : 0, ring: 0, in: 1 })
    f.clip = c ?? null
    if (f.leaves && (f.on *= Math.exp(-dt / 70)) < .01) return lands()
    f.pull.step(c ? 1 : 0, dt / 1000)
    const at = f.pull.now, tall = lane?.h ?? fair(1), y0 = (lane ? lane.y - view.y : Math.round((H - tall) / 2)) + 3
    const x0 = (c ? X(c.start) : PAD) + .75, x1 = c ? Math.max(x0 + 1.5, X(endOf(c)) - .75) : x0, r = Math.min(18, (x1 - x0) / 2)
    f.wide = lerp(f.x + f.r, W - 64, f.p)
    const l = lerp(f.x - f.r, x0, f.p), right = lerp(f.wide, x1, at), t = lerp(f.y - f.r, y0, f.p), b = lerp(f.y + f.r, y0 + tall - 6, f.p)
    const own = lerp(Math.min(right - l, b - t) / 2, 18, part(0, .9, f.p)), tip = lerp(own, r * .2, part(.1, .95, at)), left = lerp(own, r, part(.6, 1, at))
    f.paper = [l, t, right - l, b - t, [left, tip, tip, left]]
    // the less there is of it the denser it gets
    f.tone = part(.05, .4, f.p) * lerp(.6, 1, part(.05, .9, at)) * f.on
    // the end is where it would be anyway
    if (c && f.p === 1 && at > .9996) lands()
    else softMoving = true
    if (c || !iris) return
    g.globalAlpha = f.tone
    g.fillStyle = paperOf(toneOf(null, 1), 0)
    g.beginPath(); g.roundRect(...f.paper); g.fill()
    g.globalAlpha = 1
  }
  function irisHead(x) {
    const at = iris.pull.now, tall = part(.5, .97, at), [, top, , high] = iris.paper
    playhead.style.opacity = part(.12, .8, at).toFixed(3)
    playhead.style.clipPath = `inset(${lerp(top, 0, tall).toFixed(2)}px -12px ${lerp(H - top - high, 0, tall).toFixed(2)}px)`
    playhead.style.setProperty('--dot', part(.94, .995, at).toFixed(3))
    return lerp(iris.wide, x, at)
  }

  function paintLane(l, top, k, now) {
    const open = bud.on ? bud.lane : ajar, h1 = (l.h - 6) * open, y0 = top + 3 + (l.h - 6 - h1) / 2, r = open < 1 ? Math.min(simple ? 18 : 12, h1 / 2) : simple ? 18 : 12
    const p = born.has(l.id) ? clamp((now - born.get(l.id)) / COME, 0, 1) : 1, e = 1 - (1 - p) ** 4
    if (p < 1) softMoving = true
    else born.delete(l.id)
    const sel = softly('lane' + l.id, 'sel', l.selected && !simple || l.chosen ? 1 : 0, k)
    if (h1 < 1) return
    // it opens as one piece w/ the sound so far, what is still to come runs out to the right and turns into the area again
    if (bud.on) {
      const x = X(pos.shown) - 4
      g.fillStyle = mix(theme.stage, paperOf(toneOf(null, 1), 0), (1 - bud.run) ** 1.3)
      g.beginPath(); g.roundRect(x, y0, 4 + (W + 26 - x) * bud.run, h1, [0, r, r, 0]); g.fill()
    }
    g.save()
    if (rise.wave < 1) { const y = top + l.h / 2 - 2; g.translate(0, y); g.scale(1, Math.max(.0001, rise.wave)); g.translate(0, -y) }
    if (p < 1) { g.beginPath(); g.roundRect(PAD - 40, y0 - 2, 40 + (W - PAD + 30) * e, h1 + 4, r); g.clip() }
    // an empty lane is only a quiet track to put things on, a new one is brighter at first. on light it has to stay lighter than a plain clip
    const tone = ((l.clips.length ? 0 : .035) + sel * .03) * (theme.dark || theme.contrast ? 1 : .4) + (1 - e) * .1
    if (tone > .001) {
      g.fillStyle = fade(theme.ink, tone)
      const x = Math.max(-30, X(0))
      g.beginPath(); g.roundRect(x, y0, W - x + 30, h1, r); g.fill()
    }
    for (const pass of [0, 1]) for (const c of l.clips) {
      if ((c.ghost || c.selected ? 1 : 0) !== pass) continue
      const x0 = X(c.start), x1 = Math.max(x0 + 3, X(endOf(c))), by = slides.size ? slid(l.id + ':' + c.id, now) * view.zoom : 0
      if (x1 + by < -20 || x0 + by > W + 20) continue
      if (by) { g.save(); g.translate(by, 0) }
      paintClip(l, c, x0, x1, y0, h1, k)
      if (by) g.restore()
    }
    paintMark(l, y0, h1, now)
    // the track that would take the held files
    const drop = softly('drop' + l.id, 'hover', into === l.id ? 1 : 0, k)
    if (drop) { g.fillStyle = fade(theme.signal, .26 * drop); g.beginPath(); g.roundRect(PAD - 6 * drop, y0 - 3 * drop, W - PAD + 30, h1 + 6 * drop, simple ? 21 : 15); g.fill() }
    g.restore()
  }

  // picked, the ink runs over the clip from where the pointer is, and back when it is let go
  const SPREAD = 360
  function paintClip(l, c, x0, x1, y0, h1, k) {
    const s = soft.get(l.id + ':' + c.id), to = c.selected || c.ghost ? 1 : 0
    if (!s || s.sel === to || c.ghost || still.peek() || x1 < 0 || x0 > W) { if (s) s.sel = to; return clipFace(l, c, x0, x1, y0, h1, k, s ? to : 0) }
    if (s.going !== to) { s.going = to; s.spot = hand ? { t: T(hand.x), y: hand.y - y0 } : { t: (c.start + c.end) / 2, y: h1 / 2 } }
    s.sel = clamp(s.sel + (to ? 1 : -1.25) * tick / SPREAD, 0, 1)
    softMoving = true
    const left = Math.max(x0, 0), right = Math.min(x1, W), x = clamp(X(s.spot.t), left, right), y = clamp(s.spot.y, 0, h1)
    const far = Math.hypot(Math.max(x - left, right - x), Math.max(y, h1 - y)) + 2
    clipFace(l, c, x0, x1, y0, h1, k, 0)
    g.save()
    g.beginPath(); g.arc(x, y0 + y, far * inOut(s.sel), 0, 7); g.clip()
    clipFace(l, c, x0, x1, y0, h1, 0, 1)
    g.restore()
  }

  // ---- what a track looks like. plain ones are grey w/ a black wave on light, w/ colored tracks on they lie on a light tint of the picked colour, or of their own if they have one
  const ON = '#161616', GREY = '#cfcfcf'
  const greyish = v => Math.max(...v) - Math.min(...v) < 26
  const ownOf = c => c && !theme.plain && !greyish(rgb(c.color)) ? c.color : null
  // from 0 to 1 while the switch turns them on
  let tinge = null
  // in the dark plain ones are a lighter grey, and what is recorded right now has the picked colour
  const toneOf = (c, fresh = 0) => {
    const own = ownOf(c) ?? theme.pastel
    if (!theme.dark) return own
    const tone = tinge < 1 ? mix(GREY, own, tinge) : own
    return fresh ? mix(tone, theme.signal, fresh) : tone
  }
  const paperOf = (tone, over) => theme.dark ? mix(theme.stage, tone, .17 + over * .07) : mix(mix(theme.stage, theme.ink, (theme.contrast ? .1 : .035) + over * .03), mix(theme.raise, tone, .34 + over * .1), tinge)
  const waveOf = tone => theme.dark ? mix(tone, theme.ink, .22) : theme.ink
  // where there's no sound the picked part is only a hint
  const hint = on => fade(theme.signal, (theme.dark ? .16 : theme.plain ? .34 : .2) * on)

  // the colours of what is picked: the pastel w/ the wave dark in it, a clip w/ a colour keeps its own
  const picks = c => [ownOf(c) ?? theme.pastel, ON]

  // what a preview adds to it, halfway between the piece and its wave so it stands out from both
  const lum = v => v.map(x => (x /= 255) <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4).reduce((s, x, i) => s + x * [.2126, .7152, .0722][i], .05)
  const halves = new Map()
  function between(solid, dark) {
    // on light a deeper one looks dirty, there it is nearly white
    if (!theme.dark) return mix(solid, theme.raise, .78)
    const key = solid + dark + theme.deep
    if (halves.has(key)) return halves.get(key)
    const v = rgb(solid), goal = Math.sqrt(lum(v) * lum(rgb(dark)))
    // a deep rose, not a grey one and not a red one, that looks like an error
    const full = dark === ON ? rgb(solid === theme.pastel ? theme.deep : solid).map(x => (x / 255) ** 1.4 * 255) : v, bright = lum(full) > goal
    const at = t => mix(`rgb(${full.join()})`, bright === (dark === ON) ? dark : solid, t)
    let a = 0, b = 1
    for (let i = 0; i < 12; ++i) { const t = (a + b) / 2; if (lum(rgb(at(t))) > goal === bright) a = t; else b = t }
    halves.set(key, at(a))
    return at(a)
  }

  // only is the part of it that is drawn
  function clipFace(l, c, x0, x1, y0, h1, k, sel, only) {
    const key = l.id + ':' + c.id
    const fresh = softly(key, 'rec', c.grows ? 1 : 0, k * .35)
    const tone = toneOf(c, fresh)
    const over = lit(l, c, k)
    const ink = wet?.soaks && (c.grows || wet.clip === key) ? wet : null, lies = iris?.clip === c ? iris : null
    if (ink) ink.clip = key
    const enter = ink ? 1 : softly(key, 'in', 1, k * .7)
    if (ink && soft.get(key)) soft.get(key).in = 1
    const a = Math.max(x0 + .75, -30), b = Math.min(x1 - .75, W + 30)
    const w = Math.max(1.5, b - a)
    const grow = (1 - enter) * 8
    g.globalAlpha = enter * (c.dragged && !c.ghost ? .28 : 1) * (l.audible ? 1 : .45)
    const paper = paperOf(tone, over)
    const [solid, dark] = picks(c)
    const back = mix(mix(paper, solid, sel), theme.signal, ink ? ink.tone : 0)
    const wave = mix(waveOf(tone), dark, sel)
    const strong = plain => sel ? mix(plain, between(solid, dark), sel) : plain
    g.save()
    g.beginPath()
    const r = Math.max(0, Math.min(simple ? 18 : 10, w / 2, h1 / 2)), tip = r * (1 - fresh * .8)
    if (lies) g.roundRect(...lies.paper)
    else if (ink && ink.square < 1) soaked(a, x1 + ink.lead, y0 + h1 / 2, h1 / 2, r, ink)
    else g.roundRect(a, y0 + grow / 2, w, h1 - grow, [r, tip, tip, r])
    g.fillStyle = back
    if (lies) g.globalAlpha *= lies.tone
    g.fill()
    if (lies) g.globalAlpha = l.audible ? 1 : .45
    const ring = softly(key, 'ring', c.focused ? 1 : 0, k)
    if (ring) { g.strokeStyle = fade(theme.ink, ring); g.lineWidth = 2; g.stroke() }
    g.clip()

    const strip = stripOf(h1)
    const rec = clipInfo(l.id, c, engine('api')?.$p.audioVersion ?? 0)
    if (!rec.current) unread = true
    if (rec.ready && (w > 2 || c.grows)) {
      const from = Math.max(a, only?.from ?? 0, 0), to = Math.min(b, only?.to ?? W, W)
      const style = { wave, peak: mix(back, wave, .45), rms: action('toggle-rms-in-waveform')?.checked, clipping: action('toggle-clipping-in-waveform')?.checked ? .9999 : rec.lift && lift.on ? 1.0005 : 0, signal: strong(theme.signal),
        lift: rec.lift && lift.tone > 0, more: mix(wave, strong(mix(theme.signal, back, .25)), lift.tone), less: mix(back, wave, .3 * lift.tone),
        rise: c.tip === undefined ? null : { x: x1, w: Math.max(6, .05 * view.zoom) * Math.max(.02, fresh) } }
      const inner = h1 - strip - 4
      rec.look = l.look = looks.get(l.id) ?? 0
      // the preview is on the picked part that lies over this, here it would stick out at its sides
      const preview = rec.lift
      if (!only && markOf(l)) rec.lift = null, style.lift = false
      if (to > from) for (const p of parts(l, rec.channels, y0 + strip, inner)) {
        if (p.kind === 'spectral') {
          drawSpectrogram(g, rec, p.ch, from, to, view, PAD, p.y, p.h + (strip ? 0 : 1), dpr)
          // it hides what is under it
          if (only) { g.fillStyle = fade(theme.signal, .34 * sel); g.fillRect(from, p.y, to - from, p.h + 1) }
          continue
        }
        const at = place(l)
        if (p.ch) { g.fillStyle = fade(wave, .16); g.fillRect(from, Math.round(p.y), to - from, 1) }
        drawWave(g, rec, p.ch, from, to, view, PAD, v => p.y + 2 + at.to(v) * (p.h - 4), style, dpr)
      }
      rec.lift = preview
      if (l.automation) curve(l, c, rec, a, b, y0 + strip, inner, wave, back)
    }
    if (strip && w > 26) {
      g.font = '400 12px ' + face()
      g.textBaseline = 'middle'
      g.fillStyle = mix(mix(back, theme.ink, .72), dark, sel)
      const tx = Math.max(a, 0) + 10
      let extra = ''
      if (c.speed) extra += `   ${c.speed}%`
      if (c.pitch) extra += `   ${c.pitch > 0 ? '+' : ''}${(c.pitch / 100).toFixed(c.pitch % 100 ? 2 : 0)} st`
      if (!(editing && editing.id === c.id)) g.fillText(c.title + extra, tx, y0 + TITLE / 2 + 1.5, Math.max(20, 4000))
      if (over > .01 && b - tx > 60) {
        g.fillStyle = fade(rgbOf(wave), .7 * over)
        for (let i = 0; i < 3; ++i) { g.beginPath(); g.arc(Math.min(b, W) - 20 + i * 5, y0 + TITLE / 2 + 1, 1.3, 0, 7); g.fill() }
      }
    }
    // here it can be picked up, not on a picked part, that one stays clean
    if (simple && over && w > 70) {
      const wide = 22 + 14 * over, x = (Math.max(a, 0) + Math.min(b, W) - wide) / 2, clean = X(band.a) < x + wide + 8 && X(band.b) > x - 8 ? 1 - markOf(l) : 1
      g.fillStyle = fade(wave, .4 * over * clean); g.beginPath(); g.roundRect(x, y0 + 9, wide, 4, 2); g.fill()
    }
    // the edge that would be grabbed
    if (hover.clip?.id === c.id && hover.edge || drag?.edge && drag.clip.id === c.id) {
      const left = (drag?.edge ?? hover.edge) === 'left'
      g.fillStyle = wave
      g.beginPath(); g.roundRect(left ? a + 3.5 : b - 6, y0 + 8, 2.5, Math.min(h1 - 16, Math.max(14, h1 / 3)), 1.25); g.fill()
    }
    g.restore()
    g.globalAlpha = 1
  }
  const rgbOf = c => c

  // ---- what was cut out closes up or falls into its line, the rest slides to its new place
  let unread = false    // something on screen still waits for its new peaks
  const cuts = new Map(), slides = new Map(), gone = new Map()
  const CUT = 280, SLIDE = 260, SWEEP = 430, COME = 620
  const span = (l, a = -Infinity, b = Infinity) => l.clips.reduce((s, c) => s + Math.max(0, Math.min(b, c.end) - Math.max(a, c.start)), 0)
  let picked = null     // the marked time as it was on the last frame
  const mark = () => { const t = tl()?.$p; picked = t?.selectionEndTime > t?.selectionStartTime ? [t.selectionStartTime, t.selectionEndTime] : null }

  // the last frame of a lane, still on the canvas while the new state is being read
  function photo(l) {
    const c = document.createElement('canvas')
    c.width = canvas.width; c.height = Math.max(1, Math.round(l.h * dpr))
    const p = c.getContext('2d', { alpha: false })
    p.fillStyle = theme.stage
    p.fillRect(0, 0, c.width, c.height)
    p.drawImage(canvas, 0, -Math.round((RULER + l.y - view.y) * dpr))
    return c
  }

  let ended = false
  function compare(old, ends) {
    // back to the empty start the last one is swept away too, also when it was still being recorded
    const skip = (ends || ended) && !(simple && !scene.length) || drag || !known || !theme || still.peek() || !old.length
    ended = ends
    for (const id of gone.keys()) if (scene.some(l => l.id === id)) gone.delete(id)
    for (const l of [...gone.values()].sort((a, b) => a.at - b.at)) scene.splice(Math.min(l.at, scene.length), 0, l)
    if (skip) return
    const now = performance.now(), last = s => s.clips.reduce((m, c) => Math.max(m, c.end), 0)
    for (const [at, o] of old.entries()) {
      if (o.gone) continue
      const l = scene.find(s => s.id === o.id)
      if (!l) {
        for (const c of o.clips) soft.delete(o.id + ':' + c.id)
        const g = { ...o, gone: true, at, clips: [], picture: photo(o), since: now, edge: clamp(X(last(o)), 0, W), goal: 0, state: null, selected: false, labels: false }
        gone.set(o.id, g)
        scene.splice(Math.min(at, scene.length), 0, g)
        continue
      }
      if (o.labels) continue
      const were = new Map(o.clips.map(c => [c.id, c])), are = new Set(l.clips.map(c => c.id))
      const lost = o.clips.filter(c => !are.has(c.id)), less = span(o) - span(l)
      let cut = null, changed = false
      for (const c of l.clips) {
        const w = were.get(c.id), key = l.id + ':' + c.id
        if (w) { if (Math.abs(w.end - w.start - c.end + c.start) > 1e-4) changed = true; continue }
        const twin = lost.find(x => Math.abs(x.start - c.start) < 1e-4 && Math.abs(x.end - c.end) < 1e-4)
        if (twin) inherit(l.id + '/' + twin.id, l.id + '/' + c.id)
        // a rest of what was there doesn't come in as something new
        if (twin || less > 1e-4 || o.clips.some(x => x.end > c.start + 1e-4 && x.start < c.end - 1e-4)) soft.set(key, { ...soft.get(l.id + ':' + (twin ?? lost[0])?.id) ?? { sel: 0, hover: 0, rec: 0 }, in: 1 })
        else soft.delete(key)
      }
      for (const c of lost) soft.delete(l.id + ':' + c.id)
      if (less > 1e-4) {
        const marked = o.selected && picked && Math.abs(span(o, ...picked) - less) < .003 ? picked : null
        const whole = !marked && lost.length && Math.abs(lost.reduce((s, c) => s + c.end - c.start, 0) - less) < .003 ? [Math.min(...lost.map(c => c.start)), Math.max(...lost.map(c => c.end))] : null
        if (marked || whole) {
          const [a, b] = marked ?? whole
          // the rest moved up, or it stays and leaves a gap
          cut = { a, b, out: true, sharp: !!marked, closes: last(o) > b + 1e-4 && last(l) < last(o) - 1e-4 }
        }
      }
      if (less < -1e-4 && o.clips.length) {
        // something was put in or brought back, the rest makes room for it
        const t = tl()?.$p, a = t?.selectionStartTime, b = t?.selectionEndTime
        if (l.selected && b > a && Math.abs(span(l, a, b) + less) < .003) cut = { a, b, opens: true, closes: last(o) > a + 1e-4 && last(l) > last(o) + 1e-4 }
        else if (lost.length) changed = true
      }
      if (cut || changed) { cuts.set(l.id, { ...cut, last: last(o), picture: photo(o), start: view.start, zoom: view.zoom, since: now, born: 0 }); if (cut?.closes) continue }
      for (const c of l.clips) {
        const w = were.get(c.id)
        if (!w || Math.abs(w.start - c.start) < 1e-4 || Math.abs(w.end - w.start - c.end + c.start) > 1e-4) continue
        slides.set(l.id + ':' + c.id, { d: w.start - c.start + slid(l.id + ':' + c.id, now), at: now })
      }
    }
  }

  const inOut = p => p <= 0 ? 0 : p >= 1 ? 1 : p < .5 ? 4 * p ** 3 : 1 - (2 - 2 * p) ** 3 / 2
  function slid(key, now) {
    const s = slides.get(key)
    if (!s) return 0
    const left = 1 - (now - s.at) / SLIDE
    if (left <= 0) { slides.delete(key); return 0 }
    return s.d * left ** 3
  }

  // what is thrown away goes from right to left, behind an edge as round as the clips, and keeps its size
  function swept(x0, x1, top, h, e, sharp) {
    const x = x0 + (x1 - x0) * (1 - e), r = sharp ? 0 : simple ? 18 : 10
    g.beginPath(); g.roundRect(x0, top + (sharp ? 0 : 3), Math.max(0, x - x0), h - (sharp ? 0 : 6), [0, r, r, 0]); g.clip()
    g.globalAlpha = clamp((1 - e) / .06, 0, 1)
  }

  // a lane, on its way from the last state when there is one, -> still moving
  function after(l, top, k, now) {
    if (l.labels) { paintLabels(l, top, k); return false }
    const c = cuts.get(l.id)
    if (!c) { paintLane(l, top, k, now); return slides.size > 0 }
    outdated()
    unread = false
    const old = t => (t - c.start) * c.zoom + PAD, scale = c.picture.width / W
    // piece of the old picture, from time a to b, put where it belongs now
    const piece = (a, b, x0, x1, y, h) => { const s0 = clamp(old(a), 0, W), s1 = clamp(old(b), 0, W); if (s1 - s0 > .5 && x1 - x0 > .2 && h > .2) g.drawImage(c.picture, s0 * scale, 0, (s1 - s0) * scale, c.picture.height, x0, y, x1 - x0, h) }
    const p = c.born ? (now - c.born) / (c.out ? SWEEP : CUT) : 0, e = inOut(p)
    const a = Math.max(c.a ?? 0, T(0)), b = Math.min(c.b ?? 0, T(W)), wide = Math.max(0, b - a) * view.zoom
    if (c.opens && c.closes) roomTill = X(a) + wide * e
    if (!c.closes || c.opens) { paintLane(l, top, k, now); roomTill = Infinity }
    else {
      const x = X(a), gap = wide * (1 - e)
      g.save(); g.beginPath(); g.rect(0, top, x, l.h); g.clip(); paintLane(l, top, k, now); g.restore()
      g.save(); g.beginPath(); g.rect(x + gap, top, W, l.h); g.clip(); g.translate(gap, 0); paintLane(l, top, k, now); g.restore()
    }
    if (!c.born) {
      // the new peaks are a few ms away, the old picture stays until they are here
      if ((outdated() || unread) && now - c.since < 260) { g.drawImage(c.picture, 0, top, W, l.h); return true }
      c.born = now
      g.drawImage(c.picture, 0, top, W, l.h)
      return true
    }
    g.save()
    // in the middle of a clip the clip goes on under what comes or goes, there was a white hole before
    const left = c.closes && l.clips.find(n => n.start < c.a - 1e-3 && n.end > c.a - 1e-3), right = left && l.clips.find(n => n.end > (c.opens ? c.b : c.a) + 1e-3 && n.start < (c.opens ? c.b : c.a) + 1e-3)
    const under = right ? paperOf(theme.plain ? theme.ink : left.color, soft.get(l.id + ':' + left.id)?.hover ?? 0) : null
    if (under && c.out) { g.fillStyle = under; g.fillRect(X(a) - 1, top + 3, wide * (1 - e) + 2, l.h - 6) }
    if (c.opens && c.closes) {
      // the old picture parts at the seam, what is new shows in between
      const x = X(a), gap = wide * e, end = Math.max(old(c.last), 0) + 2
      g.fillStyle = theme.stage
      if (x + gap < W) g.fillRect(x + gap, top, W, l.h)
      piece(T(0), a, 0, x, top, l.h)
      const s0 = clamp(old(a), 0, W), w = Math.min(end, W) - s0
      if (w > .5) g.drawImage(c.picture, s0 * scale, 0, w * scale, c.picture.height, x + gap, top, w, l.h)
      g.globalAlpha = 1 - e
      if (under) { g.fillStyle = under; g.fillRect(x - 1, top + 3, gap + 2, l.h - 6) }
      else g.fillRect(x, top, gap, l.h)
    }
    else if (c.opens) { g.globalAlpha = 1 - e; piece(a, b, X(a), X(a) + wide, top, l.h) }
    else if (c.a === undefined) { g.globalAlpha = 1 - e; g.drawImage(c.picture, 0, top, W, l.h) }
    else { swept(X(a), X(a) + wide, top, l.h, e, c.closes && c.sharp && !under); piece(a, b, X(a), X(a) + wide, top, l.h) }
    g.restore()
    if (p >= 1) cuts.delete(l.id)
    return true
  }

  // ---- how loud amplify would make it, shown on the wave while its window is open
  const lift = { on: false, version: 0, to: 1, now: 1, tone: 0, done: 0, from: 0, until: 0, tracks: [] }
  const lifted = new Set()
  function louder(dt) {
    const api = engine('api')?.$p, p = api?.gainPreview
    if (!p) return false
    if (p.active) {
      if (!lift.on) { drop(); Object.assign(lift, { on: true, done: 0, now: 1, version: api.audioVersion }) }
      Object.assign(lift, { to: p.gain, from: p.from, until: p.to, tracks: p.tracks })
    } else if (lift.on) {
      lift.on = false
      if (api.audioVersion !== lift.version) lift.done = performance.now()
      else lift.to = 1
    }
    if (!lift.on && !lift.done && !lifted.size) return false
    const near = tau => still.peek() ? 1 : 1 - Math.exp(-dt / tau), way = Math.log(lift.to / lift.now)
    lift.now = Math.abs(way) < .0008 ? lift.to : lift.now * Math.exp(way * near(55))
    const tone = lift.on ? 1 : 0
    lift.tone = Math.abs(tone - lift.tone) < .004 ? tone : lift.tone + (tone - lift.tone) * near(lift.on ? 70 : 150)
    for (const l of scene) if (!l.labels && !l.gone && lift.tracks.includes(l.id)) for (const c of l.clips) {
      if (c.end <= lift.from || c.start >= lift.until) continue
      const rec = clipInfo(l.id, c, api.audioVersion ?? 0)
      if (!rec.ready) continue
      if (!rec.lift) { if (!lift.on) continue; rec.lift = { version: rec.version } }
      lifted.add(rec)
      Object.assign(rec.lift, { gain: lift.now, a: Math.round((lift.from - rec.origin) * rec.perSec), b: Math.round((lift.until - rec.origin) * rec.perSec) })
    }
    // applied: the stored peaks take over once they are here, called off: back to how it was
    if (!lift.on && (lift.done ? performance.now() - lift.done > 1400 && !lift.tone : lift.now === 1)) drop()
    return lift.on ? way !== 0 || lift.tone < 1 : lifted.size > 0
  }
  function drop() { for (const rec of lifted) rec.lift = null; lifted.clear(); Object.assign(lift, { done: 0, now: 1, to: 1, tone: 0 }) }

  const looks = new Map() // spectrogram settings of a track, counted up when they change

  // ---- gain curve
  const gain = { min: 0, max: 2, split: .5, value: 1 }
  let gainClip = null
  function wantGain(clip) {
    const m = engine('gain')
    if (!m || !clip) return
    if (m.$p.maxValue > m.$p.minValue) Object.assign(gain, { min: m.$p.minValue, max: m.$p.maxValue, split: m.$p.ySplitNormalized, value: m.$p.ySplitValue })
    if (gainClip?.id === clip.id || drag?.zone === 'gain') return
    gainClip = clip
    m.$put('clipKey', clip.key)
  }
  const gainY = v => {
    const { min, max, split, value } = gain
    const n = split > 0 && split < 1 ? v <= value ? (v - min) / (value - min) * split : split + (v - value) / (max - value) * (1 - split) : (v - min) / (max - min)
    return 1 - clamp(n, 0, 1)
  }
  const gainV = y => {
    const { min, max, split, value } = gain, n = clamp(1 - y, 0, 1)
    return split > 0 && split < 1 ? n <= split ? min + n / split * (value - min) : value + (n - split) / (1 - split) * (max - value) : min + n * (max - min)
  }
  const gainBox = (l) => { const strip = stripOf(l.h - 6); return { y: RULER + l.y - view.y + 3 + strip + 6, h: l.h - 6 - strip - 16 } }

  function curve(l, c, rec, a, b, y, height, wave, back) {
    const box = { y: y + 6, h: height - 12 }
    const own = gainClip?.id === c.id && engine('gain')?.$p.points
    const pts = own?.length ? own.map(p => [X(p.x) + (c.ghost ? X(c.start) - X(engine('gain').$p.clipStartTime) : 0), p.y]) : (rec.envelope ?? []).map(([t, v]) => [X(rec.origin + rec.shift + t), v])
    g.lineWidth = 2
    g.lineJoin = 'round'
    g.beginPath()
    if (!pts.length) { const yy = box.y + gainY(1) * box.h; g.moveTo(a, yy); g.lineTo(b, yy) }
    else {
      g.moveTo(a, box.y + gainY(pts[0][1]) * box.h)
      for (const [x, v] of pts) g.lineTo(x, box.y + gainY(v) * box.h)
      g.lineTo(b, box.y + gainY(pts.at(-1)[1]) * box.h)
    }
    g.strokeStyle = back; g.lineWidth = 5; g.stroke()
    g.strokeStyle = wave; g.lineWidth = 1.75; g.stroke()
    for (const [i, [x, v]] of pts.entries()) {
      const hot = own && (drag?.zone === 'gain' ? drag.index === i : hover.gain?.index === i)
      g.fillStyle = wave
      g.beginPath(); g.arc(x, box.y + gainY(v) * box.h, hot ? 6.5 : 4, 0, 7); g.fill()
      if (hot) {
        g.fillStyle = back
        g.beginPath(); g.arc(x, box.y + gainY(v) * box.h, 2.5, 0, 7); g.fill()
        chip(v < .001 ? '−∞ dB' : `${(20 * Math.log10(v)).toFixed(1).replace('-', '−')} dB`, x, box.y + gainY(v) * box.h - 14)
      }
    }
    if (hover.gain && hover.gain.index < 0 && hover.clip?.id === c.id && !drag) {
      g.fillStyle = fade(wave, .6)
      g.beginPath(); g.arc(hover.x, hover.y, 4, 0, 7); g.fill()
    }
  }

  let chips = []
  const chip = (text, x, y) => chips.push([text, x, y])

  // point or line of the curve close to the pointer
  function gainHit(l, c, x, y) {
    const box = gainBox(l), pts = gainClip?.id === c.id ? engine('gain')?.$p.points ?? [] : []
    const index = pts.findIndex(p => Math.hypot(X(p.x) - x, box.y + gainY(p.y) * box.h - y) < 10)
    if (index >= 0) return { index }
    let v = pts.length ? pts[0].y : 1
    const t = T(x)
    if (pts.length && t > pts[0].x) {
      v = pts.at(-1).y
      for (let i = 1; i < pts.length; ++i) if (t < pts[i].x) { const p = pts[i - 1], q = pts[i]; v = p.y + (q.y - p.y) * (t - p.x) / (q.x - p.x || 1); break }
    }
    return Math.abs(box.y + gainY(v) * box.h - y) < 9 ? { index: -1 } : null
  }

  // ---- picked frequencies on a spectrogram
  const freqY = new Map()
  function frequencyAt(id, f, h) {
    const key = `${id}|${looks.get(id) ?? 0}|${f}|${Math.round(h)}`
    if (!freqY.has(key)) {
      if (freqY.size > 500) freqY.clear()
      freqY.set(key, null)
      engine('waves')?.$call('frequencyToY', id, f, h).then(y => { freqY.set(key, y); request() })
    }
    return freqY.get(key)
  }
  const spectralBox = (l, y) => {
    const strip = stripOf(l.h - 6)
    const p = parts(l, 2, RULER + l.y - view.y + 3 + strip, l.h - 6 - strip - 4).find(p => p.kind === 'spectral' && (y === undefined || (y >= p.y && y < p.y + p.h)))
    return p && { trackId: l.id, channel: p.ch, top: gy(p.y), height: p.h, y: p.y }
  }
  function frequencyBand(l, x0, x1, visit) {
    const f = l.freq
    if (!l.spectral || !f || !(f.endFrequency > f.startFrequency) || f.startFrequency < 0) return
    const strip = stripOf(l.h - 6)
    for (const p of parts(l, 2, RULER + l.y - view.y + 3 + strip, l.h - 6 - strip - 4)) {
      if (p.kind !== 'spectral') continue
      const top = frequencyAt(l.id, f.endFrequency, p.h), low = frequencyAt(l.id, f.startFrequency, p.h)
      if (top !== null && low !== null) visit(p, p.y + top, p.y + low)
    }
  }

  // ---- vertical ruler
  function scales() {
    g.fillStyle = theme.stage
    g.fillRect(W - S, RULER, S, H)
    g.font = '400 10.5px ' + face()
    g.textBaseline = 'middle'
    for (const l of scene) {
      if (l.labels || !l.clips.length) continue
      const top = RULER + l.y - view.y + 3, strip = stripOf(l.h - 6)
      if (top > H || top + l.h < RULER) continue
      const type = l.host?.ruler?.$p.rulerType, linear = l.linear && !(type === 1)
      const at = place(l)
      for (const p of parts(l, 2, top + strip, l.h - 6 - strip - 4)) {
        const marks = []
        if (p.kind === 'spectral') {
          for (const f of [100, 500, 1000, 2000, 5000, 10000, 15000, 20000]) { const y = frequencyAt(l.id, f, p.h); if (y !== null && y >= 0 && y <= p.h) marks.push([p.y + y, f >= 1000 ? f / 1000 + 'k' : String(f)]) }
        } else if (linear) {
          const span = at.hi - at.lo, step = [1, .5, .25, .1, .05, .02, .01].find(s => span / s * 13 > p.h ? false : span / s >= 2) ?? 1
          for (let v = Math.ceil(at.lo / step) * step; v <= at.hi + 1e-9; v += step) marks.push([p.y + 2 + (at.hi - v) / (at.hi - at.lo) * (p.h - 4), (+v.toFixed(2)).toString().replace('-', '−')])
        } else {
          for (const d of [0, -3, -6, -12, -18, -24, -36, -48, -60, -96]) {
            if (d < -Math.abs(l.db)) continue
            for (const s of [1, -1]) { const v = s * 10 ** (d / 20); marks.push([p.y + 2 + at.to(v) * (p.h - 4), String(d).replace('-', '−')]) }
          }
          marks.push([p.y + 2 + at.to(0) * (p.h - 4), '−∞'])
        }
        let last = -99
        g.fillStyle = theme.ink3
        for (const [y, text] of marks.sort((m, n) => m[0] - n[0])) {
          if (y - last < 12 || y < p.y - 1 || y > p.y + p.h + 1) continue
          last = y
          g.fillText(text, W - S + 10, clamp(y, p.y + 6, p.y + p.h - 6))
        }
      }
    }
  }

  function scaleMenu(l, at) {
    const r = l.host?.ruler
    if (!r) return
    menu([
      ...(r.availableRulerTypes ?? []).map(t => ({ title: t.label, enabled: true, checked: r.$p.rulerType === t.value, run: () => r.$put('rulerType', t.value) })), '-',
      { title: 'Half wave', enabled: true, checked: !!r.$p.isHalfWave, run: () => r.$do('toggleHalfWave') }, '-',
      { title: 'Zoom in', enabled: !r.$p.isMaxZoom, run: () => r.$do('zoomIn') }, { title: 'Zoom out', enabled: !r.$p.isMinZoom, run: () => r.$do('zoomOut') },
      { title: 'Reset zoom', enabled: !r.$p.isDefaultZoom, run: () => r.$do('resetZoom') }
    ], at)
  }

  function labelBox(l, c, top) {
    const x0 = X(c.start), x1 = c.point ? x0 : X(c.end)
    return { x0, x1, y: top + 7 + c.level * LABEL_ROW, w: Math.max(c.text, x1 - x0), h: 21 }
  }

  function paintLabels(l, top, k) {
    g.fillStyle = fade(theme.ink, .03)
    g.beginPath(); g.roundRect(PAD, top + 3, W - PAD + 30, l.h - 6, 12); g.fill()
    const on = markOf(l), x0 = X(band.a) + .75, w = X(band.b) - .75 - x0
    if (on && w > .5) { g.fillStyle = hint(on); g.beginPath(); g.roundRect(x0, top + 3, w, l.h - 6, Math.min(10, w / 2)); g.fill() }
    g.save()
    g.beginPath(); g.rect(0, top + 3, W, l.h - 6); g.clip()
    for (const c of l.clips) {
      const box = labelBox(l, c, top)
      if (box.x0 > W || box.x0 + box.w < 0) continue
      const key = l.id + ':' + c.id
      const sel = softly(key, 'sel', c.selected || c.ghost ? 1 : 0, k), over = lit(l, c, k), enter = softly(key, 'in', 1, k * .7)
      g.globalAlpha = enter * (c.dragged && !c.ghost ? .3 : 1)
      const back = mix(mix(theme.stage, c.color, (theme.dark ? .3 : .75) + over * .12), theme.ink, sel)
      const text = mix(theme.ink, theme.stage, sel)
      g.fillStyle = fade(theme.ink, .28 + sel * .5)
      g.fillRect(Math.round(box.x0), box.y + 8, 1, l.h)
      if (!c.point) {
        g.fillRect(Math.round(box.x1), box.y + 8, 1, l.h)
        g.fillStyle = fade(theme.ink, .04 + sel * .05)
        g.fillRect(box.x0, box.y + 10, box.x1 - box.x0, l.h)
      }
      g.fillStyle = back
      g.beginPath(); g.roundRect(box.x0, box.y, box.w, box.h, 10.5); g.fill()
      const ring = softly(key, 'ring', c.focused ? 1 : 0, k)
    if (ring) { g.strokeStyle = fade(theme.ink, ring); g.lineWidth = 2; g.stroke() }
      g.fillStyle = text
      g.font = '400 12px ' + face()
      g.textBaseline = 'middle'
      if (!(editing && editing.id === c.id)) g.fillText(c.title, Math.max(box.x0, 0) + 10, box.y + box.h / 2 + .5, box.w - 16)
    }
    g.globalAlpha = 1
    g.restore()
  }

  // opens up where the pointer is, its edges run after the real ones, let go of it closes. -> still moving
  const band = { a: 0, b: 0, on: 0 }
  function selection() {
    const t = tl()?.$p, a = t?.selectionStartTime, b = t?.selectionEndTime
    const is = b > a && scene.some(l => l.selected && !l.gone), near = tau => still.peek() ? 1 : 1 - Math.exp(-tick / tau)
    // what was cut out took its mark along
    if (!is && (!band.on || cuts.size)) { band.on = 0; return false }
    let moving = false
    const run = (from, to, k, unit) => { const v = from + (to - from) * k; if (Math.abs(to - v) * unit < .3) return to; moving = true; return v }
    if (is) {
      if (!band.on) { band.a = band.b = hand ? clamp(T(hand.x), a, b) : (a + b) / 2; if (cuts.size) { band.a = a; band.b = b } }
      const k = near(drag ? 26 : 70)
      band.a = run(band.a, a, k, view.zoom)
      band.b = run(band.b, b, k, view.zoom)
      for (const l of scene) if (!l.gone) softly('lane' + l.id, 'mark', l.selected ? 1 : 0, band.on ? near(55) : 1)
    }
    band.on = run(band.on, is ? 1 : 0, near(is ? 55 : 65), 40)
    return moving
  }
  let roomTill = Infinity      // while the rest still makes room it ends there
  const markOf = l => band.on * (soft.get('lane' + l.id)?.mark ?? 0)

  // the picked part is a piece of its own, the pastel w/ the wave dark in it, round on all four corners
  function paintMark(l, y0, h1, now) {
    const on = markOf(l), x0 = X(band.a) + .75, x1 = Math.min(X(band.b), roomTill) - .75, w = x1 - x0
    if (!on || w < .5 || x1 < 0 || x0 > W) return
    g.save()
    g.beginPath(); g.roundRect(x0, y0, w, h1, Math.max(0, Math.min(simple ? 18 : 10, w / 2, h1 / 2)))
    // where there's no sound it is only a hint of it
    g.fillStyle = hint(on)
    g.fill()
    g.clip()
    for (const pass of [0, 1]) for (const c of l.clips) {
      if ((c.ghost || c.selected ? 1 : 0) !== pass) continue
      const by = slides.size ? slid(l.id + ':' + c.id, now) * view.zoom : 0, from = X(c.start) + by, to = Math.max(from + 3, X(endOf(c)) + by)
      if (to < x0 || from > x1) continue
      if (by) { g.save(); g.translate(by, 0) }
      clipFace(l, c, from - by, to - by, y0, h1, 0, Math.max(on, soft.get(l.id + ':' + c.id)?.sel ?? 0), { from: x0 - by, to: x1 - by })
      if (by) g.restore()
    }
    // the side that would be taken along
    const taken = hover.zone === 'select' && hover.lane?.id === l.id ? hover.edge : null, near = still.peek() ? 1 : 1 - Math.exp(-tick / 60)
    for (const side of ['left', 'right']) {
      const v = softly('lane' + l.id, side, taken === side ? 1 : 0, near), tall = clamp(h1 / 3, 12, 44)
      if (!v || w < 26) continue
      g.fillStyle = fade(ON, .6 * v * on)
      g.beginPath(); g.roundRect(side === 'left' ? x0 + 5 : x1 - 7.5, y0 + (h1 - tall) / 2, 2.5, tall, 1.25); g.fill()
    }
    g.restore()
  }

  // picked pitches, a frame inside of it
  function frequencies() {
    if (!band.on) return
    const x0 = X(band.a), x1 = X(band.b)
    if (x1 < 0 || x0 > W) return
    for (const l of scene) if (l.selected && !l.gone) frequencyBand(l, x0, x1, (p, top, low) => {
      g.globalAlpha = band.on
      g.strokeStyle = theme.ink
      g.lineWidth = 1.5
      g.beginPath(); g.roundRect(x0, top, x1 - x0, Math.max(3, low - top), Math.min(6, (x1 - x0) / 2, Math.max(1.5, (low - top) / 2))); g.stroke()
    })
    g.globalAlpha = 1
  }

  // over the picked part the playhead has the same colour, so in there it is as dark as the wave
  let shade = ''
  function shadeHead(x) {
    let css = '', dot = ''
    const within = band.on > .5 && x > X(band.a) + 1 && x < X(band.b) - 1
    for (const l of scene) {
      const c = l.gone || l.labels ? null : l.clips.find(c => x > X(c.start) + 1 && x < X(endOf(c)) - 1)
      if (!c || !(within && markOf(l) > .5) && !(soft.get(l.id + ':' + c.id)?.sel > .5)) continue
      const top = RULER + l.y - view.y + 3, low = top + l.h - 6, color = picks(c)[1]
      css += `,var(--head) ${top}px,${color} ${top}px,${color} ${low}px,var(--head) ${low}px`
      if (top < 14 && low > 14 && !RULER) dot = color
    }
    if (css === shade) return
    shade = css
    const put = (n, v) => v ? playhead.style.setProperty(n, v) : playhead.style.removeProperty(n)
    put('--needle', css && `linear-gradient(var(--head) 0px${css})`)
    put('--on', dot)
  }

  function leadIn() {
    const p = engine('leadIn')?.$p
    if (!p?.visible) return
    g.fillStyle = fade(theme.signal, .1)
    for (const l of scene) if (p.trackIds?.includes(l.id)) g.fillRect(X(p.startTime), RULER + l.y - view.y + 3, X(pos.shown) - X(p.startTime), l.h - 6)
  }

  function splitGuide() {
    const s = engine('splitTool')?.$p
    if (!s?.active || !hover.lane || hover.lane.labels || drag) return
    const lanes = s.singleTrack ? [hover.lane] : scene.filter(l => !l.labels)
    const snapped = s.guidelinePosition + PAD, x = Math.abs(snapped - hover.x) < 14 ? snapped : hover.x
    g.fillStyle = theme.ink
    for (const l of lanes) { g.beginPath(); g.roundRect(x - .75, RULER + l.y - view.y + 1, 1.5, l.h - 2, 1); g.fill() }
  }

  function head() {
    let x = drag?.zone === 'playhead' ? drag.x : X(pos.shown)
    // a jump while the view turns too goes straight to where it ends up on screen, it flew off to the side and back
    const turns = view.start !== want.start || view.zoom !== want.zoom, to = PAD + (pos.at - want.start) * want.zoom
    if (drag || playing() || recording() || still.peek() || to < 0 || to > W) pos.fly = null
    else if (pos.hop && turns) pos.fly ??= { x: clamp(pos.x, -20, W + 20), at: before }
    if (pos.fly) {
      const left = 1 - clamp((before - pos.fly.at) / FLY, 0, 1)
      if (left || turns) { x = to + (pos.fly.x - to) * left ** 3; softMoving = true } else pos.fly = null
    }
    if (iris?.paper) x = irisHead(x)
    shadeHead(x)
    playhead.style.transform = `translateX(${x}px)`
    playhead.style.visibility = x < 4 || x > W || wet && !wet.line ? 'hidden' : 'visible'
    if (simple) budHead()
    pos.x = x
    wet?.moved()
  }

  function bars() {
    const end = Math.max(engine('api')?.$p.totalTime ?? 0, T(W), 1)
    const size = (W - PAD) / view.zoom / end
    barH.style.display = size >= .995 && view.start < .001 ? 'none' : ''
    barH.style.width = Math.max(36, size * (W - 16)) + 'px'
    barH.style.transform = `translateX(${6 + view.start / end * (W - 16)}px)`
    const all = total + 90, room = H - RULER, run = H - UNDER - 12
    barV.style.display = all <= room ? 'none' : ''
    barV.style.height = Math.max(30, room / all * run) + 'px'
    barV.style.transform = `translateY(${UNDER + view.y / all * run}px)`
  }

  for (const [bar, axis] of [[barH, 'x'], [barV, 'y']]) {
    let from = null
    bar.addEventListener('pointerdown', e => { from = { p: axis === 'x' ? e.clientX : e.clientY, start: want.start, y: want.y }; bar.setPointerCapture(e.pointerId); bar.classList.add('held'); e.stopPropagation() })
    bar.addEventListener('pointermove', e => {
      if (!from) return
      if (axis === 'x') byHand()
      if (axis === 'x') scrollTo({ start: from.start + (e.clientX - from.p) / (W - 16) * Math.max(engine('api').$p.totalTime, T(W), 1) }, 20)
      else scrollTo({ y: from.y + (e.clientY - from.p) / (H - UNDER - 12) * (total + 90) }, 20)
    })
    for (const n of ['pointerup', 'pointercancel']) bar.addEventListener(n, () => { from = null; bar.classList.remove('held') })
  }

  // ---- what is under the pointer
  function hit(x, y) {
    const t = tl()?.$p ?? {}
    if (simple && y < 24 && Math.abs(x - pos.x) < 9) {
      const lane = scene.find(l => !l.gone && y + view.y >= l.y && y + view.y < l.y + l.h), t = T(x)
      return { zone: 'playhead', on: { lane, clip: lane?.clips.find(c => !c.ghost && t >= c.start && t <= endOf(c)) }, x, y }
    }
    if (y < RULER) {
      if (Math.abs(x - pos.x) < 9 && y > 21) return { zone: 'playhead', x, y }
      return { zone: y < 21 ? 'loop' : 'ruler', x, y }
    }
    const ly = y - RULER + view.y
    const lane = scene.find(l => !l.gone && ly >= l.y && ly < l.y + l.h)
    if (!lane) return { zone: 'below', x, y }
    const top = lane.y, inY = ly - top
    if (!simple && inY > lane.h - 5) return { zone: 'resize', lane, x, y }
    if (S && x > W - S && !lane.labels) return { zone: 'scale', lane, x, y }
    let band = null
    if (lane.selected && x > X(t.selectionStartTime) && x < X(t.selectionEndTime)) frequencyBand(lane, 0, 0, (p, a, b) => { if (Math.abs(y - a) < 5) band = 'top'; else if (Math.abs(y - b) < 5) band = 'low' })
    if (band) return { zone: 'band', side: band, lane, x, y }
    if (lane.selected && t.selectionEndTime > t.selectionStartTime) {
      if (Math.abs(x - X(t.selectionStartTime)) < 5 && inY > lane.h * .4) return { zone: 'select', edge: 'left', lane, x, y }
      if (Math.abs(x - X(t.selectionEndTime)) < 5 && inY > lane.h * .4) return { zone: 'select', edge: 'right', lane, x, y }
    }
    if (lane.labels) {
      for (const c of [...lane.clips].reverse()) {
        const b = labelBox(lane, c, RULER + top - view.y)
        if (y < b.y || y > b.y + b.h || x < b.x0 - 5 || x > b.x0 + b.w + 5) continue
        const edge = Math.abs(x - b.x0) < 5 ? 'left' : !c.point && Math.abs(x - b.x1) < 6 ? 'right' : null
        return { zone: 'clip', lane, clip: c, title: !edge, edge, x, y }
      }
      return { zone: 'lane', lane, x, y }
    }
    let found = null
    for (const c of lane.clips) {
      if (c.ghost) continue
      const x0 = X(c.start), x1 = X(endOf(c))
      if (x < x0 - EDGE / 2 || x > x1 + EDGE / 2) continue
      const inside = x >= x0 && x <= x1
      if (!found || inside) found = { c, x0, x1 }
      if (inside) break
    }
    if (!found) return { zone: 'lane', lane, x, y }
    const { c, x0, x1 } = found
    const reach = Math.min(EDGE, (x1 - x0) / 3)
    const edge = inY < Math.max(TITLE + 6, lane.h / 3) ? x - x0 < reach ? 'left' : x1 - x < reach ? 'right' : null : null
    const title = !edge && inY < TITLE + 3 && lane.h > 52 || !edge && lane.h <= 52 && inY < lane.h / 2
    if (!edge && !title) {
      if (lane.automation) { const near = gainHit(lane, c, x, y); if (near) return { zone: 'gain', gain: near, lane, clip: c, x, y } }
      if (lane.stereo && lane.host?.items?.$p.asymmetricStereoHeightsPossible) {
        const strip = stripOf(lane.h - 6), inner = lane.h - 10 - strip
        if (Math.abs(inY - 3 - strip - inner * lane.ratio) < 4) return { zone: 'channels', lane, clip: c, strip, inner, x, y }
      }
    }
    return { zone: 'clip', lane, clip: c, edge, title, menu: !simple && title && x > Math.min(x1, W) - 26 && x1 - x0 > 80, x, y }
  }

  function cursor(z, e) {
    if (drag?.zone === 'gain') return 'grabbing'
    if (drag?.zone === 'band' || drag?.zone === 'channels') return 'ns-resize'
    if (z.zone === 'gain') return z.gain.index < 0 ? 'copy' : 'grab'
    if (z.zone === 'band' || z.zone === 'channels') return 'ns-resize'
    if (z.zone === 'scale') return 'pointer'
    if (drag) return drag.edge || drag.zone === 'select' ? 'ew-resize' : drag.zone === 'move' ? 'grabbing' : drag.zone === 'resize' ? 'ns-resize' : drag.zone === 'playhead' ? 'grabbing' : null
    if (z.zone === 'resize') return 'ns-resize'
    if (z.zone === 'select') return 'ew-resize'
    if (z.zone === 'playhead') return 'grab'
    if (z.zone === 'loop') return 'pointer'
    if (z.edge) return e?.altKey ? 'col-resize' : 'ew-resize'
    if (z.title) return z.menu ? 'pointer' : 'grab'
    return z.zone === 'lane' || z.zone === 'clip' ? 'text' : 'default'
  }

  // ---- pointer work, the engine does the editing
  const at = e => { const r = canvas.getBoundingClientRect(); hand = { x: e.clientX - r.left, y: e.clientY - r.top }; return [hand.x, hand.y] }
  const gx = x => x - PAD
  // short projects sit in the middle, the engine counts from the first track
  const gy = y => y - RULER + Math.min(0, view.y)
  let later = null
  const eachFrame = fn => { if (!later) requestAnimationFrame(() => { const f = later; later = null; f?.() }); later = fn }

  canvas.addEventListener('pointerdown', e => {
    const [x, y] = at(e)
    const z = hit(x, y)
    const G = engine('gestures')
    if (!G) return
    canvas.focus({ preventScroll: true })
    emitPage('page.canvasFocus')
    if (e.button === 1) { drag = { zone: 'pan', x, y, start: want.start, top: want.y }; canvas.setPointerCapture(e.pointerId); return }
    if (e.button !== 0) return
    canvas.setPointerCapture(e.pointerId)

    if (z.zone === 'loop') { drag = { zone: 'loop' }; engine('playRegionController').$do('startInteraction', gx(x), e.ctrlKey) }
    else if (z.zone === 'ruler') { drag = { zone: 'ruler', x }; G.$do('rulerSeek', gx(x)) }
    else if (z.zone === 'playhead') { drag = { zone: 'playhead', x, from: z.on }; playhead.classList.add('held') }
    // simple mode has no bar, the empty top moves the window and still takes a click
    else if (simple && !z.lane && e.clientY < TOP) drag = { zone: 'window', from: [e.clientX, e.clientY], add: e.ctrlKey || e.shiftKey }
    else if (z.zone === 'resize') { drag = { zone: 'resize', lane: z.lane, last: e.clientY }; resizing = z.lane.id }
    else if (z.zone === 'select') { const t = tl().$p; drag = { zone: 'select', anchor: z.edge === 'left' ? t.selectionEndTime : t.selectionStartTime } }
    else if (z.zone === 'scale') { drag = { zone: 'none' }; scaleMenu(z.lane, spot(e, z)) }
    else if (z.zone === 'band') { drag = { zone: 'band' }; G.$do('frequencyStart', spectralBox(z.lane, y), z.side === 'top') }
    else if (z.zone === 'channels') drag = { zone: 'channels', from: z }
    else if (z.zone === 'gain') {
      const m = engine('gain'), box = gainBox(z.lane)
      drag = { zone: 'gain', index: z.gain.index, box, from: z, moved: false }
      if (z.gain.index >= 0 && e.altKey) { m.$do('removePoint', z.gain.index, true); drag = { zone: 'none' } }
      else if (z.gain.index < 0) {
        const d = drag, at = T(x)
        m.$call('addPoint', at, gainV((y - box.y) / box.h), true).then(() => {
          const pts = m.$p.points ?? []
          d.index = pts.reduce((best, p, i) => Math.abs(p.x - at) < Math.abs((pts[best]?.x ?? 1e9) - at) ? i : best, 0)
        })
      }
    }
    else if (z.menu && e.detail === 1) { drag = { zone: 'none' }; clipMenu(z, e) }
    else if (z.edge && !engine('splitTool')?.$p.active) {
      drag = { zone: 'edge', edge: z.edge, clip: z.clip, lane: z.lane, stretch: e.altKey, moved: false }
      if (z.lane.labels) z.lane.host.items.$do('selectLabelWithSharedStalk', z.clip.key, z.edge === 'right')
      G.$do('edgeStart', z.clip.key)
    } else {
      drag = { zone: z.title ? 'move' : 'sweep', from: z }
      // the mover takes what is selected, so pick the clip first
      if (z.title && !engine('splitTool')?.$p.active) {
        const t = tl().$p, at = T(x), items = z.lane.host.items
        if (z.lane.labels) items.$do('selectLabel', z.clip.key)
        else if ((!(z.lane.row.isMultiSelectionActive && z.clip.selected) || e.ctrlKey || e.shiftKey) && !(z.lane.selected && at > t.selectionStartTime && at < t.selectionEndTime)) items.$do('selectClip', z.clip.key)
      }
      if (engine('splitTool')?.$p.active) G.$do('hover', gx(x), gy(y), !!z.clip)
      G.$do('press', gx(x), gy(y), z.title ? z.clip.key : null, e.ctrlKey || e.shiftKey, z.lane?.spectral && !z.title ? spectralBox(z.lane, y) ?? null : null)
    }
    canvas.style.cursor = cursor(z, e) ?? canvas.style.cursor
    request()
  })

  canvas.addEventListener('pointermove', e => {
    const [x, y] = at(e)
    const G = engine('gestures')
    if (!drag) {
      hover = hit(x, y)
      canvas.style.cursor = cursor(hover, e)
      if (G && y > RULER) eachFrame(() => !drag && G.$do('hover', gx(x), gy(y), !!hover.clip))
      else if (guide !== null) guide = null
      return request()
    }
    if (!G) return
    if (drag.zone === 'window') { if (Math.hypot(e.clientX - drag.from[0], e.clientY - drag.from[1]) >= 4) { drag = null; canvas.releasePointerCapture(e.pointerId); emitPage('window.drag') } return }
    if (drag.zone === 'pan') byHand()
    if (drag.zone === 'pan') return scrollTo({ start: drag.start - (x - drag.x) / view.zoom, y: drag.top - (y - drag.y) }, 20)
    if (drag.zone === 'resize') {
      const d = Math.round(e.clientY - drag.last)
      if (d) { drag.last += d; drag.lane.host.view.$do('changeTrackHeight', d) }
      return
    }
    if (drag.zone === 'playhead' || drag.zone === 'ruler') { drag.zone = 'playhead'; drag.from = null; playhead.classList.add('held'); drag.x = Math.max(PAD - view.start * view.zoom, x); request() }
    if (drag.zone === 'edge') { drag.moved = true; drag.stretch = e.altKey }
    const d = drag
    eachFrame(() => {
      if (d !== drag) return
      if (d.zone === 'loop') engine('playRegionController').$do('updatePosition', gx(x))
      else if (d.zone === 'playhead') G.$do('playheadDrag', gx(d.x))
      else if (d.zone === 'select') G.$do('selectionResize', d.anchor, gx(x), false)
      else if (d.zone === 'band') G.$do('frequencyMove', gy(y), false)
      else if (d.zone === 'channels') d.from.lane.host.view.$do('changeChannelHeightRatio', clamp((y - (RULER + d.from.lane.y - view.y) - 3 - d.from.strip) / d.from.inner, .05, .95))
      else if (d.zone === 'gain' && d.index >= 0) { d.moved = true; engine('gain').$do('setPoint', d.index, T(x), gainV((y - d.box.y) / d.box.h), false) }
      else if (d.zone === 'edge') edge(d, x, y, false)
      else if (d.zone === 'move' || d.zone === 'sweep') G.$do('move', gx(x), gy(y))
    })
  })

  function edge(d, x, y, done) {
    const G = engine('gestures'), left = d.edge === 'left'
    if (d.lane.labels) return G.$do('labelEdgeMove', d.clip.key, left, linked(d, left) ?? { $k: [-1, -1] }, false, gx(x), gy(y), done)
    const many = d.clip.selected && scene.reduce((n, l) => n + l.clips.filter(c => c.selected).length, 0) > 1
    G.$do('edgeMove', d.clip.key, left, d.stretch, many ? 2 : 0, gx(x), gy(y), done)
  }

  // label that shares this edge goes along
  function linked(d, left) {
    const t = left ? d.clip.start : d.clip.end
    return d.lane.clips.find(c => c.id !== d.clip.id && !c.point && Math.abs((left ? c.end : c.start) - t) < 1e-9)?.key
  }

  function finish(e, cancelled) {
    if (!drag) return
    const [x, y] = at(e)
    const G = engine('gestures'), d = drag
    later = null
    drag = null
    resizing = null
    playhead.classList.remove('held')
    if (!G) return
    if (d.zone === 'gain') { if (d.index >= 0 && d.moved) cancelled ? engine('gain').$do('cancelDrag') : engine('gain').$do('setPoint', d.index, T(x), gainV((y - d.box.y) / d.box.h), true) }
    else if (d.zone === 'window') { if (!cancelled) { G.$do('press', gx(x), gy(y), null, d.add, null); G.$do('release', gx(x), gy(y), null) } }
    else if (d.zone === 'band') G.$do('frequencyMove', gy(y), true)
    else if (cancelled) d.zone === 'edge' ? G.$do('edgeCancel', d.clip.key) : G.$do('cancel')
    else if (d.zone === 'loop') engine('playRegionController').$do('finishInteraction', gx(x))
    else if (d.zone === 'playhead') { pos.at = pos.last = pos.shown = T(d.x); pos.hop = 0; pos.base = null; G.$do('rulerSeek', gx(d.x)) }
    else if (d.zone === 'select') G.$do('selectionResize', d.anchor, gx(x), true)
    else if (d.zone === 'edge') edge(d, x, y, true)
    else if (d.zone === 'move' || d.zone === 'sweep') G.$do('release', gx(x), gy(y), hit(x, y).clip?.key ?? null)
    hover = hit(x, y)
    canvas.style.cursor = cursor(hover, e)
    request()
  }
  canvas.addEventListener('pointerup', e => finish(e, false))
  canvas.addEventListener('pointercancel', e => finish(e, true))
  // a menu over it went away
  canvas.addEventListener('pointerenter', e => { if (!drag) { hover = hit(...at(e)); request() } })
  canvas.addEventListener('pointerleave', () => { if (!drag) { hand = null; hover = { zone: 'none' }; guide = null; request() } })
  onPage('escape', () => { if (drag) { engine('gestures')?.$do(drag.zone === 'edge' ? 'edgeCancel' : 'cancel', ...(drag.zone === 'edge' ? [drag.clip.key] : [])); drag = null; request() } })

  canvas.addEventListener('dblclick', e => {
    const [x, y] = at(e)
    const z = hit(x, y)
    if (simple && !z.lane && e.clientY < TOP) return emitPage('window.maximize')
    if (z.zone === 'gain') { if (z.gain.index >= 0) engine('gain')?.$do('removePoint', z.gain.index, true); return }
    if (z.zone === 'clip' && z.title && (!simple || z.lane.labels)) return rename(z.lane, z.clip)
    if (z.zone === 'lane' && z.lane.labels) return
    if (z.zone === 'clip' || z.zone === 'lane') engine('gestures')?.$do('doubleClick', gx(x), gy(y), z.clip?.key ?? null)
  })

  // where a menu opens and what it is for
  const spot = (e, z) => ({ x: e.clientX, y: e.clientY, of: [z.zone === 'scale' || z.zone === 'gain' ? z.zone : '', z.lane?.id, z.clip?.id].join() })

  canvas.addEventListener('contextmenu', e => {
    e.preventDefault()
    const [x, y] = at(e)
    const z = hit(x, y)
    const p = spot(e, z)
    if (y < RULER) return engineMenu('timelineMenu', { ...p, of: 'ruler' })
    if (onmenu && !z.lane?.labels) return onmenu(z, p, Math.max(0, T(x)), about(z.on ?? z))
    const t = tl().$p
    const inside = z.lane?.selected && t.selectionEndTime > t.selectionStartTime && T(x) >= t.selectionStartTime && T(x) <= t.selectionEndTime
    if (z.zone === 'scale') return scaleMenu(z.lane, p)
    if (z.zone === 'gain' && z.gain.index >= 0) return menu([{ title: 'Remove point', enabled: true, run: () => engine('gain').$do('removePoint', z.gain.index, true) }], p)
    if (inside && z.lane.spectral && z.lane.freq?.endFrequency > z.lane.freq?.startFrequency) return engineMenu('spectralMenu', p, m => { m.$put('trackId', z.lane.id); m.$put('trackTitle', z.lane.row.trackTitle) }, about(z))
    if (inside && !z.title) return engineMenu('selectionMenu', p, null, about(z))
    if (z.clip) return clipMenu(z, p)
    engineMenu('canvasMenu', p)
  })

  function clipMenu(z, e) {
    const p = e.clientX === undefined ? e : spot(e, z)
    if (z.lane.labels) return engineMenu('labelMenu', p, m => { z.lane.host.items.$do('selectLabel', z.clip.key); m.$put('labelKey', z.clip.key) }, about(z))
    const many = z.clip.selected && scene.reduce((n, l) => n + l.clips.filter(c => c.selected).length, 0) > 1
    if (onmenu) return onmenu({ lane: z.lane, clip: z.clip, title: true }, p, z.clip.start, about(z))
    if (many) return engineMenu('multiClipMenu', p, null, about(z))
    if (!z.clip.selected) z.lane.host.items.$do('selectClip', z.clip.key)
    engineMenu('clipMenu', p, m => m.$put('clipKey', z.clip.key), about(z))
  }

  function rename(lane, clip) {
    if (editing) return
    const place = () => {
      const l = scene.find(s => s.id === lane.id), c = l?.clips.find(s => s.id === clip.id)
      if (!c) return close()
      const b = l.labels ? labelBox(l, c, RULER + l.y - view.y) : { x0: X(c.start), y: RULER + l.y - view.y + 5, w: X(c.end) - X(c.start) }
      const left = Math.max(b.x0, 0) + 3
      input.style.left = left + 'px'
      input.style.top = b.y + 'px'
      input.style.width = clamp(b.w - 6, 90, 280) + 'px'
    }
    const close = () => { if (!editing) return; editing = null; input.remove(); canvas.focus({ preventScroll: true }); request() }
    const input = textField(clip.title, {
      cls: '.rename', label: 'Name',
      onset(v) { if (v !== clip.title) lane.host.items.$do(lane.labels ? 'changeLabelTitle' : 'changeClipTitle', clip.key, v); close() },
      oncancel: close
    })
    editing = place
    editing.id = clip.id
    area.append(input)
    place()
    request()
  }

  area.addEventListener('wheel', e => {
    e.preventDefault()
    closePopups()
    const [x, py] = at(e)
    if (e.ctrlKey && S && x > W - S) { const l = hit(x, py).lane; return l?.host?.ruler?.$do(e.deltaY < 0 ? 'zoomIn' : 'zoomOut') }
    const unit = e.deltaMode === 1 ? 30 : 1
    if (e.ctrlKey) return zoomBy(Math.exp(-clamp(e.deltaY * unit, -160, 160) * .0032), Math.max(PAD, x))
    const dx = (e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX) * unit, dy = (e.shiftKey ? 0 : e.deltaY) * unit
    if (dx) byHand()
    scrollTo({ start: want.start + dx / view.zoom, y: want.y + dy })
    if (!drag) { const p = at(e); hover = hit(...p) }
  }, { passive: false })

  // ---- files dropped in from outside
  const files = e => e.dataTransfer?.types.includes('Files')
  area.addEventListener('dragover', e => {
    if (!files(e)) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'copy'
    area.classList.add('dropping')
    const [x, y] = at(e)
    hover = hit(x, y)
    into = hover.lane && !hover.lane.labels ? hover.lane.id : null
    area.classList.toggle('into', into !== null)
    guide = Math.max(0, T(x))
    request()
  })
  area.addEventListener('dragleave', e => { if (!area.contains(e.relatedTarget)) { area.classList.remove('dropping'); guide = into = null; request() } })
  area.addEventListener('drop', e => {
    if (!files(e)) return
    e.preventDefault()
    area.classList.remove('dropping')
    const [x, y] = at(e)
    const z = hit(x, y)
    guide = into = null
    emitPage('files.drop', { trackId: z.lane?.id ?? -1, time: scene.length ? Math.max(0, T(x)) : 0 }, [...e.dataTransfer.files])
  })

  // ---- the engine talks back
  onPage('guideline', t => { const v = t ?? null; if (guide !== v) { guide = v; request() } })
  onPage('timeline.menu', () => { const r = canvas.getBoundingClientRect(); engineMenu('timelineMenu', { x: r.left + PAD, y: r.top + RULER }, null, { focusFirst: true }) })
  onBatch(() => { stale = true; request() })

  effect(() => {
    const t = tl()
    known = false
    sent.length = 0
    if (!t) return
    untracked(() => {
      t.$on('$set', p => {
        if (!('frameStartTime' in p) && !('zoom' in p)) return
        const mine = sent.some(([s, z]) => near(s, t.$p.frameStartTime) && near(z, t.$p.zoom))
        // its own page turns while the page glides, only a new zoom counts then
        if (!mine && known && follows() && near(t.$p.zoom, want.zoom) && performance.now() > follow.until && t.$p.updateDisplayWhilePlayingEnabled !== false) return void (sent.length = 0)
        if (!mine && known) {
          const follow = drag || engine('playback')?.$p.isPlaying || engine('playback')?.$p.isRecording
          sent.length = 0
          adopt(false)
          quick = follow ? 30 : 90
        }
      })
      engine('waves')?.$on('spectrogramSettingsChanged', id => { looks.set(id, (looks.get(id) ?? 0) + 1); freqY.clear(); request() })
      t.$on('viewContentYChangeRequested', d => scrollTo({ y: want.y + d }, 90))
      size(true)
    })
  })
  effect(() => {
    const v = engine('tracksView')
    const y = v?.tracksVerticalOffset
    if (v && !(simple && total < H) && Math.abs(y - want.y) > 1.5 && y !== toldY) { toldY = y; want.y = Math.max(0, y); quick = 90; request() }
  })
  effect(() => {
    // the engine opens title fields and menus from the keyboard
    for (const row of tracks()?.$rows ?? []) {
      const items = engine('track:' + row.trackId)?.items
      if (!items || items.$wired) continue
      Reflect.set(items, '$wired', true)
      const find = key => { if (stale) build(); const lane = scene.find(l => l.id === row.trackId); const clip = lane?.clips.find(c => c.id === key.$k[1]); return clip && { lane, clip } }
      items.$on('itemTitleEditRequested', key => { const f = find(key); if (f) rename(f.lane, f.clip) })
      items.$on('requestClipTitleEdit', i => { const lane = scene.find(l => l.id === row.trackId); if (lane?.clips[i]) rename(lane, lane.clips[i]) })
      items.$on('itemContextMenuOpenRequested', key => {
        const f = find(key), r = canvas.getBoundingClientRect()
        if (f) clipMenu(f, { x: r.left + Math.max(PAD, X(f.clip.start)) + 10, y: r.top + RULER + f.lane.y - view.y + TITLE })
      })
    }
  })
  effect(() => {
    // a fresh label starts w/ its name open
    for (const row of tracks()?.$rows ?? []) {
      if (row.trackType !== TYPE.label) continue
      const items = engine('track:' + row.trackId)?.items
      for (const r of items?.$rows ?? []) {
        if (!r.item?.titleEditRequested) continue
        untracked(() => {
          items.$do('titleEditRequestHandled', r.item.$p.key)
          setTimeout(() => { if (stale) build(); const lane = scene.find(l => l.id === row.trackId); const clip = lane?.clips.find(c => c.id === r.item.$p.key.$k[1]); if (clip) rename(lane, clip) })
        })
      }
    }
  })
  effect(() => { engine('api')?.dark; engine('api')?.highContrast; engine('api')?.plainClips; engine('api')?.fontFamily; engine('api')?.signalColor; theme = null; themeUntil = performance.now() + 460; request() })

  let toldTotal = -1
  effect(() => {
    const all = tracks()?.totalTracksHeight
    if (all !== undefined && all !== toldTotal) { toldTotal = all; tl()?.$do('onResizeFrameContentHeight', all + 90) }
  })

  function size(force) {
    // the box itself, a page that is still sliding in measures smaller
    const c = getComputedStyle(area), r = { width: parseFloat(c.width), height: parseFloat(c.height) }
    if (!r.width || !r.height) return
    const d = devicePixelRatio || 1
    if (!force && r.width === W && r.height === H && d === dpr) return
    W = r.width; H = r.height; dpr = d
    canvas.width = Math.round(W * dpr)
    canvas.height = Math.round(H * dpr)
    const t = tl()
    if (t) {
      t.$do('onResizeFrameWidth', W - PAD - S)
      t.$do('onResizeFrameHeight', H - RULER)
      if (!known) adopt(true)
    }
    stale = true
    if (simple && fitted) fit(0)
    cancelAnimationFrame(frame)
    paint(performance.now())
  }
  const watch = new ResizeObserver(() => size(false))
  watch.observe(area)
  onCleanup(() => { watch.disconnect(); cancelAnimationFrame(frame); frame = -1; quiet(); live.runs = false; for (const [id, height] of kept) { const v = engine('track:' + id)?.view; v?.$do('changeTrackHeight', height - v.$p.trackHeight) } })

  // what the starts may touch
  const hooks = {
    playhead, zero: PAD, at: () => X(pos.shown), needle: () => pos.x, middle, comes, sprout, opening,
    wet(v) { wet = v && { ...wet, ...v }; head(); request() },
    freeze(on) { frozen = on; if (!on) { stale = true; request() } },
    squeeze(v) { canvas.style.transform = v < 1 ? `scaleY(${v.toFixed(4)})` : '' }
  }

  return { area, fit, shape, hooks, end: () => X(engine('api')?.$p.totalTime ?? 0) <= W + 1, head: headPanel({ simple, onmenu, heads, headList, tracks, resize: id => { resizing = id; request() }, request, sceneOf: () => scene, viewY: () => view.y }), rename, focus: () => canvas.focus({ preventScroll: true }) }
}

// ---- nothing recorded yet
function empty() {
  const box = h('div.empty', { style: 'display:none' }, h('h2', 'Drop in audio,', h('br'), 'or press R.'), h('div',
    h('button.btn.solid', { onclick: () => dispatch('project-import') }, 'Import audio'),
    h('button.btn.line', { onclick: () => dispatch('new-mono-track') }, 'Mono track'),
    h('button.btn.line', { onclick: () => dispatch('new-stereo-track') }, 'Stereo track'),
    h('button.btn.line', { onclick: () => dispatch('new-label-track') }, 'Label track')))
  let shown = false
  effect(() => {
    const t = engine('tracks')
    const want = !!t && t.$rows.length === 0
    if (want === shown) return
    shown = want
    if (want) {
      box.style.display = ''
      animate(box.firstChild, [{ opacity: 0, transform: 'translateY(34px)' }, { opacity: 1, transform: 'none' }], motion.slow * 1.4)
      ;[...box.lastChild.children].forEach((b, i) => animate(b, [{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], motion.slow, { delay: 90 + i * 45, fill: 'backwards' }))
    } else animate(box, [{ opacity: 1 }, { opacity: 0, transform: 'translateY(-10px)' }], motion.base).finished.then(() => { if (!shown) box.style.display = 'none' })
  })
  return box
}

// ---- track names, volume, pan, mute, solo
const dbText = v => v <= -60 ? '−∞' : (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(1) + ' dB'
const panText = v => v === 0 ? 'Centre' : Math.abs(v) + (v < 0 ? ' left' : ' right')

export function levelBar(value, hot) {
  return follow(h('i', { class: () => hot?.() ? 'hot' : '' }), () => clamp((value() + 60) / 60, 0, 1))
}

// a round button that swaps its picture w/ a small turn
function quick(name, off, on, get, set, other = name, when = () => true) {
  const b = h('button.btn.icon-only.quiet', { 'data-tip': () => get() ? on : off, 'aria-label': off, 'aria-pressed': () => String(!!get()), class: () => get() ? 'on' : '', style: () => ({ display: when() ? '' : 'none' }), onclick: () => set(!untracked(get)) })
  let had = null
  effect(() => {
    const is = !!get()
    if (is === had) return
    b.replaceChildren(icon(is ? other : name, 20))
    if (had !== null) animate(b.firstChild, [{ transform: 'scale(.5) rotate(-24deg)', opacity: 0 }, { transform: 'none', opacity: 1 }], motion.slow)
    had = is
  })
  return b
}

function headPanel({ simple, onmenu, heads, headList, tracks, resize, request, sceneOf, viewY }) {
  const model = () => engine('trackHeaders')
  const add = button('plus', 'Add track', e => menu([
    { title: 'Mono track', enabled: true, run: () => model().$do('addTrack', TYPE.mono) },
    { title: 'Stereo track', enabled: true, run: () => model().$do('addTrack', TYPE.stereo) },
    { title: 'Label track', enabled: true, run: () => model().$do('addTrack', TYPE.label) }
  ], add, { side: 'end' }), { enabled: () => model()?.isAddingAvailable !== false })
  const line = h('div.drop-line', { style: 'opacity:0' })
  headList.append(line)

  const list = h('div')
  headList.prepend(list)
  each(list, () => model()?.$rows.map(r => r.itemData).filter(Boolean), t => t.trackId, (t, index) => row(t, index), { x: -16, y: 0, shut })

  function row(t, index) {
    const id = untracked(() => t.trackId)
    const wave = untracked(() => t.trackType) !== TYPE.label
    const host = () => engine('track:' + id)
    const editing = signal(false)
    const name = h('div.name')
    effect(() => {
      const on = editing()
      name.firstChild?.remove()
      name.prepend(on
        ? textField(untracked(() => t.title), { label: 'Track name', onset(v) { if (v.trim()) t.$put('title', v.trim()); editing(false) }, oncancel: () => editing(false) })
        : h('span', { ondblclick: e => { e.stopPropagation(); editing(true) } }, () => t.title))
    })
    const more = button('more', 'Track options', () => options(more), { cls: '.small.more' })
    name.append(more)
    const options = at => engineMenu('trackMenu', at, m => m.$put('trackId', id), { side: 'end' })

    const el = h('div.head', {
      role: 'group', 'aria-label': () => simple ? 'Track ' + (index() + 1) : t.title, class: () => t.isSelected ? 'chosen' : '',
      onpointerdown(e) { if (e.button === 0 && !e.target.closest('button,input,.slider,.grip')) grab(e) },
      oncontextmenu(e) { e.preventDefault(); if (!untracked(() => t.isSelected)) model().$do('selectRow', index.peek(), true); const at = { x: e.clientX, y: e.clientY, of: el }; if (onmenu) return onmenu({ track: id }, at); options(at) },
      ondblclick(e) { if (!e.target.closest('button,input,.slider')) model().$do('selectAudioData', index.peek()) }
    },
    simple ? wave && h('div.flags',
      quick('sound', 'Mute', 'Sound on', () => t.muted, v => t.$put('muted', v), 'muted'),
      quick('ears', 'Hear only this', 'Hear everything', () => t.solo, v => t.$put('solo', v), 'ears', () => (tracks()?.$rows.length ?? 0) > 1 || t.solo)) : [
    h('div.index.num', () => String(index() + 1).padStart(2, '0')),
    name,
    wave ? [
      h('div.mix',
        h('div', { 'data-tip': 'Volume' }, slider({ label: 'Volume', min: -60, max: 12, zero: -60, reset: 0, step: 1, curve: 1.6, show: dbText, get: () => t.volumeLevel ?? 0, set: v => t.$do('setVolumeLevel', v, false), done: v => t.$do('setVolumeLevel', v, true) })),
        h('div', { 'data-tip': 'Pan' }, slider({ label: 'Pan', min: -100, max: 100, zero: 0, reset: 0, step: 5, show: panText, get: () => t.pan ?? 0, set: v => t.$do('setPan', Math.round(v), false), done: v => t.$do('setPan', Math.round(v), true) }))),
      h('div.flags',
        button('effects', 'Effects', () => { model().$do('selectRow', index.peek(), true); openEffects() }, { cls: '.small.quiet', size: 16 }),
        h('button.flag', { 'data-tip': 'Mute', 'aria-pressed': () => String(!!t.muted), class: () => t.muted ? 'on' : '', onclick: () => t.$put('muted', !untracked(() => t.muted)) }, 'M'),
        h('button.flag', { 'data-tip': 'Solo', 'aria-pressed': () => String(!!t.solo), class: () => t.solo ? 'on' : '', onclick: () => t.$put('solo', !untracked(() => t.solo)) }, 'S')),
      h('div.level', { 'aria-hidden': 'true' },
        levelBar(() => t.leftChannelPressure ?? -60, () => t.leftChannelPressure >= -.1),
        follow(h('i', { style: () => ({ display: t.trackType === TYPE.stereo ? '' : 'none' }), class: () => t.rightChannelPressure >= -.1 ? 'hot' : '' }), () => clamp(((t.rightChannelPressure ?? -60) + 60) / 60, 0, 1)))
    ] : h('div.flags', h('button.flag', { onclick: () => model().$do('addLabelToSelection') }, 'Add label')),
    h('div.grip', {
      onpointerdown(e) { e.stopPropagation(); e.target.setPointerCapture(e.pointerId); e.target.$y = e.clientY; resize(id) },
      onpointermove(e) { if (e.target.$y === undefined) return; const d = Math.round(e.clientY - e.target.$y); if (d) { e.target.$y += d; host()?.view.$do('changeTrackHeight', d) } },
      onpointerup(e) { e.target.$y = undefined; resize(null) }, onpointercancel(e) { e.target.$y = undefined; resize(null) }
    })])
    heads.set(id, el)
    onCleanup(() => { if (heads.get(id) === el) heads.delete(id) })
    request()

    // click selects, dragging puts the track somewhere else
    function grab(e) {
      const y0 = e.clientY
      let lifted = false, to = index.peek()
      const top = headList.getBoundingClientRect().top
      model().$do('focusTrack', index.peek())
      el.setPointerCapture(e.pointerId)
      const move = m => {
        const d = m.clientY - y0
        if (!lifted && Math.abs(d) < 6) return
        if (!lifted) { lifted = true; el.classList.add('lifted') }
        el.style.transform = `translateY(${d}px)`
        const y = m.clientY - top
        const lanes = sceneOf()
        to = lanes.findIndex(l => y < l.y + l.h / 2)
        if (to < 0) to = lanes.length
        line.style.opacity = 1
        line.style.transform = `translateY(${(lanes[to]?.y ?? lanes.at(-1).y + lanes.at(-1).h) - 1}px)`
      }
      const up = () => {
        el.removeEventListener('pointermove', move)
        el.removeEventListener('pointerup', up)
        el.removeEventListener('pointercancel', up)
        line.style.opacity = 0
        if (!lifted) return model()?.$do('selectRow', index.peek(), !e.ctrlKey && !e.shiftKey)
        el.classList.remove('lifted')
        const from = el.style.transform
        el.style.transform = ''
        const i = index.peek()
        if (to !== i && to !== i + 1) model().$do('requestTracksMove', [i], to)
        else animate(el, [{ transform: from }, { transform: 'none' }])
      }
      el.addEventListener('pointermove', move)
      el.addEventListener('pointerup', up)
      el.addEventListener('pointercancel', up)
    }
    return el
  }

  return h('div.heads', {
    onwheel(e) { e.preventDefault(); this.nextElementSibling?.dispatchEvent(new WheelEvent('wheel', e)) },
    onpointerdown(e) { if (e.target === this) model()?.$do('clearSelection') }
  }, simple ? null : h('div.top', h('span.num', () => { const n = tracks()?.$rows.length ?? 0; return n === 1 ? '1 track' : n + ' tracks' }), add), headList)
}

export function openEffects() {
  const s = engine('effectsSection')
  if (s && !s.$p.showEffectsSection) s.$put('showEffectsSection', true)
}
