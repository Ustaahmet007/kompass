import { hash } from './data'

export const SHAPES = {
  universum: ['Universum', 'Die Ordner liegen in vier Spiralarmen.'],
  gehirn: ['Gehirn', 'Jeder Ordner ist eine Hirnregion.'],
  platine: ['Platine', 'Jeder Ordner ist ein Chip, die Notizen sind seine Lötpunkte.'],
  stadt: ['Stadt', 'Jeder Ordner ist ein Viertel. Je mehr Seiten, desto höher der Turm.'],
  baum: ['Baum', 'Jeder Ordner ist ein Ast, der mit jeder Notiz dichter wird.'],
  dna: ['DNA', 'Jede Notiz ist eine Sprosse, alte unten, neue oben.'],
  loch: ['Schwarzes Loch', 'Je neuer eine Notiz ist, desto näher ist sie der Mitte.'],
} as const
export type Shape = keyof typeof SHAPES
/** Yaw and pitch that show a shape best. */
export const FACE: Record<Shape, [number, number]> = { universum: [0.4, 0.85], gehirn: [1.15, 0.2], platine: [0.3, 0.95], stadt: [0.6, 0.5], baum: [0.4, 0.12], dna: [0.5, 0.12], loch: [0.4, 0.4] }

/** Tall and wide shapes are drawn a bit smaller, so that they fit on the screen. */
export const FIT: Record<Shape, number> = { universum: 1, gehirn: 1, platine: 0.86, stadt: 0.88, baum: 0.86, dna: 0.86, loch: 0.95 }

export type V3 = [number, number, number]
type Rand = () => number
export interface Line {
  f: number
  p: V3[]
  /** How bright it is, 0 to 1. */
  a: number
  /** Appears when the growth has come this far. */
  born: number
  /** Lights running along it, in rounds per second. */
  pulse?: number
}
/** The notes of one folder: number of pages, age from 0 (oldest) to 1, and path. */
export interface Group { size: number[]; age: number[]; key: string[] }
export interface Layout {
  dust(f: number, r: Rand): V3
  note(f: number, i: number): V3
  hub(f: number): V3
  lines: Line[]
  /** Radius of the black sphere in the middle. */
  hole?: number
}
/** Colours without a folder. */
export const GOLD_LIGHT = -1, ICE = -2
export const hue = (f: number) => (f === ICE ? 200 : f === GOLD_LIGHT ? 42 : (f * 137.5 + 190) % 360)

const TAU = Math.PI * 2
const GOLD = Math.PI * (3 - Math.sqrt(5))
/** More lines than this don't look better, only slower. */
const MAX_LINES = 1200

/** Small seeded generator so every note keeps its place between visits. */
export function rng(seed: string): Rand {
  let a = parseInt(hash(seed), 36) | 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const spread = (r: Rand, s: number) => (r() + r() + r() - 1.5) * s
const sphereDir = (i: number, n: number): V3 => {
  const y = n < 2 ? 0.4 : 1 - (2 * (i + 0.5)) / n
  const r = Math.sqrt(1 - y * y)
  return [Math.cos(i * GOLD) * r, y, Math.sin(i * GOLD) * r]
}
const lengths = new WeakMap<V3[], number[]>()
/** The point at t (0 to 1) of the way along a line. */
export function along(p: V3[], t: number): V3 {
  let sum = lengths.get(p)
  if (!sum) {
    sum = [0]
    for (let i = 1; i < p.length; i++) sum.push(sum[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1], p[i][2] - p[i - 1][2]))
    lengths.set(p, sum)
  }
  const want = Math.max(0, Math.min(1, t)) * sum[sum.length - 1]
  let i = 1
  while (i < sum.length - 1 && sum[i] < want) i++
  const k = (want - sum[i - 1]) / (sum[i] - sum[i - 1] || 1), a = p[i - 1], b = p[i]
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]
}
const square = (x: number, y: number, z: number, h: number): V3[] => [[x - h, y, z - h], [x + h, y, z - h], [x + h, y, z + h], [x - h, y, z + h], [x - h, y, z - h]]

export function layout(shape: Shape, groups: Group[]): Layout {
  const l = { universum, gehirn, platine, stadt, baum, dna, loch }[shape](groups)
  l.lines.length = Math.min(l.lines.length, MAX_LINES)
  return l
}

/** Four spiral arms; the folders share them, one behind the other. */
function universum(gs: Group[]): Layout {
  const F = gs.length
  const arm = (f: number, u: number) => {
    const n = Math.min(4, F), rows = Math.ceil(F / n)
    const rad = 0.17 + 0.93 * ((Math.floor(f / n) + u) / rows)
    return { rad, a: ((f % n) / n) * TAU + rad * 4.2 }
  }
  const at = (f: number, u: number, r: Rand): V3 => {
    if (r() < 0.1) { const a = r() * TAU, q = r() * r() * 0.24; return [Math.cos(a) * q, spread(r, 0.12), Math.sin(a) * q] } // bright core
    const { rad, a } = arm(f, u)
    return [Math.cos(a) * rad + spread(r, 0.075), spread(r, 0.1 * (1.25 - rad)), Math.sin(a) * rad + spread(r, 0.075)]
  }
  return {
    lines: [],
    dust: (f, r) => at(f, r(), r),
    note: (f, i) => at(f, (i + 0.5) / gs[f].key.length, rng(gs[f].key[i])),
    hub: (f) => { const { rad, a } = arm(f, 0.5); return [Math.cos(a) * rad, 0.09, Math.sin(a) * rad] },
  }
}

const fold = ([x, y, z]: V3) => Math.abs(Math.sin(6 * y + 2.6 * Math.sin(4 * z) + 1.6 * Math.sin(5 * x)))
function gehirn(gs: Group[]): Layout {
  const F = gs.length
  const nearest = (d: V3) => {
    let best = 0, bd = -2
    for (let i = 0; i < F; i++) {
      const h = sphereDir(i, F), dot = d[0] * h[0] + d[1] * h[1] + d[2] * h[2]
      if (dot > bd) { bd = dot; best = i }
    }
    return best
  }
  /** A random direction, in the region of folder f if there is one. */
  const dir = (f: number | null, r: Rand): V3 => {
    for (let k = 0; k < 80; k++) {
      const y = r() * 2 - 1, a = r() * TAU, q = Math.sqrt(1 - y * y), c: V3 = [Math.cos(a) * q, y, Math.sin(a) * q]
      if (f === null || nearest(c) === f) return c
    }
    return sphereDir(f ?? 0, F)
  }
  const brain = (d: V3): V3 => {
    const [x, y, z] = d, r = 0.88 + 0.12 * fold(d)
    return [x * 0.68 * r + (x < 0 ? -0.07 : 0.07), (y < 0 ? y * 0.5 : y * 0.76) * r + 0.1, z * r * 1.02]
  }
  const at = (f: number, r: Rand): V3 => {
    if (r() < 0.09) { const d = dir(null, r); return [d[0] * 0.38, d[1] * 0.2 - 0.42, d[2] * 0.26 - 0.62] } // cerebellum
    let d = dir(f, r)
    for (let k = 0; k < 6 && fold(d) < 0.55; k++) d = dir(f, r) // keep the furrows dark
    return brain(d)
  }
  return {
    lines: [],
    dust: at,
    note: (f, i) => at(f, rng(gs[f].key[i])),
    hub: (f) => brain(sphereDir(f, F)).map((x) => x * 1.14) as V3,
  }
}

/** A circuit board: the processor in the middle, every folder a chip wired to it. */
function platine(gs: Group[]): Layout {
  const F = gs.length
  let cols = 3, rows = 1
  while (cols * rows - 1 < F) { if (cols === rows) cols += 2; else rows += 2 }
  const s = 2.1 / cols, a = 0.24 * s, cpu = 0.3 * s, top = 0.05
  const cells: [number, number][] = []
  for (let z = -(rows - 1) / 2; z <= (rows - 1) / 2; z++) for (let x = -(cols - 1) / 2; x <= (cols - 1) / 2; x++) if (x || z) cells.push([x, z])
  cells.sort((p, q) => Math.hypot(...p) - Math.hypot(...q) || p[1] - q[1] || p[0] - q[0])
  const pos = (f: number): [number, number] => [cells[f][0] * s, cells[f][1] * s]
  const pad = (f: number, i: number): [V3, V3] => {
    const n = gs[f].key.length, u = ((i + 0.5) / n) * 4, side = Math.floor(u), t = (u - side - 0.5) * 1.8 * a
    const out = a + s * (n > 16 && i % 2 ? 0.17 : 0.1), [x, z] = pos(f)
    const turn = (d: number): V3 => side === 0 ? [x + t, 0.02, z - d] : side === 1 ? [x + d, 0.02, z + t] : side === 2 ? [x - t, 0.02, z + d] : [x - d, 0.02, z - t]
    return [turn(a), turn(out)]
  }
  /** Through the lanes between the chips, with the corners cut off as on a real board. */
  const trace = (f: number): V3[] => {
    const [cx, cz] = cells[f], [x, z] = pos(f), lane = ((f % 7) - 3) * 0.012 * (3 / Math.max(3, cols)) * 2
    const dz = cz < 0 ? 1 : cz > 0 ? -1 : f % 2 ? 1 : -1 // towards the middle
    const near = (cz === 0 ? dz : -dz) * (s / 2) + lane, end = Math.sign(near) * cpu
    const pts: [number, number][] = [[x, z + dz * a]]
    if (cx === 0 && Math.abs(cz) <= 1) pts.push([0, end])
    else {
      const first = z + dz * (s / 2) + lane, port = Math.max(-0.8, Math.min(0.8, cx * 0.25 + lane * 4)) * cpu
      pts.push([x, first])
      if (Math.abs(first - near) > 0.05) { const v = (cx < 0 ? -1 : 1) * (s / 2) + lane; pts.push([v, first], [v, near]) }
      pts.push([port, near], [port, end])
    }
    const cut: V3[] = [[pts[0][0], 0.01, pts[0][1]]]
    for (let i = 1; i < pts.length - 1; i++) for (const q of [pts[i - 1], pts[i + 1]]) {
      const dx = q[0] - pts[i][0], dy = q[1] - pts[i][1], len = Math.hypot(dx, dy) || 1, c = Math.min(0.045, len / 2)
      cut.push([pts[i][0] + (dx / len) * c, 0.01, pts[i][1] + (dy / len) * c])
    }
    cut.push([pts[pts.length - 1][0], 0.01, pts[pts.length - 1][1]])
    return cut
  }
  const traces = gs.map((_, f) => trace(f)), w = (cols * s) / 2 + 0.04, d = (rows * s) / 2 + 0.04
  const lines: Line[] = [
    { f: ICE, a: 0.22, born: 0, p: [[-w, 0, -d], [w, 0, -d], [w, 0, d], [-w, 0, d], [-w, 0, -d]] },
    ...[1, 0.62].map((k): Line => ({ f: GOLD_LIGHT, a: 0.8, born: 0, p: square(0, top, 0, cpu * k) })),
  ]
  gs.forEach((g, f) => {
    const born = Math.min(1, ...g.age), [x, z] = pos(f)
    lines.push({ f, a: 0.55, born, p: traces[f], pulse: 0.22 + (f % 5) * 0.03 }, { f, a: 0.8, born, p: square(x, top, z, a) }, { f, a: 0.35, born, p: square(x, 0, z, a) })
  })
  gs.forEach((g, f) => g.key.forEach((_, i) => lines.push({ f, a: 0.6, born: g.age[i], p: pad(f, i) })))
  return {
    lines,
    dust: (f, r) => {
      const k = r()
      if (k < 0.3) { const p = along(traces[f], r()); return [p[0] + spread(r, 0.01), p[1], p[2] + spread(r, 0.01)] }
      const [x, z] = pos(f), snap = (v: number, q: number) => Math.round(v / q) * q
      if (k < 0.72) return [x + snap(r() * 2 - 1, 0.25) * a * 0.86, top, z + snap(r() * 2 - 1, 0.25) * a * 0.86]
      return [snap((r() * 2 - 1) * w, 0.05), 0, snap((r() * 2 - 1) * d, 0.05)] // little holes in the board
    },
    note: (f, i) => pad(f, i)[1],
    hub: (f) => { const [x, z] = pos(f); return [x, top + 0.02, z] },
  }
}

/** A city at night: folders are districts, notes are towers, and the more pages the higher. */
function stadt(gs: Group[]): Layout {
  const F = gs.length, cols = Math.ceil(Math.sqrt(F)), rows = Math.ceil(F / cols), s = 2 / Math.max(cols, rows, 2), y0 = -0.4
  const most = Math.log(1 + Math.max(20, ...gs.flatMap((g) => g.size)))
  const tower = (f: number, i: number) => {
    const g = gs[f], k = Math.ceil(Math.sqrt(g.key.length)), b = (0.8 * s) / k
    const x = ((f % cols) - (cols - 1) / 2) * s + ((i % k) - (k - 1) / 2) * b, z = (Math.floor(f / cols) - (rows - 1) / 2) * s + (Math.floor(i / k) - (Math.ceil(g.key.length / k) - 1) / 2) * b
    return { x, z, w: Math.min(b * 0.34, 0.065), h: 0.07 + 0.68 * (Math.log(1 + g.size[i]) / most) ** 1.4 }
  }
  const lines: Line[] = []
  const X = (cols * s) / 2, Z = (rows * s) / 2
  for (let i = 0; i <= cols; i++) lines.push({ f: GOLD_LIGHT, a: 0.16, born: 0, pulse: (i % 2 ? 1 : -1) * (0.08 + (i % 3) * 0.02), p: [[i * s - X, y0, -Z], [i * s - X, y0, Z]] })
  for (let i = 0; i <= rows; i++) lines.push({ f: GOLD_LIGHT, a: 0.16, born: 0, pulse: (i % 2 ? -1 : 1) * (0.07 + (i % 3) * 0.02), p: [[-X, y0, i * s - Z], [X, y0, i * s - Z]] })
  gs.forEach((g, f) => g.key.forEach((_, i) => {
    const { x, z, w, h } = tower(f, i), born = g.age[i], y = y0 + h
    // One stroke draws the whole tower.
    lines.push({ f, a: 0.5, born, p: [[x - w, y0, z - w], [x - w, y, z - w], [x + w, y, z - w], [x + w, y0, z - w], [x + w, y, z - w], [x + w, y, z + w], [x + w, y0, z + w], [x + w, y, z + w], [x - w, y, z + w], [x - w, y0, z + w], [x - w, y, z + w], [x - w, y, z - w]] })
  }))
  return {
    lines,
    dust: (f, r) => {
      const n = gs[f].key.length
      if (!n || r() < 0.1) return [(r() * 2 - 1) * X, y0, (r() * 2 - 1) * Z]
      let t = tower(f, Math.floor(r() * n))
      for (let k = 0; k < 6 && r() > t.h * 1.6; k++) t = tower(f, Math.floor(r() * n)) // high towers have more windows
      const u = (Math.floor(r() * 3) - 1) * 0.6 * t.w, y = y0 + 0.03 + Math.floor((r() * Math.max(0.01, t.h - 0.04)) / 0.04) * 0.04, side = Math.floor(r() * 4)
      return side < 2 ? [t.x + u, y, t.z + (side ? t.w : -t.w)] : [t.x + (side === 2 ? t.w : -t.w), y, t.z + u]
    },
    note: (f, i) => { const t = tower(f, i); return [t.x, y0 + t.h + 0.02, t.z] },
    hub: (f) => {
      const g = gs[f], high = Math.max(0.1, ...g.key.map((_, i) => tower(f, i).h))
      return [((f % cols) - (cols - 1) / 2) * s, y0 + high + 0.1, (Math.floor(f / cols) - (rows - 1) / 2) * s]
    },
  }
}

/** Every folder is one strand, from its root up the trunk and out into its own branch. */
function baum(gs: Group[]): Layout {
  const F = gs.length
  const parts = gs.map((_, f) => {
    const d = sphereDir(f, F), end: V3 = [d[0] * 0.82, 0.32 + d[1] * 0.5, d[2] * 0.82]
    const split = Math.min(0, end[1] - 0.22), a0 = (f / F) * TAU
    const low: V3[] = [[Math.cos(a0) * 0.34, -0.97, Math.sin(a0) * 0.34], [Math.cos(a0) * 0.14, -0.9, Math.sin(a0) * 0.14]]
    for (let k = 0; k <= 5; k++) { const t = k / 5, a = a0 + t * 1.8; low.push([Math.cos(a) * 0.06, -0.78 + (split + 0.78) * t, Math.sin(a) * 0.06]) }
    const from = low[low.length - 1], mid: V3 = [end[0] * 0.35, split + (end[1] - split) * 0.75, end[2] * 0.35], limb: V3[] = []
    for (let k = 0; k <= 10; k++) { const t = k / 10, q = 1 - t; limb.push([0, 1, 2].map((i) => q * q * from[i] + 2 * q * t * mid[i] + t * t * end[i]) as V3) }
    return { limb, all: [...low, ...limb.slice(1)], end }
  })
  const leaf = (f: number, i: number): [V3, V3] => {
    const g = gs[f], r = rng(g.key[i]), b = along(parts[f].limb, 0.45 + (0.55 * (i + 0.5)) / g.key.length)
    const a = r() * TAU, y = r() * 1.3 - 0.3, q = Math.sqrt(Math.max(0.1, 1 - y * y)), len = 0.1 + r() * 0.12
    return [b, [b[0] + Math.cos(a) * q * len, b[1] + y * len, b[2] + Math.sin(a) * q * len]]
  }
  const lines: Line[] = gs.map((g, f) => ({ f, a: 0.6, born: Math.min(1, ...g.age), p: parts[f].all, pulse: 0.1 + (f % 4) * 0.02 }))
  gs.forEach((g, f) => g.key.forEach((_, i) => lines.push({ f, a: 0.45, born: g.age[i], p: leaf(f, i) })))
  return {
    lines,
    dust: (f, r) => {
      const n = gs[f].key.length
      if (r() < Math.min(0.92, n / (n + 2))) { // more notes, more leaves
        const b = along(parts[f].limb, 0.4 + 0.6 * Math.sqrt(r()))
        return [b[0] + spread(r, 0.3), b[1] + spread(r, 0.24), b[2] + spread(r, 0.3)]
      }
      if (r() < 0.6) { const b = along(parts[f].all, r()); return [b[0] + spread(r, 0.04), b[1], b[2] + spread(r, 0.04)] }
      const a = r() * TAU, q = Math.sqrt(r()) * 0.75
      return [Math.cos(a) * q, -0.97, Math.sin(a) * q] // fallen ones
    },
    note: (f, i) => leaf(f, i)[1],
    hub: (f) => { const [x, y, z] = parts[f].end; return [x * 1.12, y + 0.12, z * 1.12] },
  }
}

/** Two strands around each other. The notes are the steps, sorted by age. */
function dna(gs: Group[]): Layout {
  const F = gs.length, rad = 0.36, high = 0.95
  const strand = (t: number, side: number): V3 => { const a = t * TAU * 2.2 + side * Math.PI; return [Math.cos(a) * rad, (t * 2 - 1) * high, Math.sin(a) * rad] }
  const mean = (g: Group) => g.age.reduce((a, b) => a + b, 0) / (g.age.length || 1)
  const order = gs.map((_, f) => f).sort((a, b) => mean(gs[a]) - mean(gs[b]))
  const t = (g: number) => 0.02 + g * 0.96
  const lines: Line[] = [0, 1].map((side) => ({ f: ICE, a: 0.6, born: 0, pulse: side ? 0.09 : -0.09, p: Array.from({ length: 73 }, (_, i) => strand(i / 72, side)) }))
  for (let i = 0; i < 45; i++) lines.push({ f: ICE, a: 0.12, born: 0, p: [strand((i + 0.5) / 45, 0), strand((i + 0.5) / 45, 1)] })
  gs.forEach((g, f) => g.age.forEach((x) => lines.push({ f, a: 0.7, born: x, p: [strand(t(x), 0), strand(t(x), 1)] })))
  return {
    lines,
    dust: (f, r) => {
      if (r() < 0.12) { const a = r() * TAU, q = 0.5 + r() * 0.5; return [Math.cos(a) * q, (r() * 2 - 1) * high, Math.sin(a) * q] }
      const p = strand(r(), f % 2)
      return [p[0] + spread(r, 0.05), p[1] + spread(r, 0.05), p[2] + spread(r, 0.05)]
    },
    note: (f, i) => { const g = gs[f], k = 0.15 + 0.7 * rng(g.key[i])(); return along([strand(t(g.age[i]), 0), strand(t(g.age[i]), 1)], k) },
    hub: (f) => { const k = order.indexOf(f), a = k * GOLD; return [Math.cos(a) * 0.62, ((k + 0.5) / F * 2 - 1) * high * 0.9, Math.sin(a) * 0.62] },
  }
}

/** A disc that swirls into the dark. Every folder has its own stream, and the newest notes are nearest. */
function loch(gs: Group[]): Layout {
  const F = gs.length
  const at = (f: number, u: number, rad: number): V3 => { const a = ((f + u) / F) * TAU - 2.2 * Math.log(rad); return [Math.cos(a) * rad, 0, Math.sin(a) * rad] }
  return {
    hole: 0.2,
    lines: gs.map((g, f) => ({ f, a: 0.16, born: Math.min(1, ...g.age), pulse: 0.09 + (f % 4) * 0.015, p: Array.from({ length: 41 }, (_, i) => at(f, 0.5, 1.12 * (0.24 / 1.12) ** (i / 40))) })),
    dust: (f, r) => {
      const rad = r() < 0.16 ? 0.27 + r() * 0.03 : 0.32 + 0.86 * r() ** 1.5, p = at(f, r() * 1.3 - 0.15, rad)
      return [p[0], spread(r, 0.05 * rad), p[2]]
    },
    note: (f, i) => { const g = gs[f], p = at(f, (i + 0.5) / g.key.length, 1.08 - 0.7 * g.age[i]); return [p[0], spread(rng(g.key[i]), 0.05), p[2]] },
    hub: (f) => { const p = at(f, 0.5, 1.16); return [p[0], 0.04, p[2]] },
  }
}
