import { ItemView, TFile, WorkspaceLeaf, debounce, setIcon } from 'obsidian'
import { light } from './light'
import { links, noSwipe, notesOf, foldersOf, topFolder } from './data'
import type BrainPlugin from './main'
import { FACE, FIT, Layout, SHAPES, Shape, V3, along, hue, layout, rng } from './shapes'

export const VIEW_UNIVERSE = 'brain-universe'

export interface UniverseSettings { shape: Shape; bright: number; size: number; speed: number; names: boolean }

/** Left, top, right and bottom of a place where no name may go. */
type Box = [number, number, number, number]

interface P { f: number; to: V3; at: V3; r: number; born: number; kind: 'dust' | 'note' | 'hub'; name: string; file?: TFile; sx: number; sy: number; sz: number }

/** The scene itself, shared by the full view and the small previews. */
export class Scene {
  pts: P[] = []
  private edges: [P, P][] = []
  private form: Layout | null = null
  shape: Shape | null = null
  /** When the stars started to move to a new shape. Its lines appear once they are there. */
  private since = -1e9
  private folders: string[] = []
  private sprites = new Map<number, HTMLCanvasElement>()
  yaw = 0.5
  pitch = 0.42
  zoom = 1
  panX = 0
  panY = 0
  /** How far the middle lies below that of the screen, as a part of its height. */
  drop = 0
  focus = -1
  /** Width covered by the settings panel, so the scene can sit beside it. */
  inset = 0
  /** Only these stars shine and show their names, for example what a search found. */
  glow: Set<string> | null = null
  /** 0 to 1 while the growth is playing, otherwise 1. */
  grow = 1

  /** `pages`: how much is in a file, for the towers of the city. */
  build(files: TFile[], pairs: [string, string][], shape: Shape, dust: number, pages: (f: TFile) => number) {
    if (this.shape && this.shape !== shape) this.since = performance.now()
    this.shape = shape
    const old = new Map(this.pts.filter((p) => p.kind !== 'dust').map((p) => [p.kind + (p.file?.path ?? p.name), p.at]))
    const oldDust = this.pts.filter((p) => p.kind === 'dust')
    const by = new Map<string, TFile[]>()
    for (const f of files) by.set(topFolder(f), [...(by.get(topFolder(f)) ?? []), f])
    this.folders = foldersOf(files)
    if (!this.folders.length) this.folders = ['Noch leer']
    const F = this.folders.length
    const age = new Map([...files].sort((a, b) => a.stat.ctime - b.stat.ctime).map((f, i, all) => [f.path, all.length < 2 ? 0.5 : i / (all.length - 1)]))
    const lists = this.folders.map((name) => by.get(name) ?? [])
    const form = layout(shape, lists.map((l) => ({ size: l.map(pages), age: l.map((f) => age.get(f.path)!), key: l.map((f) => f.path) })))
    this.form = form
    const pts: P[] = []
    const mk = (p: Omit<P, 'at' | 'sx' | 'sy' | 'sz'>, from?: V3) => pts.push({ ...p, at: [...(from ?? p.to)] as V3, sx: 0, sy: 0, sz: 0 })
    const r = rng(shape)
    for (let i = 0; i < dust; i++) {
      const f = i % F, g = r()
      mk({ f, to: form.dust(f, r), r: 0.35 + r() * 0.75, born: g, kind: 'dust', name: '' }, oldDust[i]?.at)
    }
    const deg = new Map<string, number>()
    for (const [a, b] of pairs) { deg.set(a, (deg.get(a) ?? 0) + 1); deg.set(b, (deg.get(b) ?? 0) + 1) }
    this.folders.forEach((name, f) => {
      const list = lists[f]
      list.forEach((file, i) => {
        const g = age.get(file.path)!
        mk({ f, to: form.note(f, i), r: 2 + Math.min(3, Math.sqrt(deg.get(file.path) ?? 0)), born: g, kind: 'note', name: file.basename.replace(/^\d{4}-(\d\d)-(\d\d)(?= )/, (_, m, d) => `${+d}.${+m}.`), file }, old.get('note' + file.path))
      })
      mk({ f, to: form.hub(f), r: 2.2, born: Math.min(1, ...list.map((x) => age.get(x.path)!)), kind: 'hub', name }, old.get('hub' + name))
    })
    this.pts = pts
    const idx = new Map(pts.filter((p) => p.file).map((p) => [p.file!.path, p]))
    this.edges = pairs.flatMap(([a, b]) => (idx.has(a) && idx.has(b) ? [[idx.get(a)!, idx.get(b)!] as [P, P]] : [])).slice(0, 2500)
  }

  /** At night lights in the dark, by day ink on paper. */
  private sprite(f: number) {
    const key = light.night ? f : f - 1000
    let c = this.sprites.get(key)
    if (!c) {
      c = document.createElement('canvas')
      c.width = c.height = 32
      const g = c.getContext('2d')!
      const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16)
      const h = hue(f)
      const at = (p: number, s: number, l: number, a = 1) => grad.addColorStop(p, `hsl(${h} ${s}% ${l}% / ${a})`)
      if (light.night) { grad.addColorStop(0, '#fff8e6'); at(0.17, 50, 72); at(0.42, 40, 54, 0.24); at(1, 40, 50, 0) }
      else { at(0, 44, 36); at(0.26, 44, 40, 0.95); at(0.36, 44, 50, 0.26); at(0.6, 44, 56, 0.12); at(1, 44, 60, 0) }
      g.fillStyle = grad
      g.fillRect(0, 0, 32, 32)
      this.sprites.set(key, c)
    }
    return c
  }

  find(path: string) { return this.pts.find((p) => p.file?.path === path) }
  hub(name: string) { return this.pts.find((p) => p.kind === 'hub' && p.name === name) }
  private radius(w: number, h: number) { return Math.min((w - this.inset) * 0.4, h * 0.42) * this.zoom * FIT[this.shape ?? 'universum'] }
  /** Where a star will be on screen without the shift, for the way there. */
  spot(p: P, w: number, h: number) {
    const R = this.radius(w, h), [ax, ay, az] = p.at
    const x = ax * Math.cos(this.yaw) - az * Math.sin(this.yaw), z = ax * Math.sin(this.yaw) + az * Math.cos(this.yaw)
    const k = 3.4 / (3.4 - (ay * Math.sin(this.pitch) + z * Math.cos(this.pitch)))
    return [(w - this.inset) / 2 + x * R * k, h * (0.5 + this.drop) - (ay * Math.cos(this.pitch) - z * Math.sin(this.pitch)) * R * k]
  }

  draw(g: CanvasRenderingContext2D, w: number, h: number, o: { bright: number; size: number; names: boolean; avoid?: Box[]; notes?: boolean }, ease = 0.09) {
    const vw = w - this.inset
    const R = this.radius(w, h)
    const [cy, sy, cp, sp] = [Math.cos(this.yaw), Math.sin(this.yaw), Math.cos(this.pitch), Math.sin(this.pitch)]
    const see = (a: V3): V3 => {
      const x = a[0] * cy - a[2] * sy, z = a[0] * sy + a[2] * cy, sz = a[1] * sp + z * cp, k = 3.4 / (3.4 - sz)
      return [vw / 2 + this.panX + x * R * k, h * (0.5 + this.drop) + this.panY - (a[1] * cp - z * sp) * R * k, sz] // sz: towards the viewer
    }
    g.clearRect(0, 0, w, h)
    const live = (p: P) => p.born <= this.grow
    for (const p of this.pts) {
      const a = p.at, t = p.to
      a[0] += (t[0] - a[0]) * ease; a[1] += (t[1] - a[1]) * ease; a[2] += (t[2] - a[2]) * ease
      ;[p.sx, p.sy, p.sz] = see(a)
    }
    const blend: GlobalCompositeOperation = light.night ? 'lighter' : 'multiply'
    g.globalCompositeOperation = blend
    if (this.edges.length) {
      g.strokeStyle = light.night ? `rgba(240,214,160,${0.13 * o.bright})` : `rgba(70,88,74,${0.2 * o.bright})`
      g.lineWidth = 0.6
      g.beginPath()
      for (const [a, b] of this.edges) if (live(a) && live(b) && (this.focus < 0 || a.f === this.focus || b.f === this.focus)) { g.moveTo(a.sx, a.sy); g.lineTo(b.sx, b.sy) }
      g.stroke()
    }
    const unit = Math.max(0.55, Math.min(1.6, R / 330)) * o.size
    const now = performance.now(), here = ease === 1 ? 1 : Math.max(0, Math.min(1, (now - this.since - 500) / 900))
    if (this.form && here) this.wires(g, see, here * o.bright, unit, now / 1000)
    const stars = (front?: boolean) => {
      for (const p of this.pts) {
        if (!live(p) || (front !== undefined && p.sz > 0 !== front)) continue
        const depth = 0.55 + 0.45 * Math.max(-1, Math.min(1, p.sz))
        const s = p.r * unit * (3.4 / (3.4 - p.sz)) * (p.kind === 'dust' ? 3.2 : 4.6)
        g.globalAlpha = Math.min(1, depth * o.bright * (p.kind === 'dust' ? 0.75 : 1)) * (this.focus >= 0 && p.f !== this.focus ? 0.12 : 1) * (this.glow && !this.glow.has(p.file?.path ?? '') ? 0.45 : 1)
        g.drawImage(this.sprite(p.f), p.sx - s, p.sy - s, s * 2, s * 2)
      }
    }
    if (this.form?.hole && here) {
      stars(false)
      this.hole(g, see, this.form.hole, this.form.hole * R, here)
      stars(true)
    } else stars()
    g.globalCompositeOperation = 'source-over'
    const taken = [...(o.avoid ?? [])]
    if (this.glow) this.rings(g, taken)
    if (o.names) this.labels(g, live, taken, o.notes !== false && !this.glow)
    g.globalAlpha = 1
  }

  /** The lines of a shape, and the lights that run along them. */
  private wires(g: CanvasRenderingContext2D, see: (a: V3) => V3, bright: number, unit: number, now: number) {
    const dim = this.glow ? 0.45 : 1
    g.lineWidth = Math.max(0.7, Math.min(1.6, unit))
    g.lineJoin = 'round'
    let key = ''
    // Lines of one colour that follow each other are drawn in one go, which is a lot faster.
    for (const l of this.form!.lines) {
      if (l.born > this.grow) continue
      if (`${l.f} ${l.a}` !== key) {
        if (key) g.stroke()
        key = `${l.f} ${l.a}`
        g.strokeStyle = light.night ? `hsl(${hue(l.f)} 34% 60%)` : `hsl(${hue(l.f)} 34% 44%)`
        g.globalAlpha = Math.min(1, l.a * bright) * dim * (this.focus >= 0 && l.f !== this.focus ? 0.15 : 1)
        g.beginPath()
      }
      l.p.forEach((p, i) => { const [x, y] = see(p); if (i) g.lineTo(x, y); else g.moveTo(x, y) })
    }
    if (key) g.stroke()
    g.globalAlpha = Math.min(1, bright) * dim
    this.form!.lines.forEach((l, i) => {
      if (!l.pulse || l.born > this.grow || (this.focus >= 0 && l.f !== this.focus)) return
      for (const more of [0, 0.5]) {
        const t = (((now * l.pulse + i * 0.37 + more) % 1) + 1) % 1, [x, y, z] = see(along(l.p, t)), s = 9 * unit * (3.4 / (3.4 - z))
        g.drawImage(this.sprite(l.f), x - s, y - s, s * 2, s * 2)
      }
    })
  }
  /** The rim shines in the colours of the streams that end there, each on its own side. */
  private hole(g: CanvasRenderingContext2D, see: (a: V3) => V3, size: number, r: number, bright: number) {
    const [x, y] = see([0, 0, 0]), TAU = Math.PI * 2, F = this.folders.length
    const ends = this.folders.map((_, f) => {
      const a = ((f + 0.5) / F) * TAU - 2.2 * Math.log(size * 1.2), [sx, sy] = see([Math.cos(a) * size * 1.2, 0, Math.sin(a) * size * 1.2])
      return { h: hue(f), at: (Math.atan2(sy - y, sx - x) / TAU + 1) % 1 }
    }).sort((a, b) => a.at - b.at)
    const ring = (bright: number) => {
      const c = g.createConicGradient(0, x, y), last = ends[ends.length - 1], gap = ends[0].at + 1 - last.at
      const col = (h: number) => `hsl(${h} ${light.night ? 60 : 40}% ${bright}%)`
      // Where the circle closes, both sides need the same colour.
      const seam = gap && (1 - last.at) / gap < 0.5 ? last.h : ends[0].h
      c.addColorStop(0, col(seam))
      for (const e of ends) c.addColorStop(e.at, col(e.h))
      c.addColorStop(1, col(seam))
      return c
    }
    // A soft glow in thin rings, as a gradient can't change its colour and fade at the same time.
    g.strokeStyle = ring(light.night ? 58 : 52)
    const n = 32, wide = r * 0.8
    g.lineWidth = (wide / n) * 2 // every ring covers half of the next, so no gaps can be seen
    for (let i = 0; i < n; i++) {
      g.globalAlpha = bright * 0.26 * (1 - i / n) ** 2.2
      g.beginPath()
      g.arc(x, y, r + (i + 0.5) * (wide / n), 0, TAU)
      g.stroke()
    }
    g.globalCompositeOperation = 'source-over'
    g.globalAlpha = bright
    const dark = g.createRadialGradient(x, y, 0, x, y, r)
    dark.addColorStop(0.55, light.night ? '#0c100d' : '#27322b')
    dark.addColorStop(1, light.night ? '#171e18' : '#3a473e')
    g.fillStyle = dark
    g.beginPath()
    g.arc(x, y, r, 0, TAU)
    g.fill()
    g.globalCompositeOperation = light.night ? 'lighter' : 'multiply'
    g.strokeStyle = ring(light.night ? 76 : 40)
    g.lineWidth = Math.max(1, r * 0.035)
    g.globalAlpha = bright * 0.85
    g.beginPath()
    g.arc(x, y, r, 0, TAU)
    g.stroke()
  }

  private rings(g: CanvasRenderingContext2D, taken: Box[]) {
    g.textAlign = 'center'
    g.globalAlpha = 1
    for (const p of this.pts) if (p.file && this.glow!.has(p.file.path)) {
      g.strokeStyle = light.night ? `hsl(${hue(p.f)} 60% 74%)` : `hsl(${hue(p.f)} 45% 38%)`
      g.lineWidth = 1.5
      g.beginPath()
      g.arc(p.sx, p.sy, 13, 0, 7)
      g.stroke()
      if (this.glow!.size > 6) continue
      const name = p.name.length > 30 ? `${p.name.slice(0, 29)}…` : p.name
      g.font = '700 15px "Brain Sans", "Avenir Next", sans-serif'
      const half = g.measureText(name).width / 2 + 6, box: Box = [p.sx - half, p.sy + 18, p.sx + half, p.sy + 38]
      if (taken.some((t) => box[0] < t[2] && box[2] > t[0] && box[1] < t[3] && box[3] > t[1])) continue
      taken.push(box, [p.sx - 15, p.sy - 15, p.sx + 15, p.sy + 15])
      g.fillStyle = light.night ? '#f4ecd9' : '#25302a'
      g.fillText(name, p.sx, p.sy + 32)
    }
  }
  /** Folder names always win; note names fill the gaps that are left. */
  private labels(g: CanvasRenderingContext2D, live: (p: P) => boolean, taken: Box[], notes: boolean) {
    const put = (p: P, font: string, color: string, dy: number) => {
      g.font = font
      const text = p.name.length > 26 ? `${p.name.slice(0, 25)}…` : p.name
      const tw = g.measureText(text).width
      const box: Box = [p.sx - tw / 2 - 4, p.sy + dy - 13, p.sx + tw / 2 + 4, p.sy + dy + 5]
      if (taken.some((t) => box[0] < t[2] && box[2] > t[0] && box[1] < t[3] && box[3] > t[1])) return false
      taken.push(box)
      g.fillStyle = color
      g.fillText(text, p.sx, p.sy + dy)
      return true
    }
    g.textAlign = 'center'
    const front = this.pts.filter((p) => p.kind !== 'dust' && live(p) && (this.focus < 0 || p.f === this.focus)).sort((a, b) => b.sz - a.sz)
    for (const p of front) if (p.kind === 'hub') {
      g.globalAlpha = Math.max(0.35, Math.min(1, 0.75 + p.sz * 0.4))
      put(p, '700 17px "Brain Serif", Georgia, serif', light.night ? '#f4ecd9' : '#25302a', -11)
    }
    let n = 0
    const max = this.focus >= 0 ? 60 : Math.min(70, 14 * this.zoom * this.zoom)
    if (notes) for (const p of front) if (p.kind === 'note' && n < max && p.sz > -0.2) {
      g.globalAlpha = Math.max(0.3, 0.55 + p.sz * 0.35)
      if (put(p, '14px "Brain Sans", "Avenir Next", sans-serif', light.night ? `hsl(${hue(p.f)} 40% 82%)` : `hsl(${hue(p.f)} 45% 28%)`, 17)) n++
    }
  }
  hit(x: number, y: number, r = 26) {
    let best: P | null = null, bd = r
    for (const p of this.pts) {
      if (p.kind === 'dust' || p.born > this.grow || (this.focus >= 0 && p.f !== this.focus)) continue
      const d = Math.hypot(p.sx - x, p.sy - (p.kind === 'hub' ? 8 : 0) - y) - (p.kind === 'hub' ? 4 : 0)
      if (d < bd) { bd = d; best = p }
    }
    return best
  }
  /** The angle that shows a shape best. */
  face(shape: Shape) {
    const [yaw, pitch] = FACE[shape]
    Object.assign(this, { yaw, pitch, zoom: 1, panX: 0, panY: 0, focus: -1 })
  }
  counts() { return [this.pts.filter((p) => p.kind === 'note').length, this.edges.length] }
}

export function fitCanvas(c: HTMLCanvasElement) {
  const dpr = Math.min(devicePixelRatio || 1, 2)
  const w = c.clientWidth, h = c.clientHeight
  if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
    c.width = Math.round(w * dpr)
    c.height = Math.round(h * dpr)
  }
  const g = c.getContext('2d')!
  g.setTransform(dpr, 0, 0, dpr, 0, 0)
  return { g, w, h }
}

/** The galaxy behind the start page. It turns slowly, and flies to what someone asked for. */
export class Sky {
  readonly scene = new Scene()
  readonly el = createDiv('brain-sky')
  private canvas = noSwipe(this.el.createEl('canvas')) as HTMLCanvasElement
  private raf = 0
  private from: [TFile[], [string, string][]] = [[], []]
  private trip: { p: P | null; zoom: number; x: number; y: number; start: number; ms: number; from: number[]; yaw: number; turn: number; done: () => void } | null = null
  /** What lies over the galaxy, so that names don't end up behind it. */
  private avoid: Box[] = []
  /** Stays on the star it flew to until it is sent home. */
  private held = false
  private fresh = true
  private host: HTMLElement | null = null
  private pinch: { d: number; x: number; y: number } | null = null
  private back = this.el.createEl('button', { cls: 'brain-whole', attr: { 'aria-label': 'Alles zeigen' } })
  private still = window.matchMedia('(prefers-reduced-motion: reduce)').matches

  constructor(private o: () => UniverseSettings, private pages: (f: TFile) => number, tap: (f: TFile | null) => void) {
    const c = this.canvas
    setIcon(this.back, 'minimize-2')
    this.back.onclick = () => this.whole()
    let from: { id: number; x: number; y: number; moved: number } | null = null
    c.addEventListener('pointerdown', (e) => { from ??= { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0 } })
    c.addEventListener('pointermove', (e) => {
      if (from?.id !== e.pointerId) return
      if (this.pinch) return void (from = null)
      const dx = e.clientX - from.x
      from.moved += Math.abs(dx) + Math.abs(e.clientY - from.y)
      if (!this.held) this.scene.yaw -= (dx * 0.006) / Math.max(1, this.scene.zoom)
      from.x = e.clientX
      from.y = e.clientY
    })
    c.addEventListener('pointercancel', () => { from = null })
    c.addEventListener('pointerup', (e) => {
      const was = from
      if (was?.id !== e.pointerId) return
      from = null
      if (was.moved > 8 || this.pinch) return
      if (this.trip?.p) return this.land() // in a hurry
      const r = c.getBoundingClientRect()
      const f = this.scene.hit(e.clientX - r.left, e.clientY - r.top, 20)?.file ?? null
      if (f || !this.near) tap(f)
    })
  }
  get flying() { return !!this.trip }
  get pinching() { return !!this.pinch }
  /** Zoomed in by hand. The question and the cards stay where they are. */
  private get near() { return !!this.host?.hasClass('near') }
  /** Two fingers zoom anywhere on the start page, also above the cards. */
  private fingers(host: HTMLElement) {
    const measure = ({ touches: [a, b] }: TouchEvent) => ({ d: Math.max(1, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)), x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 })
    const stop = (e: TouchEvent) => { if (e.cancelable) e.preventDefault(); e.stopPropagation() }
    host.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 2 || this.el.parentElement !== host || this.held || this.trip) return
      stop(e)
      this.pinch = measure(e)
    }, { passive: false })
    host.addEventListener('touchmove', (e) => {
      const was = this.pinch, s = this.scene
      if (!was || e.touches.length < 2) return
      stop(e)
      const now = (this.pinch = measure(e)), r = this.canvas.getBoundingClientRect(), z = Math.max(0.8, Math.min(7, (s.zoom * now.d) / was.d)), k = z / s.zoom
      // What lies between the fingers stays between them.
      const [cx, cy] = [r.left + r.width / 2, r.top + r.height * (0.5 + s.drop)]
      s.panX = now.x - cx - (was.x - cx - s.panX) * k
      s.panY = now.y - cy - (was.y - cy - s.panY) * k
      s.zoom = z
      host.toggleClass('near', z > 1.2)
    }, { passive: false })
    const end = (e: TouchEvent) => {
      if (!this.pinch || e.touches.length > 1) return
      // The finger that lifts last must not count as a tap.
      window.setTimeout(() => { this.pinch = null }, 60)
      if (!this.near) this.whole()
    }
    host.addEventListener('touchend', end)
    host.addEventListener('touchcancel', end)
  }
  /** Back to all of it. */
  whole(ms = 600) {
    this.host?.removeClass('near')
    if (ms) return void this.go(null, 1, 0.5, 0.5, ms)
    this.land()
    this.scene.zoom = 1
    this.scene.panX = this.scene.panY = 0
  }
  show(host: HTMLElement, files: TFile[], pairs: [string, string][]) {
    if (this.host !== host) this.fingers((this.host = host))
    if (!this.scene.shape) this.scene.face(this.o().shape)
    this.from = [files, pairs]
    this.build()
    host.prepend(this.el)
    cancelAnimationFrame(this.raf)
    let last = 0, frame = 0
    const loop = (t: number) => {
      this.raf = requestAnimationFrame(loop)
      const h0 = host.clientHeight
      // 30 frames per second are plenty while nothing flies.
      if (!this.el.isShown() || !h0 || (!this.trip && !this.pinch && frame++ % 2)) return
      const dt = Math.min(0.05, (t - last) / 1000)
      last = t
      if (this.canvas.clientHeight !== h0) this.canvas.style.height = `${h0}px`
      // Close up it turns more slowly, so that names can still be read and tapped.
      if (!this.trip && !this.held && !this.still && !this.pinch) this.scene.yaw += (dt * 0.05 * this.o().speed * (this.near ? 0.6 : 1)) / Math.max(1, this.scene.zoom)
      const { shape } = this.o(), tilt = FACE[shape][1]
      if (shape !== this.scene.shape) this.build() // chosen here or in the full view
      this.scene.pitch += (tilt - this.scene.pitch) * 0.08
      // Into the free space: below the question, or above the pictures of the shapes.
      const drop = this.near || this.pinch ? this.scene.drop : host.hasClass('flying') || host.hasClass('asked') ? 0 : host.hasClass('forms') ? -0.09 : 0.12
      this.scene.drop = this.fresh ? drop : this.scene.drop + (drop - this.scene.drop) * 0.08
      this.fresh = false
      const { g, w, h } = fitCanvas(this.canvas)
      this.move(w, h)
      if (frame % 20 < 2) {
        const c = this.canvas.getBoundingClientRect()
        this.avoid = host.hasClass('flying') ? [] : Array.from(host.querySelectorAll('.brain-nav button, .brain-whole, .brain-hero h1, .brain-hero > .brain-dim, .brain-input, .brain-hero .brain-chips button, .brain-answer:not(:empty), .brain-deck .brain-card, .brain-start, .brain-forms'), (e): Box => {
          const r = e.getBoundingClientRect()
          return [r.left - c.left, r.top - c.top, r.right - c.left, r.bottom - c.top]
        }).filter((b) => b[2] > b[0])
      }
      // From far away only the subjects, on the way to a star also the notes around it.
      this.scene.draw(g, w, h, { ...this.o(), names: true, notes: this.near && this.scene.zoom > 1.8, avoid: host.hasClass('flying') ? [] : this.avoid })
    }
    this.raf = requestAnimationFrame(loop)
  }
  private build() { this.scene.build(...this.from, this.o().shape, 1500, this.pages) }
  stop() { cancelAnimationFrame(this.raf); this.land() }
  private move(w: number, h: number) {
    const s = this.scene, m = this.trip
    if (!m) return
    const x = m.ms ? Math.min(1, (performance.now() - m.start) / m.ms) : 1
    const smooth = (a: number, b: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
    // First it turns, then it dives in. Close up a turn looks much wilder, so they only overlap at the very end.
    s.yaw = m.yaw + m.turn * smooth(0, m.p ? 0.74 : 1)
    const k = smooth(m.p ? 0.6 : 0, 1)
    s.zoom = m.from[0] * (m.zoom / m.from[0]) ** k
    if (m.p) {
      const [sx, sy] = s.spot(m.p, w, h)
      s.panX = m.from[1] * (1 - k) + (w * m.x - sx) * k
      s.panY = m.from[2] * (1 - k) + (h * m.y - sy) * k
    } else { s.panX = m.from[1] * (1 - k); s.panY = m.from[2] * (1 - k) }
    if (x === 1 && performance.now() - m.start > m.ms + (m.p && m.ms ? 250 : 0)) this.land()
  }
  private land() {
    const m = this.trip, s = this.scene
    this.trip = null
    // The way home always ends at home, also when the page is redrawn before it got there.
    if (m && !m.p) { s.zoom = 1; s.panX = s.panY = 0 }
    m?.done()
  }
  /** Turns the short way round, or with `far` the long one, but never more than three quarters. */
  private go(p: P | null, zoom: number, x: number, y: number, ms: number, far = false) {
    const s = this.scene, TURN = Math.PI * 2, from = [s.zoom, s.panX, s.panY]
    this.land()
    let turn = 0
    if (p) {
      // The angle at which the star is right in front.
      turn = (((Math.atan2(p.at[0], p.at[2]) - s.yaw) % TURN) + TURN) % TURN
      if (turn > Math.PI !== far) turn -= TURN
      turn = Math.max(-TURN * 0.75, Math.min(TURN * 0.75, turn))
      if (this.still) turn = 0
    }
    this.held = !!p
    return new Promise<void>((done) => { this.trip = { p, zoom, x, y, start: performance.now(), ms: this.still ? 0 : ms, from, yaw: s.yaw, turn, done } })
  }
  /** Flies to a note and lands on it. */
  async to(f: TFile) {
    const p = this.scene.find(f.path)
    if (!p) return
    this.scene.focus = -1
    this.scene.glow = new Set([f.path])
    // Chosen from the answers, the galaxy has already turned to it.
    // Close up, a long turn would only be a blur.
    const near = this.near
    this.host?.removeClass('near')
    await (this.held || near ? this.go(p, 4, 0.5, 0.5, 1300) : this.go(p, 4, 0.5, 0.5, 2700, true))
  }
  /** Turns to a subject, or to several notes that shine. */
  look(subject: string | null, files: TFile[]) {
    this.host?.removeClass('near')
    this.scene.glow = new Set(files.map((f) => f.path))
    const p = (subject && this.scene.hub(subject)) || (files[0] && this.scene.find(files[0].path))
    // Beside the answer, or below it where there is no room.
    const wide = this.canvas.clientWidth > 900
    if (p) void this.go(p, subject ? 1.9 : 1.4, wide ? 0.75 : 0.5, wide ? 0.5 : 0.75, 1300)
  }
  home() {
    if (!this.held && !this.scene.glow) return
    this.scene.glow = null
    void this.go(null, 1, 0.5, 0.5, 900)
  }
}

/** All shapes as small pictures. A tap takes one, and every open view follows by itself. */
export function shapePicker(host: HTMLElement, plugin: BrainPlugin) {
  const o = plugin.settings.universe, grid = host.createDiv('brain-shapes'), files = notesOf(plugin.app).slice(0, 300)
  for (const s of Object.keys(SHAPES) as Shape[]) {
    const b = grid.createEl('button', { cls: s === o.shape ? 'on' : '' }), c = b.createEl('canvas')
    b.createSpan({ text: SHAPES[s][0] })
    const sc = new Scene()
    sc.build(files, [], s, 700, (f) => plugin.pdf.pages(f))
    sc.face(s)
    requestAnimationFrame(() => { const { g, w, h } = fitCanvas(c); sc.draw(g, w, h, { bright: 1.3, size: 0.45, names: false }, 1) })
    b.onclick = () => {
      o.shape = s
      void plugin.saveSettings()
      grid.findAll('button').forEach((x) => x.toggleClass('on', x === b))
    }
  }
}

export class UniverseView extends ItemView {
  private scene = new Scene()
  private canvas!: HTMLCanvasElement
  private panel!: HTMLElement
  private info!: HTMLElement
  private raf = 0
  private spin = true
  private growing = 0
  private last = 0
  /** The notes changed; the scene is rebuilt as soon as it is visible. */
  private stale = false
  navigation = true

  constructor(leaf: WorkspaceLeaf, private plugin: BrainPlugin) { super(leaf) }
  getViewType() { return VIEW_UNIVERSE }
  getDisplayText() { return 'Universum' }
  getIcon() { return 'orbit' }
  private get o() { return this.plugin.settings.universe }

  async onOpen() {
    const el = this.contentEl
    el.empty()
    el.addClass('brain-app', 'brain-universe')
    this.canvas = noSwipe(el.createEl('canvas')) as HTMLCanvasElement
    const top = el.createDiv('brain-uni-top')
    const b = (t: string, fn: (b: HTMLButtonElement) => void) => { const x = top.createEl('button', { cls: 'brain-btn', text: t }); x.onclick = () => fn(x) }
    b('Anpassen', () => { this.panel.toggleClass('open', !this.panel.hasClass('open')); this.renderPanel() }) // the pictures need a size to be drawn
    b('Drehung anhalten', (x) => { this.spin = !this.spin; x.setText(this.spin ? 'Drehung anhalten' : 'Drehung starten') })
    b('Ansicht zurücksetzen', () => { this.scene.face(this.o.shape) })
    this.info = el.createDiv('brain-uni-info')
    this.panel = noSwipe(el.createDiv('brain-uni-panel'))
    this.renderPanel()
    this.touch()
    this.scene.face(this.o.shape)
    this.rebuild()
    void this.plugin.pdf.ready().then(() => { this.stale = true })
    this.registerDomEvent(window, 'brain-light' as keyof WindowEventMap, () => this.renderPanel())
    const again = debounce(() => { this.stale = true }, 1500, true)
    this.registerEvent(this.app.metadataCache.on('resolved', again))
    this.registerEvent(this.app.vault.on('create', again))
    this.registerEvent(this.app.vault.on('delete', again))
    this.registerEvent(this.app.vault.on('rename', again))
    const loop = (t: number) => {
      this.raf = requestAnimationFrame(loop)
      if (!this.canvas.isShown() || !this.canvas.clientWidth) { this.last = t; return } // hidden tab: save battery
      if (this.scene.shape !== this.o.shape) { this.scene.face(this.o.shape); this.stale = true; this.renderPanel() }
      if (this.stale) this.rebuild()
      const dt = Math.min(0.05, (t - this.last) / 1000)
      this.last = t
      if (this.spin) this.scene.yaw += dt * 0.12 * this.o.speed
      if (this.growing) {
        this.scene.grow = Math.min(1, this.scene.grow + dt / 9)
        if (this.scene.grow >= 1) this.growing = 0
      }
      const { g, w, h } = fitCanvas(this.canvas)
      const inset = w > 700 && this.panel.hasClass('open') ? this.panel.offsetWidth : 0
      this.scene.inset += (inset - this.scene.inset) * 0.12
      this.scene.draw(g, w, h, this.o)
    }
    this.raf = requestAnimationFrame(loop)
  }
  async onClose() { cancelAnimationFrame(this.raf) }

  private rebuild() {
    this.stale = false
    this.scene.build(notesOf(this.app), links(this.app), this.o.shape, 2600, (f) => this.plugin.pdf.pages(f))
    const [n, l] = this.scene.counts()
    this.info.setText(`${n} Notizen, ${l} Verbindungen. Ziehen dreht, zwei Finger zoomen und verschieben, Tippen öffnet.`)
  }
  private renderPanel() {
    const p = this.panel, o = this.o
    p.empty()
    const head = p.createDiv('brain-row')
    head.createEl('h3', { text: 'Anpassen' })
    const x = head.createEl('button', { cls: 'brain-tool', attr: { 'aria-label': 'Schließen' } })
    setIcon(x, 'x')
    x.onclick = () => p.removeClass('open')
    p.createDiv({ cls: 'brain-label', text: 'Form' })
    p.createDiv({ cls: 'brain-dim', text: SHAPES[o.shape][1] })
    shapePicker(p, this.plugin)
    p.createDiv({ cls: 'brain-label', text: 'Darstellung' })
    const slider = (name: string, key: 'bright' | 'size' | 'speed', max: number) => {
      const row = p.createDiv('brain-row')
      row.createSpan({ text: name })
      const val = row.createSpan({ cls: 'brain-dim', text: `${o[key].toFixed(1)}×` })
      const i = p.createEl('input', { type: 'range', attr: { min: '0.2', max: String(max), step: '0.1', value: String(o[key]), 'aria-label': name } })
      i.oninput = () => { o[key] = Number(i.value); val.setText(`${o[key].toFixed(1)}×`) }
      i.onchange = () => void this.plugin.saveSettings()
    }
    slider('Helligkeit', 'bright', 2.5)
    slider('Sterngröße', 'size', 3)
    slider('Drehgeschwindigkeit', 'speed', 4)
    const lab = p.createEl('label', 'brain-check')
    const cb = lab.createEl('input', { type: 'checkbox' })
    cb.checked = o.names
    cb.onchange = () => { o.names = cb.checked; void this.plugin.saveSettings() }
    lab.appendText('Namen anzeigen')
    const play = p.createEl('button', { cls: 'brain-btn wide', text: 'Wachstum abspielen' })
    play.onclick = () => { this.scene.grow = 0; this.growing = 1 }
  }

  private touch() {
    const c = this.canvas, s = this.scene
    const ps = new Map<number, { x: number; y: number }>()
    let moved = 0
    for (const t of ['touchstart', 'touchmove', 'touchend'] as const) c.addEventListener(t, (e) => { e.stopPropagation(); e.preventDefault() }, { passive: false })
    c.addEventListener('pointerdown', (e) => {
      if (!ps.size) moved = 0
      ps.set(e.pointerId, { x: e.clientX, y: e.clientY })
      try { c.setPointerCapture(e.pointerId) } catch { /* already released */ }
    })
    c.addEventListener('pointermove', (e) => {
      const p = ps.get(e.pointerId)
      if (!p) return
      const dx = e.clientX - p.x, dy = e.clientY - p.y
      moved += Math.abs(dx) + Math.abs(dy)
      if (ps.size === 2) {
        const o = [...ps].find(([id]) => id !== e.pointerId)![1]
        s.zoom = clamp((s.zoom * Math.hypot(e.clientX - o.x, e.clientY - o.y)) / Math.max(1, Math.hypot(p.x - o.x, p.y - o.y)))
        s.panX += dx / 2
        s.panY += dy / 2
      } else if (e.buttons & 2) { s.panX += dx; s.panY += dy } else {
        s.yaw -= dx * 0.006
        s.pitch = Math.max(-1.5, Math.min(1.5, s.pitch + dy * 0.006))
      }
      p.x = e.clientX
      p.y = e.clientY
    })
    const clamp = (z: number) => Math.max(0.4, Math.min(7, z))
    c.addEventListener('pointerup', (e) => {
      const tap = ps.size === 1 && moved < 8 && e.button !== 2
      ps.delete(e.pointerId)
      if (!tap) return
      const r = c.getBoundingClientRect()
      const hit = s.hit(e.clientX - r.left, e.clientY - r.top)
      if (hit?.file) void this.plugin.openFile(hit.file)
      else s.focus = hit && s.focus !== hit.f ? hit.f : -1
    })
    c.addEventListener('pointercancel', (e) => ps.delete(e.pointerId))
    c.addEventListener('contextmenu', (e) => e.preventDefault())
    c.addEventListener('wheel', (e) => { e.preventDefault(); s.zoom = clamp(s.zoom * Math.exp(-e.deltaY * 0.0015)) }, { passive: false })
  }
}
