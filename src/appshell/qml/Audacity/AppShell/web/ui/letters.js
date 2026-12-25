// every letter on its own, right where it was in the whole word, also where two of them stand closer
export function spell(words) {
  const range = document.createRange(), all = []
  for (const w of words) {
    const text = w.textContent, em = parseFloat(getComputedStyle(w).fontSize), k = w.getBoundingClientRect().width / w.offsetWidth
    // measured on a page that may still be growing in
    const size = em * (Math.abs(k - 1) < .02 ? 1 : k || 1)
    w.replaceChildren(text)
    const at = [...text].map((_, i) => { range.setStart(w.firstChild, i); range.setEnd(w.firstChild, i + 1); return range.getBoundingClientRect().left }), wide = w.getBoundingClientRect().width
    const letters = [...text].map(c => { const l = document.createElement('span'); l.className = 'letter'; l.textContent = c; return l })
    w.replaceChildren(...letters)
    letters.forEach((l, i) => { const d = at[i] - l.getBoundingClientRect().left; if (Math.abs(d) > .01) l.style.marginLeft = (d / size).toFixed(5) + 'em' })
    const more = wide - w.getBoundingClientRect().width
    if (Math.abs(more) > .01) letters.at(-1).style.marginRight = (more / size).toFixed(5) + 'em'
    all.push(...letters)
  }
  return all
}

export const whole = words => { for (const w of words) w.replaceChildren(w.textContent) }
