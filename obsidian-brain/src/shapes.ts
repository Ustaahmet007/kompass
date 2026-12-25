import { hash } from './data'

export const SHAPES = {
  universum: ['Universum', 'Die Ordner liegen in vier Spiralarmen.'],
  gehirn: ['Gehirn', 'Jeder Ordner ist eine Hirnregion.'],
  stadt: ['Stadt', 'Jeder Ordner ist ein Viertel. Je mehr Seiten, desto höher der Turm.'],
  baum: ['Baum', 'Jeder Ordner ist ein Ast, der mit jeder Notiz dichter wird.'],
  wiese: ['Blumenwiese', 'Jeder Ordner ist eine Blume, die mit jeder Notiz größer wird.'],
  lichter: ['Lichterkette', 'Jeder Ordner ist eine Kette, jede Notiz ein Lämpchen daran.'],
  sterne: ['Sternbilder', 'Jeder Ordner ist ein eigenes Sternbild.'],
} as const
export type Shape = keyof typeof SHAPES
/** Yaw and pitch that show a shape best. */
export const FACE: Record<Shape, [number, number]> = { universum: [0.4, 0.85], gehirn: [1.15, 0.2], stadt: [0.6, 0.5], baum: [0.4, 0.12], wiese: [0.4, 0.42], lichter: [0.3, 0.3], sterne: [0.5, 0.15] }

/** Tall and wide shapes are drawn a bit smaller, so that they fit on the screen. */
export const FIT: Record<Shape, number> = { universum: 1, gehirn: 1, stadt: 0.88, baum: 0.86, wiese: 0.95, lichter: 0.95, sterne: 0.8 }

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
}
/** Colours without a folder. */
export const GOLD_LIGHT = -1, MOSS = -2
/** Colours as they grow and as they are dug up: hue and how strong it may be. Neighbours in the list are easy to tell apart. */
const PIGMENTS: [number, number][] = [[206, 1], [14, 1.15], [104, 0.85], [40, 1.2], [282, 0.65], [170, 0.95], [348, 0.95], [70, 1], [228, 0.8], [26, 1.2], [148, 0.85], [318, 0.6], [88, 0.9], [188, 1]]
export const hue = (f: number) => (f === MOSS ? 112 : f === GOLD_LIGHT ? 42 : (PIGMENTS[f % PIGMENTS.length][0] + Math.floor(f / PIGMENTS.length) * 9) % 360)
/** Colour of a folder with this saturation and lightness. */
export const paint = (f: number, s: number, l: number, a = 1) => `hsl(${hue(f)} ${Math.min(90, s * (f < 0 ? 1 : PIGMENTS[f % PIGMENTS.length][1]))}% ${l}% / ${a})`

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
export function layout(shape: Shape, groups: Group[]): Layout {
  const l = { universum, gehirn, stadt, baum, wiese, lichter, sterne }[shape](groups)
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

/** A meadow: every folder is a flower, and its notes are the seeds in the head. */
function wiese(gs: Group[]): Layout {
  const F = gs.length, y0 = -0.62
  const plants = gs.map((g, f) => {
    const r = rng(`blume ${f}`), q = 0.95 * Math.sqrt((f + 0.5) / F), a = f * GOLD + 0.6, x = Math.cos(a) * q, z = Math.sin(a) * q
    const R = Math.min(0.24, 0.07 + 0.026 * Math.sqrt(g.key.length)), top = y0 + 0.5 + 0.5 * r() + (1 - q) * 0.25, lean = (r() - 0.5) * 0.24
    const stem = Array.from({ length: 11 }, (_, i): V3 => { const t = i / 10; return [x + lean * t * t, y0 + (top - y0) * t, z + 0.05 * Math.sin(t * 3)] })
    const head = stem[10], petals = 5 + Math.floor(r() * 4), turn = r() * TAU
    /** A point of the head, which looks up and a little forward like a bowl. */
    const at = (rad: number, b: number): V3 => [head[0] + Math.cos(b) * rad, head[1] + rad * 0.34 - Math.sin(b) * rad * 0.35, head[2] + Math.sin(b) * rad]
    const rim = (k: number) => Array.from({ length: 97 }, (_, i) => { const b = (i / 96) * TAU; return at(R * k * (0.62 + 0.75 * Math.abs(Math.sin((petals * b) / 2 + turn)) ** 0.7), b) })
    const leaf = (t: number, side: number): V3[] => {
      const p = along(stem, t), len = 0.13 + r() * 0.08, b = r() * TAU
      const point = (u: number, w: number): V3 => [p[0] + Math.cos(b) * len * u - Math.sin(b) * w * side, p[1] + len * u * 0.7 - 0.05 * u * u, p[2] + Math.sin(b) * len * u + Math.cos(b) * w * side]
      return [0, 0.25, 0.5, 0.75, 1].map((u) => point(u, 0.035 * Math.sin(Math.PI * u))).concat([0.75, 0.5, 0.25, 0].map((u) => point(u, -0.035 * Math.sin(Math.PI * u))))
    }
    return { R, head, at, rim, stem, leaves: [leaf(0.3, 1), leaf(0.52, -1)] }
  })
  const lines: Line[] = []
  gs.forEach((g, f) => {
    const p = plants[f], born = Math.min(1, ...g.age)
    lines.push({ f: MOSS, a: 0.7, born, p: p.stem }, ...p.leaves.map((l): Line => ({ f: MOSS, a: 0.7, born, p: l })))
  })
  gs.forEach((g, f) => [1.25, 1.02, 0.6].forEach((k) => lines.push({ f, a: 0.75, born: Math.min(1, ...g.age), p: plants[f].rim(k) })))
  const grass = rng('gras')
  for (let i = 0; i < 260; i++) {
    const q = 1.12 * Math.sqrt(grass()), a = grass() * TAU, x = Math.cos(a) * q, z = Math.sin(a) * q, h = 0.07 + grass() * 0.15, b = (grass() - 0.5) * 0.1
    lines.push({ f: MOSS, a: 0.32, born: 0, p: [[x, y0, z], [x + b * 0.3, y0 + h * 0.6, z], [x + b, y0 + h, z]] })
  }
  return {
    lines,
    dust: (f, r) => {
      const p = plants[f]
      if (r() < 0.72) return p.at(p.R * 1.25 * Math.sqrt(r()), r() * TAU) // pollen
      const q = 1.15 * Math.sqrt(r()), a = r() * TAU
      return [Math.cos(a) * q, y0 + r() * r() * 0.9, Math.sin(a) * q]
    },
    note: (f, i) => { const p = plants[f], n = gs[f].key.length; return p.at(p.R * 0.95 * Math.sqrt((i + 0.4) / n), i * GOLD) },
    hub: (f) => { const p = plants[f]; return [p.head[0], p.head[1] + p.R * 0.6 + 0.09, p.head[2]] },
  }
}

/** Strings of lights from a mast in the middle to the posts around it, as at a garden party. */
function lichter(gs: Group[]): Layout {
  const F = gs.length, y0 = -0.62, mast: V3 = [0, 0.62, 0]
  const ends = gs.map((_, f): V3 => { const a = (f / F) * TAU, q = f % 2 ? 1.08 : 0.9; return [Math.cos(a) * q, f % 2 ? 0.08 : 0.22, Math.sin(a) * q] })
  const chain = (f: number) => Array.from({ length: 25 }, (_, i): V3 => { const t = i / 24, e = ends[f]; return [e[0] * t, mast[1] + (e[1] - mast[1]) * t - 0.3 * 4 * t * (1 - t) * 0.8, e[2] * t] })
  const chains = gs.map((_, f) => chain(f))
  /** The lamps hang from the string by a short wire, and take turns when there are many. */
  const lamp = (f: number, i: number): [V3, V3] => {
    const n = gs[f].key.length, p = along(chains[f], 0.14 + (0.82 * (i + 0.5)) / n), long = 0.05 + (n > 14 ? (i % 3) * 0.045 : 0)
    return [p, [p[0], p[1] - long, p[2]]]
  }
  const lines: Line[] = [{ f: GOLD_LIGHT, a: 0.5, born: 0, p: [[0, y0, 0], mast] }]
  ends.forEach((e) => lines.push({ f: GOLD_LIGHT, a: 0.5, born: 0, p: [[e[0], y0, e[2]], e] }))
  gs.forEach((g, f) => lines.push({ f, a: 0.7, born: Math.min(1, ...g.age), p: chains[f] }))
  gs.forEach((g, f) => g.key.forEach((_, i) => lines.push({ f, a: 0.5, born: g.age[i], p: lamp(f, i) })))
  return {
    lines,
    dust: (f, r) => {
      const n = gs[f].key.length, k = r()
      if (n && k < 0.6) { const [, p] = lamp(f, Math.floor(r() * n)); return [p[0] + spread(r, 0.06), p[1] + spread(r, 0.06), p[2] + spread(r, 0.06)] }
      const a = r() * TAU, q = 1.1 * Math.sqrt(r())
      return [Math.cos(a) * q, k < 0.85 ? y0 : y0 + r() * 0.55, Math.sin(a) * q] // the lawn, and a few fireflies
    },
    note: (f, i) => lamp(f, i)[1],
    hub: (f) => [ends[f][0] * 1.04, ends[f][1] + 0.09, ends[f][2] * 1.04],
  }
}

/** The night sky as a globe: the notes of a folder are joined to a constellation. */
function sterne(gs: Group[]): Layout {
  const F = gs.length, wide = Math.min(0.62, 1.35 / Math.sqrt(F))
  const unit = (v: V3): V3 => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l] }
  const stars = gs.map((g, f) => {
    const d = sphereDir(f, F)
    return g.key.map((key): V3 => { const r = rng(key), a = r() * TAU, q = wide * Math.sqrt(0.06 + 0.94 * r()); return unit([d[0] + Math.cos(a) * q, d[1] + Math.sin(a) * q * 0.9, d[2] + Math.sin(a * 2 + 1) * q * 0.6]) })
  })
  const lines: Line[] = []
  // Each star is joined to the nearest one that is already part of it.
  stars.forEach((list, f) => list.forEach((p, i) => {
    let best = -1, bd = 9
    for (let j = 0; j < i; j++) { const d = Math.hypot(p[0] - list[j][0], p[1] - list[j][1], p[2] - list[j][2]); if (d < bd) { bd = d; best = j } }
    if (best >= 0) lines.push({ f, a: 0.6, born: Math.max(gs[f].age[i], gs[f].age[best]), p: [list[best], p] })
  }))
  return {
    lines,
    dust: (f, r) => {
      const y = r() * 2 - 1, a = r() * TAU, q = Math.sqrt(1 - y * y), k = 1 + spread(r, 0.12), band = r() < 0.45 // some of it gathers to a milky way
      return band ? [Math.cos(a) * k, Math.sin(a) * 0.45 * k + spread(r, 0.2), Math.sin(a) * 0.9 * k] : [Math.cos(a) * q * k, y * k, Math.sin(a) * q * k]
    },
    note: (f, i) => stars[f][i],
    hub: (f) => { const d = sphereDir(f, F); return [d[0] * 1.1, d[1] * 1.1 + 0.05, d[2] * 1.1] },
  }
}
