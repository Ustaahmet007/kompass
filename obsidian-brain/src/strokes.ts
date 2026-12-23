// The file format of handwritten notes (.mitschrift). JSON, with the points of each stroke packed into a short text.

/** Pages are 1000 units wide. */
export const W = 1000
export type Paper = 'liniert' | 'kariert' | 'punkte' | 'leer'
export interface Stroke {
  t: 'pen' | 'marker'
  c: string
  w: number
  /** x, y, pressure, x, y, pressure … on a page that is 1000 units wide. */
  p: number[]
  /** The packed points, once known. Finished strokes never change, so each is packed only once. */
  packed?: string
}
/** The width follows the pressure, in steps that let neighbours share a path. */
export const penWidth = (s: Stroke, pressure: number) => Math.max(0.5, Math.round(s.w * (0.4 + pressure) * 4) / 4)
/** Typed text: where it starts, how wide it may get, colour, size, bold. Never changed, only replaced. */
export interface Text { x: number; y: number; w: number; c: string; z: number; b?: boolean; t: string }
export interface Page { h: number; bg?: { file: string; page?: number }; s: Stroke[]; x?: Text[] }
export const used = (p: Page) => !!(p.s.length || p.x?.length)
export interface Doc { v: 1; paper: Paper; dark: boolean; pages: Page[]; text?: string }

const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
const CODE = new Map([...ABC].map((c, i) => [c.charCodeAt(0), i]))

/** Stores only the change from point to point, five bits per letter: about a fifth the size of plain numbers. */
export function pack(p: number[]) {
  let out = ''
  const put = (n: number) => {
    let z = n < 0 ? -2 * n - 1 : 2 * n
    for (; z > 31; z = Math.floor(z / 32)) out += ABC[32 + (z % 32)]
    out += ABC[z]
  }
  let x = 0, y = 0, f = 0
  for (let i = 0; i < p.length; i += 3) {
    const a = Math.round(p[i] * 10), b = Math.round(p[i + 1] * 10), c = Math.round(p[i + 2] * 31)
    put(a - x)
    put(b - y)
    put(c - f)
    ;[x, y, f] = [a, b, c]
  }
  return out
}
export function unpack(s: string) {
  const p: number[] = []
  let at = 0
  const get = () => {
    for (let z = 0, k = 1; ; k *= 32) {
      const c = CODE.get(s.charCodeAt(at++))
      if (c == null) throw new Error('Format')
      z += (c % 32) * k
      if (c < 32) return z % 2 ? -(z + 1) / 2 : z / 2
    }
  }
  for (let x = 0, y = 0, f = 0; at < s.length; ) p.push((x += get()) / 10, (y += get()) / 10, (f += get()) / 31)
  return p
}

export function write(d: Doc) {
  return JSON.stringify({
    ...d,
    pages: d.pages.map((page) => ({ ...page, x: page.x?.some((t) => t.t.trim()) ? page.x.filter((t) => t.t.trim()) : undefined, s: page.s.map((s) => ({ t: s.t, c: s.c, w: s.w, p: (s.packed ??= pack(s.p)) })) })),
  })
}
/** Throws when the file is damaged or was written by a newer version. */
export function read(data: string): Doc {
  const d = JSON.parse(data)
  if (d.v !== 1 || !Array.isArray(d.pages)) throw new Error('Format')
  for (const page of d.pages) {
    if (!(page.h > 0) || !Array.isArray(page.s)) throw new Error('Format')
    page.s = page.s.map((s: { t: Stroke['t']; c: string; w: number; p: string }) => ({ t: s.t, c: s.c, w: s.w, p: unpack(s.p), packed: s.p }))
  }
  return d
}
