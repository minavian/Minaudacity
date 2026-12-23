// key presses written the way the engine writes its shortcuts
const NAMES = {
  ' ': 'Space', ArrowLeft: 'Left', ArrowRight: 'Right', ArrowUp: 'Up', ArrowDown: 'Down', Delete: 'Del', Escape: 'Esc', Insert: 'Ins',
  PageUp: 'PgUp', PageDown: 'PgDown', Enter: 'Return'
}
const CODES = { Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backquote: '`', Comma: ',', Period: '.', Slash: '/', Semicolon: ';', Quote: "'", Backslash: '\\' }

export function sequences(e) {
  const mods = (e.ctrlKey ? 'Ctrl+' : '') + (e.altKey ? 'Alt+' : ''), shift = e.shiftKey ? 'Shift+' : ''
  const keys = []
  if (e.code === 'NumpadEnter') keys.push('Enter')
  if (NAMES[e.key]) keys.push(NAMES[e.key])
  else if (e.key.length === 1) {
    if (/^Key[A-Z]$/.test(e.code) && e.key.toUpperCase() === e.key.toLowerCase()) keys.push(e.code[3])
    keys.push(e.key.toUpperCase())
    if (/^Digit/.test(e.code)) keys.push(e.code[5])
    if (CODES[e.code]) keys.push(CODES[e.code])
  } else keys.push(e.key)
  const out = []
  for (const k of keys) out.push(mods + shift + k, (e.ctrlKey ? 'Ctrl+' : '') + shift + (e.altKey ? 'Alt+' : '') + k, (e.altKey ? 'Alt+' : '') + (e.ctrlKey ? 'Ctrl+' : '') + shift + k)
  // shifted signs, Ctrl++ and the like
  if (shift && e.key.length === 1 && !/[a-z0-9 ]/i.test(e.key)) out.push(mods + e.key)
  return out
}

// the one to save when someone sets a new shortcut, null for a modifier on its own
export function written(e) {
  if (['Control', 'Shift', 'Alt', 'Meta', 'AltGraph', 'Dead', 'Process', 'Unidentified'].includes(e.key)) return null
  const all = sequences(e)
  return e.shiftKey && e.key.length === 1 && !/[a-z0-9 ]/i.test(e.key) ? all.at(-1) : all[0]
}
