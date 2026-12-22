import { ItemView, TFile, WorkspaceLeaf, debounce, setIcon } from 'obsidian'
import { hash, links, noSwipe, notesOf, topFolder } from './data'
import type BrainPlugin from './main'

export const VIEW_UNIVERSE = 'brain-universe'

export const SHAPES = {
  universum: ['Universum', 'Die Ordner liegen in vier Spiralarmen.'],
  gehirn: ['Gehirn', 'Jeder Ordner ist eine Hirnregion.'],
  planet: ['Planet', 'Jeder Ordner ist ein Kontinent.'],
  zeitspirale: ['Zeitspirale', 'Alte Notizen unten, neue oben.'],
  zellen: ['Zellen', 'Jeder Ordner ist eine Zelle.'],
  umlaufbahnen: ['Umlaufbahnen', 'Jeder Ordner kreist auf seiner eigenen Bahn.'],
} as const
export type Shape = keyof typeof SHAPES
export interface UniverseSettings { shape: Shape; bright: number; size: number; speed: number; names: boolean }

type V3 = [number, number, number]
const TAU = Math.PI * 2
const GOLD = Math.PI * (3 - Math.sqrt(5))
export const hue = (f: number) => (f * 137.5 + 190) % 360

/** Small seeded generator so every note keeps its place between visits. */
function rng(seed: string) {
  let a = parseInt(hash(seed), 36) | 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const sphereDir = (i: number, n: number): V3 => {
  const y = n < 2 ? 0.4 : 1 - (2 * (i + 0.5)) / n
  const r = Math.sqrt(1 - y * y)
  return [Math.cos(i * GOLD) * r, y, Math.sin(i * GOLD) * r]
}
const nearest = (d: V3, F: number) => {
  let best = 0, bd = -2
  for (let i = 0; i < F; i++) {
    const h = sphereDir(i, F)
    const dot = d[0] * h[0] + d[1] * h[1] + d[2] * h[2]
    if (dot > bd) { bd = dot; best = i }
  }
  return best
}
/** A random direction inside the patch of folder f. */
function patchDir(f: number, F: number, r: () => number): V3 {
  let d: V3 = sphereDir(f, F)
  for (let k = 0; k < 80; k++) {
    const y = r() * 2 - 1, a = r() * TAU, q = Math.sqrt(1 - y * y)
    const c: V3 = [Math.cos(a) * q, y, Math.sin(a) * q]
    if (nearest(c, F) === f) { d = c; break }
  }
  return d
}
const fold = ([x, y, z]: V3) => Math.abs(Math.sin(6 * y + 2.6 * Math.sin(4 * z) + 1.6 * Math.sin(5 * x)))
function brain(d: V3): V3 {
  const [x, y, z] = d
  const r = 0.88 + 0.12 * fold(d)
  const side = x < 0 ? -1 : 1
  return [x * 0.68 * r + side * 0.07, (y < 0 ? y * 0.5 : y * 0.76) * r + 0.1, z * r * 1.02]
}

/** Where something of folder f (of F) goes. u: place within the folder, g: age rank 0 to 1. */
export function place(shape: Shape, f: number, F: number, u: number, g: number, r: () => number): V3 {
  const j = (s: number) => (r() + r() + r() - 1.5) * s
  switch (shape) {
    case 'universum': {
      if (r() < 0.1) { const a = r() * TAU, q = r() * r() * 0.24; return [Math.cos(a) * q, j(0.12), Math.sin(a) * q] } // bright core
      const { rad, a } = arm(f, F, u)
      return [Math.cos(a) * rad + j(0.075), j(0.1 * (1.25 - rad)), Math.sin(a) * rad + j(0.075)]
    }
    case 'gehirn': {
      if (r() < 0.09) { const d = patchDir(0, 1, r); return [d[0] * 0.38, d[1] * 0.2 - 0.42, d[2] * 0.26 - 0.62] } // cerebellum
      let d = patchDir(f, F, r)
      for (let k = 0; k < 6 && fold(d) < 0.55; k++) d = patchDir(f, F, r) // keep the furrows dark
      return brain(d)
    }
    case 'planet': {
      const d = patchDir(f, F, r)
      const k = 0.92 + r() * 0.02
      return [d[0] * k, d[1] * k, d[2] * k]
    }
    case 'zeitspirale': {
      const a = g * TAU * 6
      const rad = 0.85 * (1 - g * 0.88)
      return [Math.cos(a) * rad + j(0.05), g * 1.8 - 0.85 + j(0.05), Math.sin(a) * rad + j(0.05)]
    }
    case 'zellen': {
      const c = cell(f, F)
      const a = r() * TAU, q = Math.sqrt(r()) * 0.82 * c.s
      const rim = r() < 0.45
      return [c.x + Math.cos(a) * (rim ? c.s * 0.86 : q), (rim ? 0 : 0.35 * c.s * Math.sqrt(1 - Math.min(1, q / c.s) ** 2) * (r() < 0.5 ? -1 : 1)), c.z + Math.sin(a) * (rim ? c.s * 0.86 : q)]
    }
    case 'umlaufbahnen': {
      const rad = 0.2 + (0.95 * (f + 0.5)) / F
      return orbit(f, rad + j(0.012), u * TAU + f * GOLD)
    }
  }
}
/** Four spiral arms; the folders share them, one behind the other. */
function arm(f: number, F: number, u: number) {
  const n = Math.min(4, F), rows = Math.ceil(F / n)
  const rad = 0.17 + 0.93 * ((Math.floor(f / n) + u) / rows)
  return { rad, a: ((f % n) / n) * TAU + rad * 4.2 }
}
function orbit(f: number, rad: number, a: number): V3 {
  const tilt = 0.1 + 0.32 * (((f * 0.618) % 1) - 0.3), dir = f * GOLD
  const x = Math.cos(a) * rad, z = Math.sin(a) * rad
  return [x, (x * Math.cos(dir) + z * Math.sin(dir)) * tilt, z]
}
function cell(f: number, F: number) {
  const cols = Math.ceil(Math.sqrt(F)), rows = Math.ceil(F / cols), s = 1 / Math.max(cols, rows)
  const row = Math.floor(f / cols)
  return { x: ((f % cols) - (cols - 1) / 2 + (row % 2 ? 0.25 : -0.25)) * 2 * s, z: (row - (rows - 1) / 2) * 1.8 * s, s }
}
function hub(shape: Shape, f: number, F: number): V3 {
  switch (shape) {
    case 'universum': { const { rad, a } = arm(f, F, 0.5); return [Math.cos(a) * rad, 0.09, Math.sin(a) * rad] }
    case 'gehirn': { const p = brain(sphereDir(f, F)); return [p[0] * 1.14, p[1] * 1.14, p[2] * 1.14] }
    case 'planet': { const p = sphereDir(f, F); return [p[0] * 1.08, p[1] * 1.08, p[2] * 1.08] }
    case 'zeitspirale': { const g = (f + 0.5) / F; return [Math.cos(f * GOLD) * (1.02 - g * 0.6), g * 1.8 - 0.85, Math.sin(f * GOLD) * (1.02 - g * 0.6)] }
    case 'zellen': { const c = cell(f, F); return [c.x, c.s * 0.45, c.z] }
    case 'umlaufbahnen': return orbit(f, 0.2 + (0.95 * (f + 0.5)) / F, f * GOLD)
  }
}

interface P { f: number; to: V3; at: V3; r: number; born: number; kind: 'dust' | 'note' | 'hub'; name: string; file?: TFile; sx: number; sy: number; sz: number }

/** The scene itself, shared by the full view and the small previews. */
export class Scene {
  pts: P[] = []
  private edges: [P, P][] = []
  private folders: string[] = []
  private sprites = new Map<number, HTMLCanvasElement>()
  yaw = 0.5
  pitch = 0.42
  zoom = 1
  panX = 0
  panY = 0
  focus = -1
  /** Width covered by the settings panel, so the scene can sit beside it. */
  inset = 0
  /** 0 to 1 while the growth is playing, otherwise 1. */
  grow = 1

  build(files: TFile[], pairs: [string, string][], shape: Shape, dust: number) {
    const old = new Map(this.pts.filter((p) => p.kind !== 'dust').map((p) => [p.kind + (p.file?.path ?? p.name), p.at]))
    const oldDust = this.pts.filter((p) => p.kind === 'dust')
    const by = new Map<string, TFile[]>()
    for (const f of files) by.set(topFolder(f), [...(by.get(topFolder(f)) ?? []), f])
    this.folders = [...by.keys()].sort((a, b) => a.localeCompare(b))
    if (!this.folders.length) this.folders = ['Noch leer']
    const F = this.folders.length
    const age = new Map([...files].sort((a, b) => a.stat.ctime - b.stat.ctime).map((f, i, all) => [f.path, all.length < 2 ? 0.5 : i / (all.length - 1)]))
    const pts: P[] = []
    const mk = (p: Omit<P, 'at' | 'sx' | 'sy' | 'sz'>, from?: V3) => pts.push({ ...p, at: [...(from ?? p.to)] as V3, sx: 0, sy: 0, sz: 0 })
    const r = rng(shape)
    for (let i = 0; i < dust; i++) {
      const f = i % F, g = r()
      mk({ f, to: place(shape, f, F, r(), g, r), r: 0.35 + r() * 0.75, born: g, kind: 'dust', name: '' }, oldDust[i]?.at)
    }
    const deg = new Map<string, number>()
    for (const [a, b] of pairs) { deg.set(a, (deg.get(a) ?? 0) + 1); deg.set(b, (deg.get(b) ?? 0) + 1) }
    this.folders.forEach((name, f) => {
      const list = by.get(name) ?? []
      list.forEach((file, i) => {
        const g = age.get(file.path)!
        mk({ f, to: place(shape, f, F, (i + 0.5) / list.length, g, rng(file.path)), r: 2 + Math.min(3, Math.sqrt(deg.get(file.path) ?? 0)), born: g, kind: 'note', name: file.basename, file }, old.get('note' + file.path))
      })
      mk({ f, to: hub(shape, f, F), r: 2.2, born: Math.min(1, ...list.map((x) => age.get(x.path)!)), kind: 'hub', name }, old.get('hub' + name))
    })
    this.pts = pts
    const idx = new Map(pts.filter((p) => p.file).map((p) => [p.file!.path, p]))
    this.edges = pairs.flatMap(([a, b]) => (idx.has(a) && idx.has(b) ? [[idx.get(a)!, idx.get(b)!] as [P, P]] : [])).slice(0, 2500)
  }

  private sprite(f: number) {
    let c = this.sprites.get(f)
    if (!c) {
      c = document.createElement('canvas')
      c.width = c.height = 32
      const g = c.getContext('2d')!
      const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16)
      const h = hue(f)
      grad.addColorStop(0, '#fff')
      grad.addColorStop(0.18, `hsl(${h} 95% 74%)`)
      grad.addColorStop(0.45, `hsl(${h} 90% 55% / .28)`)
      grad.addColorStop(1, `hsl(${h} 90% 50% / 0)`)
      g.fillStyle = grad
      g.fillRect(0, 0, 32, 32)
      this.sprites.set(f, c)
    }
    return c
  }

  draw(g: CanvasRenderingContext2D, w: number, h: number, o: { bright: number; size: number; names: boolean }, ease = 0.09) {
    const vw = w - this.inset
    const R = Math.min(vw * 0.4, h * 0.42) * this.zoom
    const [cy, sy, cp, sp] = [Math.cos(this.yaw), Math.sin(this.yaw), Math.cos(this.pitch), Math.sin(this.pitch)]
    g.clearRect(0, 0, w, h)
    const live = (p: P) => p.born <= this.grow
    for (const p of this.pts) {
      const a = p.at, t = p.to
      a[0] += (t[0] - a[0]) * ease; a[1] += (t[1] - a[1]) * ease; a[2] += (t[2] - a[2]) * ease
      const x = a[0] * cy - a[2] * sy, z = a[0] * sy + a[2] * cy
      const y = a[1] * cp - z * sp
      p.sz = a[1] * sp + z * cp // towards the viewer
      const k = 3.4 / (3.4 - p.sz)
      p.sx = vw / 2 + this.panX + x * R * k
      p.sy = h / 2 + this.panY - y * R * k
    }
    g.globalCompositeOperation = 'lighter'
    if (this.edges.length) {
      g.strokeStyle = `rgba(130,190,255,${0.13 * o.bright})`
      g.lineWidth = 0.6
      g.beginPath()
      for (const [a, b] of this.edges) if (live(a) && live(b) && (this.focus < 0 || a.f === this.focus || b.f === this.focus)) { g.moveTo(a.sx, a.sy); g.lineTo(b.sx, b.sy) }
      g.stroke()
    }
    const unit = Math.max(0.55, Math.min(1.6, R / 330)) * o.size
    for (const p of this.pts) {
      if (!live(p)) continue
      const depth = 0.55 + 0.45 * Math.max(-1, Math.min(1, p.sz))
      const s = p.r * unit * (3.4 / (3.4 - p.sz)) * (p.kind === 'dust' ? 3.2 : 4.6)
      g.globalAlpha = Math.min(1, depth * o.bright * (p.kind === 'dust' ? 0.75 : 1)) * (this.focus >= 0 && p.f !== this.focus ? 0.12 : 1)
      g.drawImage(this.sprite(p.f), p.sx - s, p.sy - s, s * 2, s * 2)
    }
    g.globalCompositeOperation = 'source-over'
    if (o.names) this.labels(g, live)
    g.globalAlpha = 1
  }

  /** Folder names always win; note names fill the gaps that are left. */
  private labels(g: CanvasRenderingContext2D, live: (p: P) => boolean) {
    const taken: [number, number, number, number][] = []
    const put = (p: P, font: string, color: string, dy: number) => {
      g.font = font
      const text = p.name.length > 26 ? `${p.name.slice(0, 25)}…` : p.name
      const tw = g.measureText(text).width
      const box: [number, number, number, number] = [p.sx - tw / 2 - 4, p.sy + dy - 13, p.sx + tw / 2 + 4, p.sy + dy + 5]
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
      put(p, '600 15px "DIN Alternate", "Avenir Next", system-ui, sans-serif', '#fff', -11)
    }
    let n = 0
    const max = this.focus >= 0 ? 60 : Math.min(70, 14 * this.zoom * this.zoom)
    for (const p of front) if (p.kind === 'note' && n < max && p.sz > -0.2) {
      g.globalAlpha = Math.max(0.3, 0.55 + p.sz * 0.35)
      if (put(p, '12px "DIN Alternate", "Avenir Next", system-ui, sans-serif', `hsl(${hue(p.f)} 70% 82%)`, 17)) n++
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
    const [yaw, pitch] = { universum: [0.4, 0.85], gehirn: [1.15, 0.2], planet: [0.5, 0.3], zeitspirale: [0.5, 0.25], zellen: [0.2, 0.8], umlaufbahnen: [0.5, 0.42] }[shape]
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
    b('Anpassen', () => this.panel.toggleClass('open', !this.panel.hasClass('open')))
    b('Drehung anhalten', (x) => { this.spin = !this.spin; x.setText(this.spin ? 'Drehung anhalten' : 'Drehung starten') })
    b('Ansicht zurücksetzen', () => { this.scene.face(this.o.shape) })
    this.info = el.createDiv('brain-uni-info')
    this.panel = noSwipe(el.createDiv('brain-uni-panel'))
    this.renderPanel()
    this.touch()
    this.scene.face(this.o.shape)
    this.rebuild()
    const again = debounce(() => { this.stale = true }, 1500, true)
    this.registerEvent(this.app.metadataCache.on('resolved', again))
    this.registerEvent(this.app.vault.on('create', again))
    this.registerEvent(this.app.vault.on('delete', again))
    this.registerEvent(this.app.vault.on('rename', again))
    const loop = (t: number) => {
      this.raf = requestAnimationFrame(loop)
      if (!this.canvas.isShown() || !this.canvas.clientWidth) { this.last = t; return } // hidden tab: save battery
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
    this.scene.build(notesOf(this.app), links(this.app), this.o.shape, 2600)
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
    const grid = p.createDiv('brain-shapes')
    for (const s of Object.keys(SHAPES) as Shape[]) {
      const b = grid.createEl('button', { cls: s === o.shape ? 'on' : '' })
      const c = b.createEl('canvas')
      b.createSpan({ text: SHAPES[s][0] })
      const sc = new Scene()
      sc.build(notesOf(this.app).slice(0, 300), [], s, 900)
      sc.face(s)
      requestAnimationFrame(() => { const { g, w, h } = fitCanvas(c); sc.draw(g, w, h, { bright: 1.3, size: 0.45, names: false }, 1) })
      b.onclick = () => { o.shape = s; void this.plugin.saveSettings(); this.scene.face(s); this.renderPanel(); this.rebuild() }
    }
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
