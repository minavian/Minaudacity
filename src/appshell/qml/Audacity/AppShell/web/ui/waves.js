import { engine, still } from './core.js'

// waveform peaks, in tiles of 256 columns, each column is 2^level samples
const COLS = 256
const SCALE = 2 / 32767
const tiles = new Map()
const clips = new Map()
let loading = 0
let repaint = () => {}
// the old view closes after the new one is there, it only takes its own back
export const onTile = fn => { repaint = fn; return () => { if (repaint === fn) repaint = () => {} } }

// sound that changed runs over from the old shape to the new one, a little later further right
const MORPH = 340, SWEEP = 170
let movesTill = 0
export const moves = now => now < movesTill
// columns that still show an older state, counted while drawing
let old = 0
export const outdated = () => { const n = old; old = 0; return n }
const same = (a, b) => { if (a.length !== b.length) return false; for (let i = 0; i < a.length; ++i) if (a[i] !== b[i]) return false; return true }

async function load(entry, url, rec, version, upTo, full) {
  const { samples, grows } = rec
  entry.loading = version
  ++loading
  try {
    const data = new Int16Array(await (await fetch(url)).arrayBuffer()), now = performance.now()
    if (entry.solid && !grows && entry.samples === samples && !still.peek() && !same(entry.data, data)) {
      if (rec.bornFor !== version) { rec.bornFor = version; rec.born = now }
      // one that comes in later, from scrolling, is just there
      if (now - rec.born < 260) Object.assign(entry, { was: entry.data, wasVersion: entry.version, born: rec.born })
      movesTill = Math.max(movesTill, rec.born + MORPH + SWEEP + 40)
    }
    Object.assign(entry, { data, version, upTo, full, samples, solid: !grows })
  } catch { entry.data ??= new Int16Array(0) }
  entry.loading = null
  --loading
  repaint()
}

function tile(rec, ch, level, index, want) {
  const key = rec.path + ch + '/' + level + '/' + index
  let e = tiles.get(key)
  // an effect can hand back a new clip for the same sound, what was drawn goes on from there
  if (!e?.data && rec.before) { const o = tiles.get(rec.before + ch + '/' + level + '/' + index); if (o?.data) tiles.set(key, e = Object.assign(e ?? { loading: null }, { data: o.data, version: o.version, samples: o.samples, solid: o.solid })) }
  if (e) { tiles.delete(key); tiles.set(key, e) } // newest last
  // a recording only grows at its end, full tiles stay as they are
  if (rec.grows && e?.full) e.version = rec.version
  if (want && (!e || e.version !== rec.version) && !e?.loading && loading < 32) {
    if (!e) {
      tiles.set(key, e = { data: null, version: null, loading: null })
      if (tiles.size > 6000) tiles.delete(tiles.keys().next().value)
    }
    const end = (index + 1) * COLS * 2 ** level
    load(e, '/wave/' + key, rec, rec.version, Math.min(rec.samples, end), rec.samples >= end)
  }
  return e?.data ? e : null
}

// ---- the newest seconds of a recording, asked for on every frame, a column is 16 samples
export const FINE = 4
const CELL = 2 ** FINE, KEEP = 1 << 17
export function listen(rec, trackId, clipId) {
  if (!rec.ready) return
  const t = rec.tail ??= { first: null, to: 0, busy: false, cols: [], dies: 0 }
  if (t.busy) return
  t.busy = true
  engine('waves').$call('fresh', trackId, clipId, Math.floor(t.to / CELL) * CELL, FINE).then(r => {
    t.busy = false
    if (!r?.peaks?.length || r.samples <= t.to) return
    const at = r.from / CELL
    if (t.first === null || r.from > t.to) t.first = at
    for (const [ch, values] of r.peaks.entries()) {
      const out = t.cols[ch] ??= new Int16Array(KEEP * 3)
      for (let i = 0; i < values.length; ++i) out[(at % KEEP * 3 + i) % (KEEP * 3)] = values[i]
    }
    t.to = r.samples
    t.first = Math.max(t.first, Math.ceil(t.to / CELL) - KEEP + 64)
    repaint()
  })
}
// how far it is known, in project time
export const heard = rec => rec.tail?.to ? rec.origin + rec.tail.to / rec.perSec : null

// new clip, same sound
export function inherit(from, to) {
  let rec = clips.get(to)
  if (!rec) clips.set(to, rec = { path: to + '/', sig: '', busy: false, ready: false })
  const last = clips.get(from)
  rec.before = from + '/'
  if (last?.ready && !rec.ready) Object.assign(rec, last, { path: to + '/', before: from + '/', sig: '', busy: false })
}

// what the drawing needs to know about a clip, asked again when the clip has changed
export function clipInfo(trackId, clip, audioVersion) {
  const id = trackId + '/' + clip.id
  let rec = clips.get(id)
  if (!rec) clips.set(id, rec = { path: id + '/', sig: '', busy: false, ready: false })
  rec.grows = !!clip.grows
  if (rec.tail && !rec.grows) { rec.tail.dies ||= performance.now() + 1500; if (performance.now() > rec.tail.dies) rec.tail = null }
  const sig = `${audioVersion}|${clip.start}|${clip.end}|${clip.changes}`
  if (rec.sig !== sig && !rec.busy && engine('waves') && !(rec.grows && performance.now() - rec.asked < 30)) {
    rec.busy = true
    rec.asked = performance.now()
    engine('waves').$call('info', trackId, clip.id).then(info => {
      rec.busy = false
      rec.sig = sig
      if (!info || !info.rate) return
      Object.assign(rec, info, { ready: true, at: clip.start, to: clip.end, perSec: info.rate / info.stretch, version: audioVersion + '.' + info.version, origin: clip.start - info.trim })
      repaint()
    })
  }
  rec.current = rec.sig === sig && !rec.busy
  if (!rec.ready) return rec
  // answer is a moment behind the drag: whole clip moved or only an edge
  const ds = clip.start - rec.at, de = clip.end - rec.to
  rec.shift = Math.abs(ds - de) < 1e-7 ? ds : 0
  return rec
}

// how far into the clip its peaks are here already, in project time
export function reach(rec, channels, view, dpr, t) {
  const level = Math.max(0, Math.floor(Math.log2(rec.perSec / view.zoom / dpr))), size = COLS * 2 ** level
  let end = Infinity
  for (let ch = 0; ch < channels; ++ch) {
    let i = Math.max(0, Math.floor((t - rec.origin) * rec.perSec / size)), to = 0
    for (let e; (e = tiles.get(`${rec.path}${ch}/${level}/${i}`))?.upTo; ++i) { to = e.upTo; if (!e.full) break }
    end = Math.min(end, to)
  }
  return rec.origin + end / rec.perSec
}

function gain(env, t) {
  if (!env.length) return 1
  if (t <= env[0][0]) return env[0][1]
  for (let i = 1; i < env.length; ++i) {
    const [t1, v1] = env[i]
    if (t < t1) {
      const [t0, v0] = env[i - 1]
      return v0 * Math.pow(v1 / v0, (t - t0) / (t1 - t0 || 1))
    }
  }
  return env.at(-1)[1]
}

const tops = new Float32Array(16384), lows = new Float32Array(16384), rmss = new Float32Array(16384), gains = new Float32Array(16384)
const soft = v => v <= 0 ? 0 : v >= 1 ? 1 : v * v * (3 - 2 * v)

// highest, lowest and mean values of n columns, each `per` samples wide, -> how many had data
function measure(rec, ch, from, per, n) {
  const level = Math.max(0, Math.floor(Math.log2(per)))
  const levels = [level, level + 1, level + 2, level + 3, level + 5, level + 7, level - 1, level - 2].filter(l => l >= 0)
  const last = levels.map(() => ({ index: -1, e: null }))
  const env = rec.envelope ?? [], lift = rec.lift, now = performance.now()
  const tail = level >= FINE && rec.tail?.cols[ch] ? rec.tail : null, cells = tail?.cols[ch], size0 = 2 ** level
  let known = 0
  if (!rec.ready) ++old
  for (let i = 0; i < n; ++i) {
    const s0 = from + i * per
    const s1 = s0 + per
    let lo = Infinity, hi = -Infinity, rms = 0, count = 0
    // amplify is open, this is how much louder it would get
    const g = gains[i] = lift && s0 >= lift.a && s0 < lift.b ? lift.gain : 1
    if (tail) {
      const c0 = Math.max(0, Math.floor(s0 / size0 + 1e-6)), a = c0 * size0 / CELL, b = Math.min(Math.max(c0 + 1, Math.floor(s1 / size0 + 1e-6)) * size0, tail.to) / CELL
      if (a >= tail.first && a < b && s1 > 0) {
        // the stored ones are fetched before they are needed
        const e = !rec.grows || tail.first > 0 && a < tail.first + 6000 ? tile(rec, ch, level, Math.floor(c0 / COLS), true) : null
        if (rec.grows || e?.version !== rec.version) for (let c = a; c < b; ++c) {
          const at = c % KEEP * 3, x = cells[at], y = cells[at + 1]
          if (x < lo) lo = x
          if (y > hi) hi = y
          rms += cells[at + 2]
          ++count
        }
      }
    }
    for (let k = 0; k < levels.length && !count; ++k) {
      const size = 2 ** levels[k]
      const c0 = Math.max(0, Math.floor(s0 / size + 1e-6)), c1 = Math.max(c0 + 1, Math.floor(s1 / size + 1e-6))
      for (let c = c0; c < c1; ++c) {
        const index = Math.floor(c / COLS)
        const slot = last[k]
        if (slot.index !== index) { slot.index = index; slot.e = tile(rec, ch, levels[k], index, k === 0) }
        const at = (c - index * COLS) * 3, e = slot.e
        if (k === 0 && e?.version !== rec.version && !rec.grows) ++old
        if (!e || at + 2 >= e.data.length) continue
        const f = g !== 1 && e.version === lift.version ? g : 1
        let a = e.data[at] * f, b = e.data[at + 1] * f, r = e.data[at + 2] * f
        if (e.was) {
          const t = (now - e.born - i / n * SWEEP) / MORPH
          if (t < 1) {
            const p = soft(t), w = g !== 1 && e.wasVersion === lift.version ? g : 1
            a = (e.was[at] ?? 0) * w * (1 - p) + a * p
            b = (e.was[at + 1] ?? 0) * w * (1 - p) + b * p
            r = (e.was[at + 2] ?? 0) * w * (1 - p) + r * p
          } else if (now - e.born > MORPH + SWEEP) e.was = null
        }
        if (a < lo) lo = a
        if (b > hi) hi = b
        rms += r
        ++count
      }
    }
    if (!count || s1 <= 0) { tops[i] = lows[i] = rmss[i] = 0; gains[i] = 1; continue }
    ++known
    const v = env.length ? gain(env, s0 / rec.perSec) : 1
    tops[i] = hi * SCALE * v
    lows[i] = lo * SCALE * v
    rmss[i] = rms / count * SCALE * v
  }
  return known
}

// the wave as a few bars, for the drop animation
export function outline(rec, ch, x0, pitch, n, view, pad) {
  const at = x => ((x - pad) / view.zoom + view.start - rec.origin - rec.shift) * rec.perSec
  const known = measure(rec, ch, at(x0), rec.perSec / view.zoom * pitch, n)
  return { known, values: Array.from({ length: n }, (_, i) => Math.max(tops[i], -lows[i])) }
}

// y(value) places a sample value
export function drawWave(g, rec, ch, x0, x1, view, pad, y, style, dpr) {
  const origin = rec.origin + rec.shift
  const samplesPerPx = rec.perSec / view.zoom
  const step = (x1 - x0) * dpr < 5000 ? 1 / dpr : 1
  const sampleAt = x => ((x - pad) / view.zoom + view.start - origin) * rec.perSec
  const per = samplesPerPx * step
  const env = rec.envelope ?? []

  if (samplesPerPx < .4) return drawSamples(g, rec, ch, x0, x1, sampleAt, samplesPerPx, y, style, env)

  // columns sit on the audio, not on the screen, so a wave that glides keeps its shape
  const first = Math.floor(sampleAt(x0) / per)
  x0 += (first * per - sampleAt(x0)) / samplesPerPx
  const level = Math.max(0, Math.floor(Math.log2(per)))
  const n = Math.min(tops.length, Math.ceil((x1 - x0) / step) + 1)
  let clippedPath = null
  measure(rec, ch, first * per, per, n)
  for (let i = 0; i < n; ++i) {
    // the newest bit of a recording rises out of the line
    const up = style.rise ? soft((style.rise.x - x0 - i * step) / style.rise.w) : 1
    if (up < 1) { tops[i] *= up; lows[i] *= up; rmss[i] *= up }
    if (style.clipping && (tops[i] >= style.clipping || lows[i] <= -style.clipping)) (clippedPath ??= new Path2D()).rect(x0 + i * step, y(1), Math.max(step, 1), y(-1) - y(1))
  }

  const shape = (top, low) => {
    g.beginPath()
    for (let i = 0; i < n; ++i) g.lineTo(x0 + i * step, y(top(i)) - .4)
    for (let i = n - 1; i >= 0; --i) g.lineTo(x0 + i * step, y(low(i)) + .4)
    g.closePath()
    g.fill()
  }
  if (style.lift && !style.rms) {
    // what gets louder shows in colour around the sound as it is, what gets quieter leaves its old outline
    const up = rec.lift.gain >= 1, out = up ? i => 1 : i => 1 / gains[i], inn = up ? i => 1 / gains[i] : i => 1
    g.fillStyle = up ? style.more : style.less
    shape(i => tops[i] * out(i), i => lows[i] * out(i))
    g.fillStyle = style.wave
    shape(i => tops[i] * inn(i), i => lows[i] * inn(i))
  } else {
    g.fillStyle = style.rms ? style.peak : style.wave
    shape(i => tops[i], i => lows[i])
  }
  if (style.rms) {
    g.fillStyle = style.wave
    shape(i => Math.min(rmss[i], tops[i]), i => Math.max(-rmss[i], lows[i]))
  }
  if (clippedPath) { g.fillStyle = style.signal; g.globalAlpha *= .5; g.fill(clippedPath); g.globalAlpha /= .5 }

  // neighbours, so scrolling finds them ready
  const size = 2 ** level * COLS
  const a = Math.floor(Math.max(0, sampleAt(x0)) / size) - 1, b = Math.floor(sampleAt(x1) / size) + 1
  if (a >= 0) tile(rec, ch, level, a, true)
  if (b * size < rec.samples) tile(rec, ch, level, b, true)
}

// zoomed in all the way, single samples
function drawSamples(g, rec, ch, x0, x1, sampleAt, samplesPerPx, y, style, env) {
  const from = Math.max(0, Math.floor(sampleAt(x0)) - 1), to = Math.min(rec.samples, Math.ceil(sampleAt(x1)) + 2)
  const px = 1 / samplesPerPx
  const start = x0 - (sampleAt(x0) - from) * px
  const points = []
  for (let s = from; s < to; ++s) {
    const index = Math.floor(s / COLS)
    const e = tile(rec, ch, 0, index, true)
    let v = e?.data[(s - index * COLS) * 3 + 1]
    if (v === undefined) continue
    if (rec.lift && e.version === rec.lift.version && s >= rec.lift.a && s < rec.lift.b) v *= rec.lift.gain
    points.push([start + (s - from) * px, y(v * SCALE * (env.length ? gain(env, s / rec.perSec) : 1))])
  }
  g.strokeStyle = g.fillStyle = style.wave
  g.lineWidth = 1.4
  g.lineJoin = 'round'
  g.beginPath()
  for (const [x, v] of points) g.lineTo(x, v)
  g.stroke()
  if (px > 7) {
    g.beginPath()
    const r = Math.min(3, px / 5)
    for (const [x, v] of points) { g.moveTo(x + r, v); g.arc(x, v, r, 0, 7) }
    g.fill()
  }
}

// ---- spectrogram, 512 px tiles at the nearest power of two zoom, stretched in between
const pictures = new Map()
const WIDTH = 512

export function drawSpectrogram(g, rec, ch, x0, x1, view, pad, top, height, dpr) {
  const level = Math.ceil(Math.log2(view.zoom * dpr) - .25)
  const zoom = 2 ** level
  const origin = rec.origin + rec.shift
  const h = Math.max(8, Math.round(height * dpr))
  const span = WIDTH / zoom
  const at = x => ((x - pad) / view.zoom + view.start - origin) / span
  for (let i = Math.max(0, Math.floor(at(x0))); i <= Math.floor(at(x1)); ++i) {
    const key = `${rec.path}${ch}/${level}/${i}`
    let e = pictures.get(key)
    if (!e) {
      pictures.set(key, e = { image: null, sig: null, loading: false })
      if (pictures.size > 400) { const old = pictures.keys().next().value; pictures.get(old).image?.close(); pictures.delete(old) }
    }
    const sig = rec.version + '|' + rec.look + '|' + h
    if (e.sig !== sig && !e.loading && loading < 6) {
      e.loading = true
      ++loading
      fetch(`/spectro/${key}/${h}`).then(r => r.blob()).then(createImageBitmap).then(b => { e.image?.close(); e.image = b }, () => {}).finally(() => { e.sig = sig; e.loading = false; --loading; repaint() })
    }
    if (!e.image) continue
    const left = pad + (origin + i * span - view.start) * view.zoom
    g.drawImage(e.image, left, top, span * view.zoom + .5, height)
  }
}

export { gain as gainAt }
