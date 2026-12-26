import { ItemView, TFile, WorkspaceLeaf, debounce, setIcon } from 'obsidian'
import { light } from './light'
import { links, noSwipe, notesOf, foldersOf, topFolder } from './data'
import type BrainPlugin from './main'
import { FACE, FIT, Layout, SHAPES, Shape, V3, along, layout, paint, rng } from './shapes'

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
      const at = (p: number, s: number, l: number, a = 1) => grad.addColorStop(p, paint(f, s, l, a))
      if (light.night) { grad.addColorStop(0, '#fff8e6'); at(0.17, 50, 72); at(0.42, 40, 54, 0.24); at(1, 40, 50, 0) }
      else { at(0, 34, 38); at(0.26, 34, 42, 0.95); at(0.36, 32, 54, 0.2); at(0.6, 30, 60, 0.08); at(1, 30, 64, 0) }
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
    for (const p of this.pts) {
      if (!live(p)) continue
      const depth = 0.55 + 0.45 * Math.max(-1, Math.min(1, p.sz))
      const s = p.r * unit * (3.4 / (3.4 - p.sz)) * (p.kind === 'dust' ? 3.2 : 4.6)
      g.globalAlpha = Math.min(1, depth * o.bright * (p.kind === 'dust' ? (light.night ? 0.75 : 0.5) : 1)) * (this.focus >= 0 && p.f !== this.focus ? 0.12 : 1) * (this.glow && !this.glow.has(p.file?.path ?? '') ? 0.45 : 1)
      g.drawImage(this.sprite(p.f), p.sx - s, p.sy - s, s * 2, s * 2)
    }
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
        g.strokeStyle = light.night ? paint(l.f, 34, 60) : paint(l.f, 28, 42)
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
  private rings(g: CanvasRenderingContext2D, taken: Box[]) {
    g.textAlign = 'center'
    g.globalAlpha = 1
    for (const p of this.pts) if (p.file && this.glow!.has(p.file.path)) {
      g.strokeStyle = light.night ? paint(p.f, 56, 74) : paint(p.f, 36, 36)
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
      if (put(p, '14px "Brain Sans", "Avenir Next", sans-serif', light.night ? paint(p.f, 40, 82) : paint(p.f, 36, 27), 17)) n++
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
