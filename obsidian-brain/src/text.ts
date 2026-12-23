// Typed text on a handwritten page. Lines are broken here, so that the screen and the exported PDF look the same.
import { W } from './strokes'
import type { Text } from './strokes'

/** Line height, and where the letters stand in a line, both as parts of the size. */
export const LINE = 1.25
export const BASE = 0.97
export const FONT = 'Helvetica, Arial, sans-serif'
let ruler: CanvasRenderingContext2D | null = null
const font = (t: Text) => `${t.b ? 'bold ' : ''}${t.z}px ${FONT}`

export function linesOf(t: Text): string[] {
  const g = (ruler ??= document.createElement('canvas').getContext('2d')!)
  g.font = font(t)
  const wide = (s: string) => g.measureText(s.trimEnd()).width > t.w + 0.5
  const out: string[] = []
  for (const row of t.t.split('\n')) {
    let line = ''
    for (let word of row.match(/\S+\s*|\s+/g) ?? []) {
      if (line && wide(line + word)) { out.push(line.trimEnd()); line = '' }
      while (wide(word)) {
        const all = [...word]
        let n = all.length - 1
        while (n > 1 && wide(all.slice(0, n).join(''))) n--
        out.push(all.slice(0, n).join(''))
        word = all.slice(n).join('')
        if (all.length < 2) break
      }
      line += word
    }
    out.push(line.trimEnd())
  }
  return out
}
export const heightOf = (t: Text) => linesOf(t).length * t.z * LINE

export function drawTexts(g: CanvasRenderingContext2D, list: Text[] | undefined, color: (c: string) => string) {
  for (const t of list ?? []) {
    g.fillStyle = color(t.c)
    g.font = font(t)
    g.textAlign = 'left'
    g.textBaseline = 'alphabetic'
    linesOf(t).forEach((l, i) => g.fillText(l, t.x, t.y + (i * LINE + BASE) * t.z))
  }
}
/** Where a new text starts when the page is tapped at x and y. */
export const placed = (x: number, y: number, z: number, h: number) => {
  const w = Math.min(460, W - 40), left = Math.max(20, Math.min(W - 180, x))
  return { x: Math.round(left), y: Math.round(Math.max(0, Math.min(h - z * LINE, y - (z * LINE) / 2))), w: Math.round(Math.min(w, W - 20 - left)) }
}
