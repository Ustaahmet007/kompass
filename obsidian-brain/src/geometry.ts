// What the pen needs to think about: rubbing out parts of a stroke, and turning a rough shape into a clean one.
import type { Stroke } from './strokes'

type P = [number, number]
export function distToSeg(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax, dy = by - ay
  const t = dx || dy ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy))) : 0
  return Math.hypot(px - ax - t * dx, py - ay - t * dy)
}

/** What is left of a stroke after an eraser of radius r went from a to b. The same stroke if it wasn't touched. */
export function rub(s: Stroke, ax: number, ay: number, bx: number, by: number, r: number): Stroke[] {
  const p = s.p, R = r + s.w / 2
  const [x1, x2, y1, y2] = [Math.min(ax, bx) - R, Math.max(ax, bx) + R, Math.min(ay, by) - R, Math.max(ay, by) + R]
  const gone = (x: number, y: number) => distToSeg(x, y, ax, ay, bx, by) < R
  let hit = gone(p[0], p[1]), run: number[] = hit ? [] : p.slice(0, 3)
  const runs: number[][] = []
  const stop = () => { if (run.length) runs.push(run); run = [] }
  for (let i = 3; i < p.length; i += 3) {
    const [px, py, pf, x, y, f] = p.slice(i - 3, i + 3)
    if (Math.max(px, x) < x1 || Math.min(px, x) > x2 || Math.max(py, y) < y1 || Math.min(py, y) > y2) { run.push(x, y, f); continue }
    // Close to the eraser it is looked at in small steps, so that long straight lines can be cut anywhere too.
    const n = Math.max(1, Math.ceil(Math.hypot(x - px, y - py) / 1.5))
    const part: number[] = []
    let cut = false
    for (let k = 1; k <= n; k++) {
      const t = k / n, a = px + (x - px) * t, b = py + (y - py) * t
      if (gone(a, b)) { run.push(...part); part.length = 0; stop(); cut = hit = true }
      else part.push(Math.round(a * 10) / 10, Math.round(b * 10) / 10, pf + (f - pf) * t)
    }
    if (cut) run.push(...part)
    else run.push(x, y, f)
  }
  stop()
  if (!hit) return [s]
  // Crumbs shorter than a dot would only look like dirt.
  return runs.filter((q) => { let l = 0; for (let i = 3; i < q.length; i += 3) l += Math.hypot(q[i] - q[i - 3], q[i + 1] - q[i - 2]); return l > 2 }).map((q) => ({ t: s.t, c: s.c, w: s.w, p: q }))
}

export type Shape = { kind: 'line'; pts: P[] } | { kind: 'poly'; pts: P[] } | { kind: 'oval'; x: number; y: number; rx: number; ry: number }

/** Drops the points that hardly bend the line. */
function simplify(q: P[], eps: number): P[] {
  if (q.length < 3) return q
  const a = q[0], b = q[q.length - 1]
  let far = 0, at = 0
  for (let i = 1; i < q.length - 1; i++) { const d = distToSeg(q[i][0], q[i][1], a[0], a[1], b[0], b[1]); if (d > far) { far = d; at = i } }
  return far < eps ? [a, b] : [...simplify(q.slice(0, at + 1), eps).slice(0, -1), ...simplify(q.slice(at), eps)]
}
const dist = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1])
/** A line that is almost level or upright becomes exactly that. */
export function level(a: P, b: P, deg = 4): P {
  const [dx, dy] = [Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])], t = Math.tan((deg * Math.PI) / 180)
  return dy < dx * t ? [b[0], a[1]] : dx < dy * t ? [a[0], b[1]] : b
}

/** The clean shape meant by a rough one, or null if it isn't one. */
export function shapeOf(p: number[]): Shape | null {
  const q: P[] = []
  for (let i = 0; i < p.length; i += 3) q.push([p[i], p[i + 1]])
  const xs = q.map((a) => a[0]), ys = q.map((a) => a[1])
  const [x1, x2, y1, y2] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const size = Math.hypot(x2 - x1, y2 - y1), a = q[0], b = q[q.length - 1], gap = dist(a, b)
  if (size < 60) return null // letters
  let len = 0
  for (let i = 1; i < q.length; i++) len += dist(q[i], q[i - 1])
  if (gap > size * 0.8 && len < gap * 1.2 && q.every((c) => distToSeg(c[0], c[1], a[0], a[1], b[0], b[1]) < gap * 0.07)) return { kind: 'line', pts: [a, level(a, b)] }
  if (gap > size * 0.3 || len < size * 1.7 || Math.min(x2 - x1, y2 - y1) < 25) return null

  let [x, y, rx, ry] = [(x1 + x2) / 2, (y1 + y2) / 2, (x2 - x1) / 2, (y2 - y1) / 2]
  // Every part of the outline counts the same, however fast it was drawn.
  let off = 0
  for (let i = 1; i < q.length; i++) off += dist(q[i], q[i - 1]) * Math.abs(Math.hypot((q[i][0] - x) / rx, (q[i][1] - y) / ry) - 1)
  if (off / len < 0.09) {
    if (Math.abs(rx - ry) < Math.max(rx, ry) * 0.15) rx = ry = (rx + ry) / 2
    return { kind: 'oval', x, y, rx, ry }
  }
  // Start at the point furthest from the middle, that is a corner.
  const top = q.reduce((m, c, i) => (dist(c, [x, y]) > dist(q[m], [x, y]) ? i : m), 0)
  let c = simplify([...q.slice(top), ...q.slice(0, top + 1)], size * 0.07).slice(0, -1)
  c = c.filter((v, i) => dist(v, c[(i + 1) % c.length]) > size * 0.13)
  c = c.filter((v, i) => distToSeg(v[0], v[1], ...c[(i + c.length - 1) % c.length], ...c[(i + 1) % c.length]) > size * 0.06)
  if (c.length < 3 || c.length > 6) return null
  if (c.length === 4) {
    const flat = c.map((v, i) => { const w = c[(i + 1) % 4], [dx, dy] = [Math.abs(w[0] - v[0]), Math.abs(w[1] - v[1])]; return Math.min(dx, dy) < Math.max(dx, dy) * 0.27 ? (dx > dy ? 'h' : 'v') : '' })
    if (flat[0] && flat[1] && flat[0] !== flat[1] && flat[0] === flat[2] && flat[1] === flat[3]) {
      const mid = (l: number[]) => { l.sort((m, n) => m - n); return [(l[0] + l[1]) / 2, (l[2] + l[3]) / 2] }
      let [l, r] = mid(c.map((v) => v[0])), [t, u] = mid(c.map((v) => v[1]))
      const [w, h] = [r - l, u - t]
      if (Math.abs(w - h) < Math.max(w, h) * 0.08) { r = l + (w + h) / 2; u = t + (w + h) / 2 }
      return { kind: 'poly', pts: [[l, t], [r, t], [r, u], [l, u]] }
    }
  }
  for (let i = 1; i < c.length; i++) c[i] = level(c[i - 1], c[i], 6)
  return { kind: 'poly', pts: c }
}
export const middle = (s: Shape): P => (s.kind === 'oval' ? [s.x, s.y] : [s.pts.reduce((n, c) => n + c[0], 0) / s.pts.length, s.pts.reduce((n, c) => n + c[1], 0) / s.pts.length])
/** The shape after the pen went on from one point to another: a line follows the pen, everything else grows. */
export function pulled(s: Shape, from: P, to: P): Shape {
  if (s.kind === 'line') return { kind: 'line', pts: [s.pts[0], level(s.pts[0], [s.pts[1][0] + to[0] - from[0], s.pts[1][1] + to[1] - from[1]])] }
  const m = middle(s), k = Math.max(0.2, Math.min(6, dist(to, m) / Math.max(1, dist(from, m))))
  return s.kind === 'oval' ? { ...s, rx: s.rx * k, ry: s.ry * k } : { kind: 'poly', pts: s.pts.map((c) => [m[0] + (c[0] - m[0]) * k, m[1] + (c[1] - m[1]) * k]) }
}
/** The points of a stroke that draws it. */
export function outline(s: Shape, f: number): number[] {
  const out: number[] = [], put = (x: number, y: number) => out.push(Math.round(x * 10) / 10, Math.round(y * 10) / 10, f)
  if (s.kind === 'oval') {
    const n = Math.max(24, Math.min(120, Math.round((s.rx + s.ry) / 3)))
    for (let i = 0; i <= n; i++) put(s.x + s.rx * Math.cos((i / n) * 2 * Math.PI), s.y + s.ry * Math.sin((i / n) * 2 * Math.PI))
  } else {
    // Strokes are drawn as curves; a corner that is there twice stays sharp.
    const c = s.kind === 'poly' ? [...s.pts, s.pts[0]] : s.pts
    c.forEach(([x, y], i) => { put(x, y); if (i && i < c.length - 1) put(x, y) })
  }
  return out
}
