import { App, FuzzySuggestModal, Menu, Notice, TFile, TextFileView, WorkspaceLeaf, debounce, setIcon } from 'obsidian'
import { INK_EXT, chooseFiles, ensureFolder, filesOf, freePath, hash, iso, noSwipe, sourceOf } from './data'
import { ClaudeError, getKey, transcribe } from './claude'
import { openPdf, pdfPage, pdfPart } from './pdf'
import { PdfModal } from './export'
import { TaskModal } from './form'
import { dayOf, file as fileNote, inkFiles, nameFor, subjectOf, tint, topicOf } from './lessons'
import { Shape, distToSeg, outline, pulled, rub, shapeOf } from './geometry'
import { PagesModal } from './pages'
import { FONT, LINE, drawTexts, heightOf, placed } from './text'
import { Doc, Page, Paper, Stroke, Text, W, penWidth, read, used, write } from './strokes'
import type BrainPlugin from './main'

export const VIEW_INK = 'brain-ink'

/** The height of an A4 page. */
const A4 = 1414
const COLORS = ['#1b2430', '#1f6feb', '#d92d20', '#12925a', '#b4540a', '#8b3fd9']
const MARKERS = ['#ffd60a', '#5df2a0', '#ff8fc7', '#6fd3ff']
const MORE = ['#0d9488', '#db2777', '#eab308', '#6b7280', '#7c4a21', '#4ade80']
interface Pen { c: string; w: number }
/** The pens someone put together, and how the other tools are set. */
export interface InkSettings {
  pen: Pen[]; marker: Pen[]
  at: { pen: number; marker: number }
  /** The eraser takes whole strokes; how far it reaches. */
  whole: boolean; rub: number
  /** Holding the pen still at the end makes a clean shape. */
  shapes: boolean
  text: { c: string; z: number; b: boolean }
}
export const inkDefaults = (): InkSettings => ({
  pen: [{ c: COLORS[0], w: 4 }, { c: COLORS[1], w: 4 }, { c: COLORS[2], w: 4 }, { c: COLORS[3], w: 4 }, { c: COLORS[0], w: 2.5 }],
  marker: MARKERS.map((c) => ({ c, w: 26 })),
  at: { pen: 0, marker: 0 }, whole: false, rub: 14, shapes: true, text: { c: COLORS[0], z: 28, b: false },
})
const MOST_PENS = 7
/** How long the pen has to rest until a shape snaps, in ms. */
const HOLD = 280
const newPage = (): Page => ({ h: A4, s: [] })
const emptyDoc = (): Doc => ({ v: 1, paper: 'liniert', dark: false, pages: [newPage()] })

/** iPads run out of canvas memory with anything much larger. */
const MAX_PIXELS = 11e6

const stylusIn = (list: TouchList) => Array.from(list).some((t) => (t as Touch & { touchType?: string }).touchType === 'stylus')

/** Dark ink would vanish on dark paper, so black is shown as white there. */
const inkColor = (c: string, dark: boolean) => (dark && c === COLORS[0] ? '#f1f5f9' : c)

function drawStroke(g: CanvasRenderingContext2D, s: Stroke, dark: boolean) {
  const p = s.p
  g.strokeStyle = g.fillStyle = inkColor(s.c, dark)
  g.lineCap = g.lineJoin = 'round'
  if (s.t === 'marker') {
    g.save()
    g.globalAlpha = 0.38
    g.lineWidth = s.w
    g.beginPath()
    g.moveTo(p[0], p[1])
    for (let i = 3; i < p.length; i += 3) g.lineTo(p[i], p[i + 1])
    if (p.length === 3) g.lineTo(p[0] + 0.1, p[1])
    g.stroke()
    g.restore()
    return
  }
  if (p.length === 3) {
    g.beginPath()
    g.arc(p[0], p[1], (s.w * (0.4 + p[2])) / 2, 0, 7)
    g.fill()
    return
  }
  segments(g, s, 3)
}
/**
 * Draws from point number `from` (an index into p) to the end, as smooth curves through the midpoints.
 * The width follows the pressure; neighbours of the same width share one path, which keeps full pages fast.
 */
function segments(g: CanvasRenderingContext2D, s: Stroke, from: number) {
  const p = s.p
  let width = 0
  for (let i = from; i < p.length; i += 3) {
    const [x0, y0, x1, y1] = [p[i - 3], p[i - 2], p[i], p[i + 1]]
    const w = s.t === 'marker' ? s.w : penWidth(s, (p[i - 1] + p[i + 2]) / 2)
    if (w !== width) {
      if (width) g.stroke()
      g.lineWidth = width = w
      g.beginPath()
      g.moveTo(i >= 6 ? (p[i - 6] + x0) / 2 : x0, i >= 6 ? (p[i - 5] + y0) / 2 : y0)
    }
    const last = i + 3 >= p.length
    g.quadraticCurveTo(x0, y0, last ? x1 : (x0 + x1) / 2, last ? y1 : (y0 + y1) / 2)
  }
  if (width) g.stroke()
}

function drawPaper(g: CanvasRenderingContext2D, paper: Paper, h: number, dark: boolean) {
  g.fillStyle = dark ? '#10151f' : '#fdfdfb'
  g.fillRect(0, 0, W, h)
  g.strokeStyle = g.fillStyle = dark ? 'rgba(130,170,220,.2)' : 'rgba(70,110,170,.24)'
  g.lineWidth = 1
  const step = paper === 'liniert' ? 40 : 25
  g.beginPath()
  if (paper === 'punkte') {
    for (let y = step; y < h; y += step) for (let x = step; x < W; x += step) g.rect(x - 1, y - 1, 2, 2)
    g.fill()
  } else if (paper !== 'leer') {
    for (let y = paper === 'liniert' ? 120 : step; y < h; y += step) { g.moveTo(0, y); g.lineTo(W, y) }
    if (paper === 'kariert') for (let x = step; x < W; x += step) { g.moveTo(x, 0); g.lineTo(x, h) }
    g.stroke()
  }
}

const hits = (s: Stroke, x: number, y: number, r: number) => {
  const p = s.p
  if (p.length === 3) return Math.hypot(p[0] - x, p[1] - y) < r + s.w / 2
  for (let i = 3; i < p.length; i += 3) if (distToSeg(x, y, p[i - 3], p[i - 2], p[i], p[i + 1]) < r + s.w / 2) return true
  return false
}

/** Whether a stroke lies in the loop: most of its points have to. */
function inside(s: Stroke, loop: number[][]) {
  let n = 0
  for (let i = 0; i < s.p.length; i += 3) {
    const [x, y] = [s.p[i], s.p[i + 1]]
    let odd = false
    for (let a = 0, b = loop.length - 1; a < loop.length; b = a++) {
      const [ax, ay] = loop[a], [bx, by] = loop[b]
      if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) odd = !odd
    }
    if (odd) n++
  }
  return n * 3 > s.p.length * 0.6
}
interface Box { x: number; y: number; x2: number; y2: number }
function boxOf(list: Stroke[]): Box {
  const b = { x: Infinity, y: Infinity, x2: -Infinity, y2: -Infinity }
  for (const s of list) for (let i = 0; i < s.p.length; i += 3) {
    b.x = Math.min(b.x, s.p[i]); b.x2 = Math.max(b.x2, s.p[i])
    b.y = Math.min(b.y, s.p[i + 1]); b.y2 = Math.max(b.y2, s.p[i + 1])
  }
  return b
}
/** Moves by dx and dy after growing k times around x and y. Strokes never change, so these are new ones. */
const shifted = (list: Stroke[], dx: number, dy: number, k = 1, x = 0, y = 0) =>
  list.map((s): Stroke => ({ t: s.t, c: s.c, w: s.w * k, p: s.p.map((v, i) => (i % 3 === 2 ? v : Math.round((i % 3 ? y + (v - y) * k + dy : x + (v - x) * k + dx) * 10) / 10)) }))
/** What was copied with the lasso. It can go into any note. */
let clip: Stroke[] = []

/** How far around its tip a tap of the lasso reaches, in page units. */
const RUB = 14
/** The space between the lasso's frame and the strokes in it. */
const PAD = 12

/** A part of a page: k pixels per unit, starting at x and y. */
interface Part { k: number; x: number; y: number; w: number; h: number }
/** Zoomed in, a whole page would need far too much memory. This canvas lies over it and only covers what is on screen. */
interface Sharp extends Part { c: HTMLCanvasElement; bg: CanvasImageSource | null }

const ready = (g: CanvasRenderingContext2D, k: number, x = 0, y = 0) => {
  g.setTransform(k, 0, 0, k, -x * k, -y * k)
  g.lineCap = g.lineJoin = 'round'
}

/** A small picture of the first page with something on it. */
export async function preview(app: App, f: TFile, c: HTMLCanvasElement) {
  try {
    const data = await app.vault.cachedRead(f)
    const doc = data.trim() ? read(data) : emptyDoc()
    const page = doc.pages.find(used) ?? doc.pages[0]
    c.width = 176
    c.height = 220
    const g = c.getContext('2d')!
    const dark = doc.dark && !page.bg
    // The upper part of the page is enough, and starts where the writing does.
    const top = Math.max(0, Math.min(page.h - 1250, page.s.reduce((m, s) => { for (let i = 1; i < s.p.length; i += 3) m = Math.min(m, s.p[i]); return m }, Math.min(Infinity, ...(page.x ?? []).map((t) => t.y))) - 60))
    ready(g, c.width / W, 0, Number.isFinite(top) ? top : 0)
    drawPaper(g, 'leer', page.h, dark)
    drawTexts(g, page.x, (x) => inkColor(x, dark))
    // Thicker than on the page, otherwise the lines would be too thin to see at this size.
    for (const s of page.s) drawStroke(g, s.t === 'pen' ? { ...s, w: s.w * 2 } : s, dark)
  } catch { /* not readable, then there is no picture */ }
}

interface Step { undo: () => void; redo: () => void }

export class InkView extends TextFileView {
  private doc: Doc | null = null
  private broken = false
  private tool: 'pen' | 'marker' | 'eraser' | 'lasso' | 'text' = 'pen'
  /** What the lasso has caught, and its frame on the page. */
  private sel: { page: Page; list: Stroke[]; el: HTMLElement } | null = null
  /** The text being typed. It is part of the page already, but the page doesn't draw it. */
  private edit: { page: Page; text: Text; before: Text[] | undefined; el: HTMLElement } | null = null
  /** The tool to go back to after a text that was opened with a tap in between. */
  private back: typeof this.tool | null = null
  private opened = 0
  /** The colours and thickness of the pen, below the toolbar. */
  private panel: HTMLElement | null = null
  private keep = debounce(() => void this.plugin.saveSettings(), 600, true)
  private zoom = 1
  private finger = false
  private scroller!: HTMLElement
  private sheet!: HTMLElement
  private bar!: HTMLElement
  private els: HTMLElement[] = []
  private shown = new Set<number>()
  private io?: IntersectionObserver
  private undoStack: Step[] = []
  private redoStack: Step[] = []
  private pdfs = new Map<string, Promise<any>>()
  private sharp = new Map<number, Sharp>()
  private sharpRun = 0
  private settle = debounce(() => void this.sharpen(), 120, true)
  private images = new Map<string, Promise<CanvasImageSource & { width: number; height: number }>>()
  private lastPen = 0
  /** One see-through canvas for the marker stroke being written, moved to whichever page is written on. */
  private live = document.createElement('canvas')
  /** The stroke being written. It isn't part of the page yet, but a repaint has to show it. */
  private writing: { page: Page; s: Stroke } | null = null
  /** Set while a stroke is being written; ends it without keeping it. */
  private abort: (() => void) | null = null
  /** Set while anything is written or erased; ends it and keeps it. */
  private finish: (() => void) | null = null
  /** Two or more fingers are down: they scroll and zoom, none of them writes. */
  private multi = false
  /** Whether it is clear by now that the pencil writes and the finger scrolls. */
  private hinted = false
  /** Fingerprints of what this view saved in the last seconds, to recognise its own changes. */
  private mine = new Map<string, number>()

  /** Read by Obsidian: two versions of this file must never be merged like prose. */
  isPlaintext = false

  constructor(leaf: WorkspaceLeaf, private plugin: BrainPlugin) { super(leaf) }
  getViewType() { return VIEW_INK }
  getIcon() { return 'pencil' }
  getDisplayText() { return this.file?.basename ?? 'Mitschrift' }
  private get set() { return this.plugin.settings.ink }
  private kind(): 'pen' | 'marker' { return this.tool === 'marker' ? 'marker' : 'pen' }
  private get now() { const k = this.kind(), l = this.set[k]; return l[Math.min(this.set.at[k], l.length - 1)] }

  async onOpen() {
    this.contentEl.empty()
    this.contentEl.addClass('brain-app', 'brain-ink')
    this.bar = noSwipe(this.contentEl.createDiv('brain-ink-bar'))
    this.scroller = noSwipe(this.contentEl.createDiv('brain-ink-scroll'))
    this.sheet = this.scroller.createDiv('brain-ink-sheet')
    this.finger = this.app.loadLocalStorage('brain-finger') === '1'
    this.hinted = !!this.app.loadLocalStorage('brain-pen')
    this.gestures()
    this.registerDomEvent(this.scroller, 'scroll', () => this.settle())
    // iPadOS can end the app soon after it goes to the background, so don't wait for the delayed save.
    this.registerDomEvent(document, 'visibilitychange', () => { if (document.hidden && this.file && this.doc) void this.save() })
    this.registerDomEvent(document, 'keydown', (e) => {
      if (/^(INPUT|TEXTAREA)$/.test((e.target as HTMLElement).tagName)) return
      if (this.app.workspace.getActiveViewOfType(InkView) !== this || !(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'z') return
      e.preventDefault()
      if (e.shiftKey) this.redo()
      else this.undo()
    })
    this.renderBar()
  }
  async onClose() {
    await super.onClose() // Obsidian saves the file here
    this.io?.disconnect()
    this.free(this.sheet)
    this.dropPdfs()
  }
  onResize() { for (const i of this.shown) void this.paint(i) }

  getViewData() {
    if (!this.doc || this.broken) return this.data
    const out = write(this.doc)
    this.mine.set(hash(out), Date.now())
    return out
  }
  setViewData(data: string, clear: boolean) {
    // Obsidian may report an older state after more has been written. Loading that would lose the newer strokes.
    for (const [k, at] of this.mine) if (Date.now() - at > 60_000) this.mine.delete(k)
    const unsaved = (this as unknown as { dirty?: boolean }).dirty || this.writing
    if (!clear && this.doc && (unsaved || !data.trim() || this.mine.has(hash(data)))) return this.requestSave()
    this.clear()
    if (this.file) tint(this.app, this.contentEl, subjectOf(this.file))
    this.data = data
    this.mine.set(hash(data), Date.now())
    try {
      const d = data.trim() ? read(data) : emptyDoc()
      if (!d.pages.length) d.pages.push(newPage())
      this.doc = d
    } catch {
      // Keep the original text untouched so nothing gets overwritten.
      this.broken = true
      this.sheet.createDiv({ cls: 'brain-empty', text: 'Diese Mitschrift lässt sich nicht lesen. Die Datei bleibt unverändert.' })
      return
    }
    this.layout()
  }
  clear() {
    this.doc = null
    this.broken = false
    this.undoStack = []
    this.redoStack = []
    this.dropPdfs()
    this.images.clear()
    this.io?.disconnect()
    this.shown.clear()
    this.els = []
    this.sharp.clear()
    this.free(this.sheet)
    this.sheet.empty()
    this.abort = null
    this.finish = null
    this.writing = null
    this.sel = null
    this.edit = null
    if (this.back) this.tool = this.back
    this.back = null
    this.mine.clear()
  }
  /** iPadOS gives canvas memory back late unless the canvas is shrunk first. */
  private free(root: HTMLElement) {
    for (const c of Array.from(root.querySelectorAll('canvas'))) { c.width = c.height = 0; c.remove() }
  }
  private dropPdfs() {
    for (const p of this.pdfs.values()) p.then((d) => d.destroy()).catch(() => {})
    this.pdfs.clear()
  }

  // ---------- pages ----------
  private layout() {
    const doc = this.doc!
    this.sel = null
    this.io?.disconnect()
    this.shown.clear()
    this.sharp.clear()
    this.free(this.sheet)
    this.sheet.empty()
    this.topic()
    this.sheet.style.width = `${this.zoom * 100}%`
    // Only pages near the screen get a canvas; iPads run out of canvas memory otherwise.
    this.io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        const i = this.els.indexOf(e.target as HTMLElement)
        if (i < 0) continue
        if (e.isIntersecting) {
          this.shown.add(i)
          void this.paint(i)
        } else if (this.shown.delete(i)) {
          this.sharp.delete(i)
          this.free(this.els[i])
        }
      }
    }, { root: this.scroller, rootMargin: '400px 0px' })
    this.els = doc.pages.map((p, i) => {
      const el = this.sheet.createDiv('brain-ink-page')
      el.style.aspectRatio = `${W} / ${p.h}`
      el.createSpan({ cls: 'brain-ink-nr', text: String(i + 1) })
      this.pen(el, p)
      return el
    })
    this.els.forEach((el) => this.io!.observe(el))
    const add = this.sheet.createEl('button', { cls: 'brain-btn', text: 'Neue Seite' })
    add.onclick = () => this.addPages([newPage()])
  }
  /** What the lesson was about. It becomes part of the name, so every search finds it. With the pencil, iPadOS turns the writing into text. */
  private topic() {
    const f = this.file
    if (!f) return
    const i = this.sheet.createEl('input', { type: 'text', cls: 'brain-ink-topic', value: topicOf(f), placeholder: 'Thema (freiwillig, geht auch mit dem Stift)', attr: { 'aria-label': 'Thema', enterkeyhint: 'done' } })
    i.onkeydown = (e) => { if (e.key === 'Enter') i.blur() }
    i.onchange = () => { if (this.file && i.value.trim() !== topicOf(this.file)) void fileNote(this.app, this.file, subjectOf(this.file), i.value).catch(() => new Notice('Das Thema konnte nicht gespeichert werden.')) }
  }
  addPages(pages: Page[]) {
    const old = this.doc!.pages
    // A notebook nothing was written in yet simply starts with the inserted file.
    const fresh = !!pages[0].bg && old.length === 1 && !used(old[0]) && !old[0].bg
    this.setPages(fresh ? pages : [...old, ...pages])
    this.els[fresh ? 0 : old.length]?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
  append(pages: Page[]) {
    if (!this.doc) throw new Error('nicht lesbar')
    const had = this.doc.pages.length
    this.addPages(pages)
    return this.doc.pages.length > had ? this.doc.pages.length - pages.length + 1 : 1
  }
  /** Undo brings the old pages back, with everything written on them. */
  private setPages(after: Page[]) {
    this.typed()
    const doc = this.doc!, before = doc.pages
    const use = (pages: Page[]) => {
      doc.pages = pages
      const top = this.scroller.scrollTop
      this.layout()
      this.scroller.scrollTop = top
    }
    use(after)
    this.did({ undo: () => use(before), redo: () => use(after) })
  }
  /** The page in the middle of the screen. */
  private current() {
    const r = this.scroller.getBoundingClientRect(), mid = r.top + r.height / 2
    let at = 0
    this.els.forEach((el, i) => { if (el.getBoundingClientRect().top <= mid) at = i })
    return at
  }
  private did(step: Step) {
    this.undoStack.push(step)
    if (this.undoStack.length > 200) this.undoStack.shift()
    this.redoStack = []
    this.changed()
  }
  private changed() {
    this.requestSave()
    this.renderBar()
  }

  private async paint(i: number) {
    const el = this.els[i]
    const page = this.doc?.pages[i]
    if (!el || !page) return
    const cw = el.clientWidth
    if (!cw) return
    let c = el.querySelector<HTMLCanvasElement>('canvas.base')
    if (!c) {
      c = document.createElement('canvas')
      c.className = 'base'
      el.prepend(c)
    }
    const width = Math.round(Math.min(cw * Math.min(devicePixelRatio || 1, 2), Math.sqrt((MAX_PIXELS * W) / page.h)))
    const bg = page.bg ? await this.background(page.bg, width).catch(() => null) : null
    if (!c.isConnected) return
    const height = Math.round((width * page.h) / W)
    // A new size means new memory, which iPadOS gives back late. Everything is painted over anyway.
    if (c.width !== width || c.height !== height) { c.width = width; c.height = height }
    this.drawPage(c, page, bg)
    if (page.bg && !bg) {
      const g = c.getContext('2d')!
      g.fillStyle = '#d92d20'
      g.font = '26px sans-serif'
      g.fillText(`Hintergrund fehlt: ${page.bg.file}`, 40, 60)
    }
    const s = this.sharp.get(i)
    if (s) this.drawPage(s.c, page, s.bg, s)
    this.settle()
  }
  /** Covers what is on screen in full sharpness, wherever the canvas of the whole page is too coarse for the zoom. */
  private async sharpen() {
    if (this.writing) return this.settle()
    const run = ++this.sharpRun
    const view = this.scroller.getBoundingClientRect()
    for (const i of this.shown) {
      const el = this.els[i], page = this.doc?.pages[i], base = el?.querySelector<HTMLCanvasElement>('canvas.base')
      if (!page || !base?.width) continue
      const r = el.getBoundingClientRect(), u = W / r.width
      const k = (r.width * Math.min(devicePixelRatio || 1, 2)) / W
      const old = this.sharp.get(i)
      const top = Math.max(view.top, r.top), bottom = Math.min(view.bottom, r.bottom)
      if (k * W <= base.width * 1.03 || bottom <= top) {
        if (old) { this.sharp.delete(i); old.c.width = old.c.height = 0; old.c.remove() }
        continue
      }
      const see = { x: Math.max(0, (view.left - r.left) * u), y: (top - r.top) * u, x2: Math.min(W, (view.right - r.left) * u), y2: (bottom - r.top) * u }
      if (old && Math.abs(old.k - k) < 0.01 && old.x <= see.x + 1 && old.y <= see.y + 1 && old.x + old.w >= see.x2 - 1 && old.y + old.h >= see.y2 - 1) continue
      // A little more than the screen, and always the same size, so that scrolling rarely needs a new one.
      const w = Math.min(W, view.width * u * 1.15), h = Math.min(page.h, view.height * u * 1.15)
      const snap = (v: number) => Math.round(v * k) / k
      const x = snap(Math.max(0, Math.min(W - w, see.x - (w - (see.x2 - see.x)) / 2)))
      const y = snap(Math.max(0, Math.min(page.h - h, see.y - (h - (see.y2 - see.y)) / 2)))
      const part = { k, x, y, w: Math.round(w * k) / k, h: Math.round(h * k) / k }
      let bg: CanvasImageSource | null = null
      if (page.bg) {
        bg = await (page.bg.page ? this.pdf(page.bg.file).then((d) => pdfPart(d, page.bg!.page!, W, part)) : this.background(page.bg, W)).catch(() => null)
        if (run !== this.sharpRun || this.els[i] !== el || !this.shown.has(i)) return
        if (!bg) continue
        if (this.writing) return this.settle()
      }
      const c = old?.c ?? document.createElement('canvas')
      if (!old) { c.className = 'sharp'; base.after(c) }
      const [cw, ch] = [Math.round(part.w * k), Math.round(part.h * k)]
      if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch }
      this.place(c, page, part)
      const next = { ...part, c, bg }
      this.sharp.set(i, next)
      this.drawPage(c, page, bg, next)
    }
  }
  private place(c: HTMLCanvasElement, page: Page, p: Part) {
    c.style.left = `${(p.x / W) * 100}%`
    c.style.top = `${(p.y / page.h) * 100}%`
    c.style.width = `${(p.w / W) * 100}%`
    c.style.height = `${(p.h / page.h) * 100}%`
  }
  private drawPage(c: HTMLCanvasElement, page: Page, bg: CanvasImageSource | null, part?: Part) {
    const g = c.getContext('2d')!
    const dark = this.doc!.dark && !page.bg
    ready(g, part?.k ?? c.width / W, part?.x, part?.y)
    drawPaper(g, page.bg ? 'leer' : this.doc!.paper, page.h, dark)
    // Of a PDF there is only the part, of a picture always all of it.
    if (bg && part && page.bg?.page) g.drawImage(bg, part.x, part.y, part.w, part.h)
    else if (bg) g.drawImage(bg, 0, 0, W, page.h)
    drawTexts(g, this.edit?.page === page ? page.x?.filter((t) => t !== this.edit!.text) : page.x, (x) => inkColor(x, dark))
    for (const s of page.s) drawStroke(g, s, dark)
    const w = this.writing
    if (w?.page === page && w.s.t === 'pen') drawStroke(g, w.s, dark)
  }

  /** Files behind some of the pages have a new path. */
  moved(list: [string, string][]) {
    let hit = false
    for (const [from, to] of list) for (const p of this.doc?.pages ?? []) if (p.bg?.file === from) { p.bg.file = to; hit = true }
    if (hit) this.requestSave()
  }
  private pdf(path: string) {
    let p = this.pdfs.get(path)
    if (!p) {
      p = (async () => {
        return openPdf(this.app, sourceOf(this.app, path))
      })()
      this.pdfs.set(path, p)
    }
    return p
  }
  private async background(bg: NonNullable<Page['bg']>, width: number) {
    if (bg.page) {
      const key = `${bg.file}#${bg.page}@${width}`
      let img = this.images.get(key)
      if (!img) {
        img = this.pdf(bg.file).then((doc) => pdfPage(doc, bg.page!, width))
        this.images.set(key, img)
        // A few rendered pages are enough; older ones are drawn again when needed.
        if (this.images.size > 3) this.images.delete(this.images.keys().next().value!)
      }
      return img
    }
    let img = this.images.get(bg.file)
    if (!img) {
      const el = new Image()
      el.src = this.app.vault.getResourcePath(sourceOf(this.app, bg.file))
      img = el.decode().then(() => el)
      this.images.set(bg.file, img)
    }
    return img
  }

  // ---------- pencil ----------
  private pen(el: HTMLElement, page: Page) {
    const live = this.live
    /** The pointer that writes. Any number can be one: the Apple Pencil's are negative. */
    let id: number | null = null
    let stroke: Stroke | null = null
    let before: Stroke[] = []
    let erased = false
    let frame = 0
    let rect: DOMRect
    let from: number[] | null = null
    /** Set while the lasso draws, moves or resizes. */
    /** Rests the pen, the shape snaps. From then on moving changes the shape instead of writing. */
    let hold = 0
    let still: number[] = []
    let shape: { is: Shape; from: number[]; f: number } | null = null
    /** Where and when the pointer went down, to tell a tap from writing, and when the last stroke ended. */
    let down = { x: 0, y: 0, at: 0, quiet: false, far: false }
    let ended = 0
    const textAt = (x: number, y: number) => [...(page.x ?? [])].reverse().find((t) => x > t.x - 8 && x < t.x + t.w + 8 && y > t.y - 6 && y < t.y + heightOf(t) + 6)
    const open = (t: Text) => {
      const was = this.tool
      if (this.sel) this.select(this.sel.page, [], false)
      this.back = was
      this.tool = 'text'
      this.opened = performance.now()
      this.type(page, t)
    }
    let grab: { move: (x: number, y: number) => void; end: (keep: boolean) => void } | null = null
    const ring = createDiv('brain-ink-rub')
    const over = live.getContext('2d')!
    /** Where the stroke being written appears: on the page, and on the sharp part if there is one. */
    let inks: CanvasRenderingContext2D[] = []
    const base = () => { const c = el.querySelector<HTMLCanvasElement>('canvas.base'); return c?.width ? c : null }

    const dark = () => this.doc!.dark && !page.bg
    const pos = (e: PointerEvent) => [((e.clientX - rect.left) / rect.width) * W, ((e.clientY - rect.top) / rect.height) * page.h]
    const erase = (e: PointerEvent) => {
      const [x, y] = pos(e), { whole, rub: r } = this.set
      ring.style.width = `${(r * 2 * 100) / W}%`
      // The ring shows where the eraser is, and that it is the eraser.
      if (ring.parentElement !== el) el.append(ring)
      ring.style.left = `${(x / W) * 100}%`
      ring.style.top = `${(y / page.h) * 100}%`
      // A quick swipe reports few points, so the way between them counts too.
      const [fx, fy] = from ?? [x, y]
      from = [x, y]
      const next = page.s.flatMap((s) => { const rest = rub(s, fx, fy, x, y, r); return whole && rest[0] !== s ? [] : rest })
      if (next.length === page.s.length && next.every((s, i) => s === page.s[i])) return
      page.s = next
      erased = true
      repaint()
    }
    const repaint = () => {
      frame ||= requestAnimationFrame(() => {
        frame = 0
        void this.paint(this.els.indexOf(el))
      })
    }
    /** Inside the frame the lasso moves what it holds, at its corner it resizes, anywhere else it starts a new loop. */
    const lasso = (x: number, y: number): typeof grab => {
      const held = this.sel?.page === page ? this.sel.list : [], near = 26 * Math.min(1, 700 / rect.width)
      const b = boxOf(held)
      if (held.length) {
        const rest = before.filter((s) => !held.includes(s)), corner = Math.hypot(x - b.x2 - PAD, y - b.y2 - PAD) < near
        if (corner || (x > b.x - near && x < b.x2 + near && y > b.y - near && y < b.y2 + near)) {
          const size = Math.max(1, Math.hypot(b.x2 - b.x, b.y2 - b.y))
          return {
            move: (nx, ny) => {
              if (page.s === before && Math.hypot(nx - x, ny - y) < 3) return
              // How far along the diagonal the corner was pulled.
              const k = corner ? Math.max(0.2, Math.min(6, 1 + ((nx - x) * (b.x2 - b.x) + (ny - y) * (b.y2 - b.y)) / (size * size))) : 1
              const now = shifted(held, corner ? 0 : nx - x, corner ? 0 : ny - y, k, b.x, b.y)
              page.s = [...rest, ...now]
              this.select(page, now, false)
              repaint()
            },
            end: (keep) => { if (!keep) this.select(page, held) },
          }
        }
      }
      this.select(page, [])
      const loop = [[x, y]]
      const svg = el.createSvg('svg', { cls: 'brain-ink-loop', attr: { viewBox: `0 0 ${W} ${page.h}` } })
      const line = svg.createSvg('polyline')
      return {
        move: (nx, ny) => {
          const l = loop[loop.length - 1]
          if (Math.hypot(nx - l[0], ny - l[1]) < 3) return
          loop.push([nx, ny])
          line.setAttribute('points', loop.map((p) => p.map(Math.round).join()).join(' '))
        },
        end: (keep) => {
          svg.remove()
          if (!keep) return
          const span = Math.max(...loop.map((p) => Math.hypot(p[0] - x, p[1] - y)))
          // A tap takes the stroke under it.
          const got = span < 12 ? page.s.filter((s) => hits(s, x, y, RUB)).slice(-1) : page.s.filter((s) => inside(s, loop))
          this.select(page, got)
        },
      }
    }
    /** The stroke as a whole looks different now. */
    const redraw = () => {
      if (stroke!.t === 'pen') return repaint()
      over.clearRect(0, 0, W, page.h)
      segments(over, stroke!, 3)
    }
    const rest = () => {
      if (!stroke || shape) return
      const is = shapeOf(stroke.p)
      if (!is) return
      const p = stroke.p, f = p.reduce((n, v, i) => (i % 3 === 2 ? n + v : n), 0) / (p.length / 3)
      shape = { is, from: still, f: Math.round(f * 31) / 31 }
      stroke.p = outline(is, shape.f)
      redraw()
    }
    const add = (e: PointerEvent) => {
      const s = stroke!
      const [x, y] = pos(e)
      if (shape) {
        s.p = outline(pulled(shape.is, shape.from as [number, number], [x, y]), shape.f)
        return redraw()
      }
      // A resting pencil still trembles a little.
      if (this.set.shapes && (!still.length || Math.hypot(x - still[0], y - still[1]) * rect.width > 5 * W)) {
        still = [x, y]
        window.clearTimeout(hold)
        hold = window.setTimeout(rest, HOLD)
      }
      const n = s.p.length
      if (n && Math.hypot(x - s.p[n - 3], y - s.p[n - 2]) < 1) return
      const pr = e.pointerType === 'pen' && e.pressure ? e.pressure : 0.5
      s.p.push(Math.round(x * 10) / 10, Math.round(y * 10) / 10, Math.round(pr * 100) / 100)
      // The pen writes straight onto the page. Handing strokes over from a second canvas lost them on a real iPad.
      if (n) for (const g of inks) segments(g, s, n)
    }
    const end = (keep: boolean) => {
      if (id === null) return
      id = null
      ended = performance.now()
      window.clearTimeout(hold)
      still = []
      shape = null
      this.abort = this.finish = null
      from = null
      ring.remove()
      this.writing = null
      const held = grab
      grab = null
      if (held && !keep) { page.s = before; repaint() }
      if (stroke && keep && stroke.p.length) page.s = [...before, stroke]
      if (page.s !== before) {
        const [old, now] = [before, page.s]
        const use = (list: Stroke[]) => { page.s = list; void this.paint(this.doc!.pages.indexOf(page)) }
        this.did({ undo: () => use(old), redo: () => use(now) })
      }
      held?.end(keep)
      // The page always shows what is in memory. The marker's canvas is cleared only after that.
      if (stroke) void this.paint(this.els.indexOf(el)).then(() => { if (!this.writing) over.clearRect(0, 0, W, page.h) })
      stroke = null
      erased = false
    }

    el.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('.brain-ink-text') || performance.now() - this.opened < 400) return
      if (this.tool !== 'text') {
        // A finger tap on a text opens it, whatever the pencil is doing. The resting hand doesn't.
        const now = performance.now()
        if (this.finger || now - ended < 600 || now - this.lastPen < 1000) return
        rect = el.getBoundingClientRect()
        const [x, y] = pos(e as PointerEvent), t = textAt(x, y)
        if (t) open(t)
        return
      }
      const typed = !!this.edit?.text.t.trim() || !!this.back
      this.typed()
      if (typed) return // this tap only ended the text before
      rect = el.getBoundingClientRect()
      const [x, y] = pos(e as PointerEvent)
      this.type(page, textAt(x, y) ?? null, x, y)
    })
    el.addEventListener('pointerdown', (e) => {
      if (this.tool === 'text') {
        // After a text opened in between, the pencil simply goes on writing next to it.
        if (!this.back || e.pointerType === 'touch' || (e.target as HTMLElement).closest('.brain-ink-text')) return
        this.typed()
      }
      if (this.panel) this.closePanel()
      if (this.abort) {
        // A finger was writing. A second one means scrolling or zooming, and the pencil always wins over the hand.
        this.multi = e.pointerType === 'touch'
        this.abort()
      }
      // If the end of the last stroke was never reported, it still counts.
      if (id !== null && e.pointerType === 'pen') end(true)
      if (id !== null || e.button > 0) return
      if (e.pointerType === 'touch' && (this.multi || !this.finger || performance.now() - this.lastPen < 1000)) return
      if (e.pointerType === 'pen') {
        this.lastPen = performance.now()
        if (!this.hinted) this.app.saveLocalStorage('brain-pen', '1')
        this.hinted = true
      }
      e.preventDefault()
      id = e.pointerId
      down = { x: e.clientX, y: e.clientY, at: performance.now(), quiet: performance.now() - ended > 600 && !this.sel, far: false }
      if (e.pointerType === 'touch') this.abort = () => end(erased)
      this.finish = () => end(true)
      try { el.setPointerCapture(id) } catch { /* pointer already gone */ }
      rect = el.getBoundingClientRect()
      before = page.s
      if (this.tool === 'eraser' || e.buttons & 32) return erase(e)
      if (this.tool === 'lasso') {
        const [x, y] = pos(e)
        grab = lasso(x, y)
        if (e.pointerType === 'touch') this.abort = () => end(false)
        return
      }
      const marker = this.tool === 'marker'
      stroke = { t: marker ? 'marker' : 'pen', c: this.now.c, w: this.now.w, p: [] }
      this.writing = { page, s: stroke }
      const part = this.sharp.get(this.els.indexOf(el))
      const c = base()
      const from = part?.c ?? c
      const [w, h] = [from?.width || Math.round(rect.width), from?.height || Math.round(rect.height)]
      if (marker) {
        if (live.width !== w || live.height !== h) {
          live.width = w
          live.height = h
        }
        live.className = 'live marker'
        if (live.parentElement !== el) el.append(live)
        this.place(live, page, part ?? { k: 1, x: 0, y: 0, w: W, h: page.h })
        ready(over, part?.k ?? w / W, part?.x, part?.y)
        over.clearRect(0, 0, W, page.h)
        inks = [over]
      } else {
        inks = []
        if (c) { const g = c.getContext('2d')!; ready(g, c.width / W); inks.push(g) }
        if (part) { const g = part.c.getContext('2d')!; ready(g, part.k, part.x, part.y); inks.push(g) }
      }
      for (const g of inks) g.strokeStyle = inkColor(stroke.c, dark())
      add(e)
    })
    el.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) return
      if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 7) down.far = true
      if (e.pointerType === 'pen') this.lastPen = performance.now()
      rect = el.getBoundingClientRect() // the page may have scrolled under the pencil
      const list = e.getCoalescedEvents?.() ?? []
      for (const x of list.length ? list : [e]) if (stroke) add(x); else if (grab) { const [a, b] = pos(x); grab.move(a, b) } else erase(x)
    })
    el.addEventListener('pointerup', (e) => {
      if (e.pointerId !== id) return
      // A short tap on typed text opens it. Right after writing it is a dot, and handwriting on top of the text comes first.
      const [x, y] = pos(e), t = down.quiet && !down.far && !erased && performance.now() - down.at < 300 ? textAt(x, y) : undefined
      if (!t || (this.tool === 'lasso' && page.s.some((s) => hits(s, x, y, RUB)))) return end(true)
      end(false)
      open(t)
    })
    // The system took over, for example with a gesture: keep what the pencil wrote, drop finger dabs.
    el.addEventListener('pointercancel', (e) => { if (e.pointerId === id) end(erased || e.pointerType === 'pen') })
  }

  /** Puts the frame around what the lasso holds, or takes it away. */
  private select(page: Page, list: Stroke[], bar = true) {
    this.sel?.el.remove()
    this.sel = null
    const el = this.els[this.doc?.pages.indexOf(page) ?? -1]
    if (list.length && el) {
      const b = boxOf(list), f = el.createDiv('brain-ink-frame')
      f.style.left = `${((b.x - PAD) / W) * 100}%`
      f.style.top = `${((b.y - PAD) / page.h) * 100}%`
      f.style.width = `${((b.x2 - b.x + PAD * 2) / W) * 100}%`
      f.style.height = `${((b.y2 - b.y + PAD * 2) / page.h) * 100}%`
      f.createDiv()
      this.sel = { page, list, el: f }
    }
    if (bar) this.renderBar()
  }
  /** Changes a page in one step that can be undone. */
  private change(page: Page, now: Stroke[]) {
    const old = page.s
    const use = (list: Stroke[]) => { page.s = list; void this.paint(this.doc!.pages.indexOf(page)) }
    use(now)
    this.did({ undo: () => use(old), redo: () => use(now) })
  }
  private cut(keep: boolean) {
    const s = this.sel
    if (!s) return
    if (keep) clip = s.list
    this.select(s.page, [], false)
    this.change(s.page, s.page.s.filter((x) => !s.list.includes(x)))
  }
  /** Lands in the middle of what is on screen, ready to be moved. */
  private paste() {
    const page = this.doc?.pages[this.current()], el = this.els[this.current()]
    if (!page || !clip.length) return
    const r = el.getBoundingClientRect(), v = this.scroller.getBoundingClientRect(), b = boxOf(clip)
    const mid = (from: number, to: number, start: number, size: number, all: number, half: number) => Math.max(half + PAD, Math.min(all - half - PAD, (((from + to) / 2 - start) / size) * all))
    const x = mid(Math.max(v.left, r.left), Math.min(v.right, r.right), r.left, r.width, W, (b.x2 - b.x) / 2)
    const y = mid(Math.max(v.top, r.top), Math.min(v.bottom, r.bottom), r.top, r.height, page.h, (b.y2 - b.y) / 2)
    const now = shifted(clip, x - (b.x + b.x2) / 2, y - (b.y + b.y2) / 2)
    this.change(page, [...page.s, ...now])
    this.select(page, now)
  }
  // ---------- typed text ----------
  /** Opens a text for typing, or starts a new one at x and y. */
  private type(page: Page, old: Text | null, x = 0, y = 0) {
    const el = this.els[this.doc!.pages.indexOf(page)], before = page.x, { c, z, b } = this.set.text
    const text: Text = old ? { ...old } : { ...placed(x, y, z, page.h), c, z, b, t: '' }
    page.x = old ? before!.map((t) => (t === old ? text : t)) : [...(before ?? []), text]
    const box = el.createDiv('brain-ink-text'), field = box.createDiv('field')
    const area = field.createEl('textarea', { attr: { rows: '1', 'aria-label': 'Text', placeholder: 'Text' } })
    area.value = text.t
    this.edit = { page, text, before, el: box }
    if (old) this.set.text = { c: old.c, z: old.z, b: !!old.b }
    area.oninput = () => { text.t = area.value; this.styleText(); this.requestSave() }
    area.onkeydown = (e) => { if (e.key === 'Escape') { e.stopPropagation(); this.typed() } }
    const handle = (cls: string, icon: string, label: string, move: (dx: number, dy: number, s: Text) => void) => {
      const h = box.createDiv({ cls, attr: { 'aria-label': label } })
      setIcon(h, icon)
      h.addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation() }, { passive: false })
      h.onpointerdown = (e) => {
        e.preventDefault()
        e.stopPropagation()
        h.setPointerCapture(e.pointerId)
        const s = { ...text }, k = W / el.getBoundingClientRect().width
        h.onpointermove = (m) => { move((m.clientX - e.clientX) * k, (m.clientY - e.clientY) * k, s); this.styleText(); this.requestSave() }
        h.onpointerup = h.onpointercancel = () => { h.onpointermove = null }
      }
    }
    handle('grip', 'move', 'Text verschieben', (dx, dy, s) => {
      text.x = Math.round(Math.max(0, Math.min(W - 60, s.x + dx)))
      text.y = Math.round(Math.max(0, Math.min(page.h - text.z, s.y + dy)))
    })
    handle('size', 'move-horizontal', 'Breite ändern', (dx, _, s) => { text.w = Math.round(Math.max(60, Math.min(W - s.x, s.w + dx))) })
    this.styleText()
    void this.paint(this.els.indexOf(el))
    this.renderBar()
    area.focus()
  }
  /** The field looks exactly like the text on the page will. Sizes are parts of the page's width, so zooming works. */
  private styleText() {
    const e = this.edit
    if (!e) return
    const { x, y, w, z, b, c, t } = e.text, s = e.el.style
    s.left = `${(x / W) * 100}%`
    s.top = `${(y / e.page.h) * 100}%`
    s.width = `${(w / W) * 100}%`
    s.font = `${b ? 'bold ' : ''}${(z / W) * 100}cqw/${LINE} ${FONT}`
    s.color = inkColor(c, this.doc!.dark && !e.page.bg)
    e.el.querySelector<HTMLElement>('.field')!.dataset.text = `${t}\u200b`
  }
  /** Ends typing. A text without letters goes away. */
  private typed() {
    const e = this.edit
    if (!e) return
    this.edit = null
    if (this.back) this.tool = this.back
    this.back = null
    e.el.remove()
    const { page, text, before } = e, old = before?.find((t) => !page.x!.includes(t))
    if (!text.t.trim()) page.x = page.x!.filter((t) => t !== text)
    if ((old && JSON.stringify(old) === JSON.stringify(text)) || (!old && !text.t.trim())) page.x = before
    const now = page.x, use = (l: Text[] | undefined) => { page.x = l; void this.paint(this.doc!.pages.indexOf(page)) }
    use(now)
    if (now !== before) this.did({ undo: () => use(before), redo: () => use(now) })
    else this.renderBar()
  }

  /** All pages at a glance. */
  private overview() {
    this.typed()
    if (!this.doc) return
    new PagesModal(this.app, {
      list: () => this.doc?.pages ?? [],
      set: (p) => this.setPages(p),
      current: () => this.current(),
      go: (n) => this.goTo(n + 1),
      blank: newPage,
      draw: async (page, c, width) => {
        const bg = page.bg ? await (page.bg.page ? this.pdf(page.bg.file).then((d) => pdfPage(d, page.bg!.page!, width)) : this.background(page.bg, width)).catch(() => null) : null
        if (!this.doc) return
        c.width = width
        c.height = Math.round((width * page.h) / W)
        this.drawPage(c, page, bg)
      },
    }).open()
  }
  /** Scrolls to page n, or to the one that shows page n of this PDF. */
  goTo(n: number, pdf?: string) {
    const i = pdf ? this.doc?.pages.findIndex((p) => p.bg?.file === pdf && p.bg.page === n) ?? -1 : n - 1
    this.els[i]?.scrollIntoView({ block: 'start' })
  }

  /** The pencil writes, one finger scrolls, two fingers scroll and zoom. */
  private gestures() {
    const el = this.scroller
    let last: { d: number; x: number; y: number } | null = null
    const measure = ({ touches: [a, b] }: TouchEvent) => ({
      d: Math.max(1, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)),
      x: (a.clientX + b.clientX) / 2,
      y: (a.clientY + b.clientY) / 2,
    })
    /** Fingers that arrive while someone writes are the hand resting on the screen. */
    const resting = () => performance.now() - this.lastPen < 400
    el.addEventListener('touchstart', (e) => {
      const onPage = (e.target as HTMLElement).closest('.brain-ink-page')
      // For typing, a tap has to stay a tap, whether finger or pencil.
      if (this.tool === 'text' && e.touches.length < 2) return
      if (stylusIn(e.touches) || resting()) {
        last = null
        if (onPage && e.cancelable) e.preventDefault()
      } else if (e.touches.length === 2 && e.cancelable) {
        e.preventDefault()
        last = measure(e)
      } else if (onPage && this.finger) e.preventDefault()
      else if (onPage && !this.hinted) {
        this.hinted = true
        new Notice('Hier schreibt der Stift, und der Finger scrollt. Kein Stift da? Dann tipp oben auf die Hand.', 8000)
      }
    }, { passive: false })
    el.addEventListener('touchmove', (e) => {
      if (this.tool === 'text' && !last) return
      if (stylusIn(e.touches) || resting()) {
        if (e.cancelable) e.preventDefault()
      } else if (last && e.touches.length === 2) {
        if (e.cancelable) e.preventDefault()
        const now = measure(e)
        el.scrollLeft -= now.x - last.x
        el.scrollTop -= now.y - last.y
        this.setZoom((this.zoom * now.d) / last.d, now.x, now.y, false)
        last = now
      }
    }, { passive: false })
    const stop = (e: TouchEvent) => {
      if (!e.touches.length) this.multi = false
      if (last && e.touches.length < 2) {
        last = null
        this.onResize() // sharp again at the new size
      }
    }
    el.addEventListener('touchend', stop)
    el.addEventListener('touchcancel', stop)
  }
  private setZoom(z: number, cx: number, cy: number, repaint = true) {
    z = Math.max(0.5, Math.min(4, z))
    const r = this.scroller.getBoundingClientRect()
    const x = cx - r.left, y = cy - r.top
    const k = z / this.zoom
    const [l, t] = [this.scroller.scrollLeft, this.scroller.scrollTop]
    this.zoom = z
    this.sheet.style.width = `${z * 100}%`
    this.scroller.scrollLeft = (l + x) * k - x
    this.scroller.scrollTop = (t + y) * k - y
    if (repaint) this.onResize()
  }

  // ---------- toolbar ----------
  private step(from: 'undoStack' | 'redoStack', to: 'undoStack' | 'redoStack', way: keyof Step) {
    this.typed()
    const s = this[from].pop()
    if (!s) return
    if (this.sel) this.select(this.sel.page, [], false)
    s[way]()
    this[to].push(s)
    this.changed()
  }
  private undo() { this.step('undoStack', 'redoStack', 'undo') }
  private redo() { this.step('redoStack', 'undoStack', 'redo') }

  private closePanel() { this.panel?.remove(); this.panel = null; this.renderBar() }
  /** The colour and thickness of the chosen pen. Every change belongs to that pen from now on. */
  private openPanel() {
    this.panel?.remove()
    const kind = this.kind(), marker = kind === 'marker', list = this.set[kind], pen = this.now, dark = !!this.doc?.dark
    const p = (this.panel = noSwipe(this.contentEl.createDiv('brain-ink-panel')))
    const change = () => { this.keep(); this.renderBar(); look() }
    const top = p.createDiv('top'), line = top.createDiv('line')
    const done = top.createEl('button', { cls: 'brain-btn main', text: 'Fertig' })
    done.onclick = () => this.closePanel()
    const colors = p.createDiv('colors')
    for (const c of marker ? [...MARKERS, '#ffb347', '#c9a7ff'] : [...COLORS, ...MORE]) {
      const b = colors.createEl('button', { cls: 'brain-swatch', attr: { 'aria-label': 'Farbe', 'data-c': c } })
      b.style.setProperty('--c', inkColor(c, dark))
      b.onclick = () => { pen.c = c; change() }
    }
    const own = colors.createEl('label', { cls: 'own', attr: { 'aria-label': 'Eigene Farbe' } })
    own.createSpan({ text: 'Eigene' })
    const pick = own.createEl('input', { type: 'color', value: pen.c })
    pick.oninput = () => { pen.c = pick.value; change() }
    const wide = p.createDiv('wide')
    wide.createSpan({ text: 'Stärke' })
    const slide = wide.createEl('input', { type: 'range', attr: { min: marker ? '10' : '1', max: marker ? '60' : '14', step: marker ? '2' : '0.5', 'aria-label': 'Strichstärke' } })
    slide.value = String(pen.w)
    slide.oninput = () => { pen.w = Number(slide.value); change() }
    if (list.length > 1) {
      const off = p.createEl('button', { cls: 'brain-btn', text: 'Stift entfernen' })
      off.onclick = () => { list.remove(pen); this.set.at[kind] = 0; this.keep(); this.closePanel() }
    }
    const look = () => {
      line.style.cssText = `--c:${inkColor(pen.c, dark)};height:${pen.w}px;opacity:${marker ? 0.6 : 1}`
      for (const b of Array.from(colors.querySelectorAll<HTMLElement>('.brain-swatch'))) b.toggleClass('on', b.dataset.c === pen.c)
      own.toggleClass('on', !colors.querySelector('.brain-swatch.on'))
      own.style.setProperty('--c', pen.c)
    }
    look()
  }

  private renderBar() {
    const b = this.bar, was = b.scrollLeft
    b.empty()
    const group = (cls = '') => b.createDiv(`brain-ink-group ${cls}`)
    let g = group()
    const btn = (icon: string, label: string, on: boolean, fn: (e: MouseEvent) => void, off = false) => {
      const el = g.createEl('button', { cls: `brain-tool${on ? ' on' : ''}`, attr: { 'aria-label': label } })
      setIcon(el, icon)
      el.disabled = off
      el.onclick = fn
      return el
    }
    const pick = (t: typeof this.tool) => () => {
      this.finish?.() // the iPad may not have reported that the last stroke ended
      if (t === 'text') this.back = null
      if (this.tool === t) return
      this.typed()
      this.tool = t
      this.panel?.remove()
      this.panel = null
      if (this.sel) this.select(this.sel.page, [], false)
      this.renderBar()
    }
    // Tools react to the first touch: a pencil that slips a little is no click for the iPad.
    btn('pencil', 'Stift', this.tool === 'pen', pick('pen')).onpointerdown = pick('pen')
    btn('highlighter', 'Textmarker', this.tool === 'marker', pick('marker')).onpointerdown = pick('marker')
    btn('eraser', 'Radierer', this.tool === 'eraser', pick('eraser')).onpointerdown = pick('eraser')
    btn('lasso', 'Lasso', this.tool === 'lasso', pick('lasso')).onpointerdown = pick('lasso')
    btn('type', 'Text', this.tool === 'text', pick('text')).onpointerdown = pick('text')

    g = group('for')
    const act = (icon: string, text: string, off: boolean, fn: () => void, on = false) => {
      const x = g.createEl('button', { cls: `brain-act${on ? ' on' : ''}` })
      if (icon) setIcon(x.createSpan(), icon)
      x.createSpan({ text })
      x.disabled = off
      x.onclick = fn
    }
    if (this.tool === 'lasso') {
      act('copy', 'Kopieren', !this.sel, () => { clip = this.sel!.list; this.renderBar() })
      act('scissors', 'Ausschneiden', !this.sel, () => this.cut(true))
      act('clipboard-paste', 'Einfügen', !clip.length, () => this.paste())
      act('trash', 'Löschen', !this.sel, () => this.cut(false))
    } else if (this.tool === 'eraser') {
      const mode = (whole: boolean) => () => { this.set.whole = whole; this.keep(); this.renderBar() }
      act('', 'Genau', false, mode(false), !this.set.whole)
      act('', 'Ganzer Strich', false, mode(true), this.set.whole)
      for (const [r, name] of [[7, 'klein'], [14, 'mittel'], [28, 'groß']] as const) {
        const s = g.createEl('button', { cls: `brain-rub${r === this.set.rub ? ' on' : ''}`, attr: { 'aria-label': `Radierer ${name}` } })
        s.createDiv().style.width = `${8 + r * 0.7}px`
        s.onclick = () => { this.set.rub = r; this.keep(); this.renderBar() }
      }
    } else if (this.tool === 'text') {
      const t = this.set.text
      const change = (to: Partial<typeof t>) => () => {
        this.set.text = { ...t, ...to }
        this.keep()
        if (this.edit) { Object.assign(this.edit.text, to); this.styleText(); this.requestSave(); this.edit.el.querySelector('textarea')?.focus() }
        this.renderBar()
      }
      for (const [z, name] of [[20, 'klein'], [28, 'mittel'], [42, 'groß']] as const) {
        const s = g.createEl('button', { cls: `brain-letter${z === t.z ? ' on' : ''}`, text: 'A', attr: { 'aria-label': `Text ${name}` } })
        s.style.fontSize = `${10 + z / 3}px`
        s.onclick = change({ z })
      }
      btn('bold', 'Fett', t.b, change({ b: !t.b }))
      for (const c of COLORS) {
        const s = g.createEl('button', { cls: `brain-swatch${c === t.c ? ' on' : ''}`, attr: { 'aria-label': 'Farbe' } })
        s.style.setProperty('--c', inkColor(c, !!this.doc?.dark))
        s.onclick = change({ c })
      }
      if (this.edit) {
        act('check', 'Fertig', false, () => this.typed())
        btn('trash', 'Text löschen', false, () => { this.edit!.text.t = ''; this.typed() })
      }
    } else {
      const kind = this.kind(), list = this.set[kind], at = list.indexOf(this.now)
      list.forEach((pen, i) => {
        const s = g.createEl('button', { cls: `brain-pen${i === at ? ' on' : ''}`, attr: { 'aria-label': i === at ? 'Farbe und Stärke ändern' : `Stift ${i + 1}` } })
        s.style.setProperty('--c', inkColor(pen.c, !!this.doc?.dark))
        // Thin and thick can be told apart at a glance.
        s.createDiv().style.width = `${kind === 'marker' ? 14 + pen.w / 5 : 9 + pen.w * 1.6}px`
        s.onclick = () => {
          if (i === at) return this.panel ? this.closePanel() : this.openPanel()
          this.set.at[kind] = i
          this.keep()
          this.renderBar()
          if (this.panel) this.openPanel()
        }
      })
      if (list.length < MOST_PENS) btn('plus', 'Neuer Stift', false, () => {
        this.set.at[kind] = list.push({ ...this.now }) - 1
        this.keep()
        this.renderBar()
        this.openPanel()
      })
    }

    g = group()
    btn('undo-2', 'Rückgängig', false, () => this.undo(), !this.undoStack.length)
    btn('redo-2', 'Wiederholen', false, () => this.redo(), !this.redoStack.length)
    b.createDiv('brain-grow')
    g = group()
    btn('layout-grid', 'Alle Seiten', false, () => this.overview())
    btn('list-plus', 'Hausübung oder Test eintragen', false, () => new TaskModal(this.app, this.plugin, this.file ? subjectOf(this.file) : '').open())
    btn('hand', 'Mit dem Finger schreiben', this.finger, () => {
      this.finger = !this.finger
      this.app.saveLocalStorage('brain-finger', this.finger ? '1' : null)
      new Notice(this.finger ? 'Der Finger schreibt. Mit zwei Fingern scrollst und zoomst du.' : 'Nur der Stift schreibt. Der Finger scrollt.')
      this.renderBar()
    })
    btn('file-plus', 'PDF oder Bild einfügen', false, (e) => {
      const m = new Menu()
      m.addItem((i) => i.setTitle('Foto, Kamera oder Dateien').setIcon('image-plus').onClick(() => this.importFile()))
      m.addItem((i) => i.setTitle('Aus dem Vault').setIcon('vault').onClick(() => this.pickFile()))
      m.showAtMouseEvent(e)
    })
    btn('more-vertical', 'Mehr', false, (e) => this.menu(e))
    b.scrollLeft = was
  }
  private menu(e: MouseEvent) {
    const doc = this.doc
    if (!doc) return
    const m = new Menu()
    m.addItem((i) => i.setTitle('Als PDF teilen').setIcon('share').onClick(async () => { const { file } = this; if (file) { await this.save(); new PdfModal(this.plugin, [file]).open() } }))
    m.addSeparator()
    for (const p of ['liniert', 'kariert', 'punkte', 'leer'] as Paper[])
      m.addItem((i) => i.setTitle(`Papier: ${p}`).setChecked(doc.paper === p).onClick(() => { doc.paper = p; this.changed(); this.onResize() }))
    m.addItem((i) => i.setTitle('Dunkles Papier').setChecked(doc.dark).onClick(() => { doc.dark = !doc.dark; this.changed(); this.onResize() }))
    m.addSeparator()
    m.addItem((i) => i.setTitle('Formen begradigen (Stift kurz halten)').setChecked(this.set.shapes).onClick(() => { this.set.shapes = !this.set.shapes; this.keep() }))
    m.addItem((i) => i.setTitle('Auf Breite einpassen').setIcon('maximize').onClick(() => { this.setZoom(1, 0, 0) }))
    if (getKey(this.app)) m.addItem((i) => i.setTitle('In Text umwandeln (Claude)').setIcon('sparkles').onClick(() => this.toText()))
    const at = this.current()
    m.addItem((i) => i.setTitle(`Seite ${at + 1} löschen`).setIcon('trash').onClick(() => {
      const rest = doc.pages.filter((_, n) => n !== at)
      this.setPages(rest.length ? rest : [newPage()])
      new Notice(`Seite ${at + 1} gelöscht. Mit Rückgängig kommt sie wieder.`)
    }))
    m.showAtMouseEvent(e)
  }
  private importFile() {
    chooseFiles(this.contentEl, 'application/pdf,image/*', async ([f]) => {
      if (!this.file) return
      const path = await this.app.fileManager.getAvailablePathForAttachment(f.name, this.file.path)
      await this.insert(await this.app.vault.createBinary(path, await f.arrayBuffer()))
    }, false)
  }
  private pickFile() {
    const files = filesOf(this.app).filter((f) => /^(pdf|png|jpe?g|webp|gif|heic|heif)$/i.test(f.extension)).sort((a, b) => b.stat.mtime - a.stat.mtime)
    if (!files.length) return void new Notice('Im Vault ist noch kein PDF oder Bild.')
    new FilePicker(this.app, files, (f) => void this.insert(f)).open()
  }
  private async insert(f: TFile) {
    if (!this.doc) return
    try {
      if (f.extension.toLowerCase() === 'pdf') {
        this.addPages(await pagesOf(await this.pdf(f.path), f.path))
      } else {
        const img = await this.background({ file: f.path }, W)
        this.addPages([{ h: Math.round((img.height / img.width) * W), bg: { file: f.path }, s: [] }])
      }
    } catch {
      new Notice('Diese Datei konnte nicht geöffnet werden.')
    }
  }

  private async toText() {
    this.typed()
    const doc = this.doc!
    const file = this.file!
    const pages = doc.pages.map((p, i) => ({ p, i })).filter(({ p }) => used(p))
    if (!pages.length) return void new Notice('Hier steht noch nichts.')
    const note = new Notice('', 0)
    const parts: string[] = []
    try {
      for (const [n, { p, i }] of pages.entries()) {
        note.setMessage(`Claude liest Seite ${n + 1} von ${pages.length} …`)
        const c = document.createElement('canvas')
        c.width = 1300
        c.height = Math.round((1300 * p.h) / W)
        this.drawPage(c, p, p.bg ? await this.background(p.bg, 1300).catch(() => null) : null)
        parts.push(`## Seite ${i + 1}\n\n${await transcribe(this.plugin, c.toDataURL('image/jpeg', 0.9).split(',')[1])}`)
        c.width = 0
      }
    } catch (e) {
      new Notice(e instanceof ClaudeError ? e.message : 'Das Umwandeln hat nicht geklappt.', 8000)
    } finally {
      note.hide()
    }
    if (!parts.length) return
    const text = parts.join('\n\n')
    if (this.doc === doc) {
      doc.text = text // makes the handwriting findable in the search
      this.requestSave()
    }
    const folder = file.parent && file.parent.path !== '/' ? file.parent.path : ''
    const path = freePath(this.app, folder, `${file.basename} (Text)`, 'md')
    await this.app.vault.create(path, `Aus [[${file.path}|${file.basename}]]\n\n${text}\n`)
    await this.app.workspace.openLinkText(path, '', 'tab')
  }
}

class FilePicker extends FuzzySuggestModal<TFile> {
  constructor(app: InkView['app'], private files: TFile[], private cb: (f: TFile) => void) {
    super(app)
    this.setPlaceholder('PDF oder Bild wählen')
  }
  getItems() { return this.files }
  getItemText(f: TFile) { return f.path }
  onChooseItem(f: TFile) { this.cb(f) }
}

async function pagesOf(pdf: any, file: string) {
  const pages: Page[] = []
  for (let n = 1; n <= pdf.numPages; n++) {
    const v = (await pdf.getPage(n)).getViewport({ scale: 1 })
    pages.push({ h: Math.round((v.height / v.width) * W), bg: { file, page: n }, s: [] })
  }
  return pages
}
/** The note on top of a PDF, a new one if nobody has written on it yet. The PDF itself never changes. */
export async function noteOn(plugin: BrainPlugin, pdf: TFile): Promise<TFile | undefined> {
  const { app } = plugin
  let note: TFile | undefined
  for (const f of inkFiles(app)) {
    const data = await app.vault.cachedRead(f)
    if (!data.includes(`"file":${JSON.stringify(pdf.path)}`)) continue
    try {
      const bg = (JSON.parse(data) as Doc).pages[0]?.bg
      if (bg?.file === pdf.path && bg.page === 1) { note = f; break }
    } catch { /* damaged, so not this one */ }
  }
  if (!note) {
    try {
      const doc = await openPdf(app, pdf)
      const pages = await pagesOf(doc, pdf.path).finally(() => doc.destroy())
      const subject = subjectOf(pdf), dir = pdf.parent && pdf.parent.path !== '/' ? pdf.parent.path : ''
      const topic = pdf.basename.startsWith(`${subject} `) ? pdf.basename.slice(subject.length + 1) : pdf.basename
      note = await app.vault.create(freePath(app, dir, nameFor(iso(), subject, topic), INK_EXT), write({ ...emptyDoc(), pages }))
    } catch {
      return void new Notice('Diese PDF konnte nicht geöffnet werden.')
    }
  }
  return note
}
/** Opens it at the page that was being read. */
export async function writeOn(plugin: BrainPlugin, pdf: TFile, page = 1) {
  const note = await noteOn(plugin, pdf)
  if (note) await plugin.openInk(note, page, pdf.path)
}
export const inkView = (app: App, note: TFile) =>
  app.workspace.getLeavesOfType(VIEW_INK).map((l) => l.view).find((v) => v instanceof InkView && v.file === note) as InkView | undefined

/** The pages of PDFs and pictures, ready to be written on. */
async function pagesFrom(app: App, files: TFile[]) {
  const out: Page[] = []
  for (const f of files) {
    if (f.extension.toLowerCase() === 'pdf') {
      const doc = await openPdf(app, f)
      out.push(...await pagesOf(doc, f.path).finally(() => doc.destroy()))
    } else {
      const img = new Image()
      img.src = app.vault.getResourcePath(f)
      await img.decode()
      out.push({ h: Math.round((img.naturalHeight / img.naturalWidth) * W), bg: { file: f.path }, s: [] })
    }
  }
  return out
}
export async function inkFrom(plugin: BrainPlugin, path: string, files: TFile[]) {
  try {
    return await plugin.app.vault.create(path, write({ ...emptyDoc(), pages: await pagesFrom(plugin.app, files) }))
  } catch (e) {
    console.error('Brain', e)
    return void new Notice('Dieses Foto konnte nicht geöffnet werden. Es liegt im Ordner „Anhänge".')
  }
}
/** Adds pages at the end of a note and tells on which page they start. */
export async function addTo(plugin: BrainPlugin, note: TFile, files: TFile[]) {
  const { app } = plugin, pages = await pagesFrom(app, files), open = inkView(app, note)
  if (open) return open.append(pages) // it may hold strokes that aren't saved yet
  let at = 1
  await app.vault.process(note, (data) => {
    const doc = data.trim() ? read(data) : emptyDoc(), fresh = doc.pages.length === 1 && !doc.pages[0].s.length && !doc.pages[0].bg
    at = fresh ? 1 : doc.pages.length + 1
    doc.pages = fresh ? pages : [...doc.pages, ...pages]
    return write(doc)
  })
  return at
}

/** Made from a PDF or a photo, so it is not what was written in the lesson. */
function isSheet(app: App, f: TFile) {
  const t = topicOf(f), s = subjectOf(f)
  return /^Foto( \d+)?$/.test(t) || (!!t && filesOf(app).some((x) => x.extension === 'pdf' && (x.basename === t || x.basename === `${s} ${t}`)))
}
/** `join`: go on in the note of today if this subject already has one. Returns the note if it is new. */
export async function newInk(plugin: BrainPlugin, folder: string, join = false) {
  const { app } = plugin
  const dir = folder === '/' ? '' : folder, subject = dir.split('/')[0], now = new Date()
  if (subject) {
    plugin.settings.lessons = [...plugin.settings.lessons, [subject, now.getDay(), now.getHours() * 60 + now.getMinutes()] as [string, number, number]].slice(-400)
    void plugin.saveSettings()
  }
  const today = join && subject ? app.vault.getFiles().find((f) => f.extension === INK_EXT && subjectOf(f) === subject && f.basename.startsWith(iso()) && dayOf(f) === iso() && !isSheet(app, f)) : null
  if (today) { await plugin.openFile(today); return }
  await ensureFolder(app, dir)
  const f = await app.vault.create(freePath(app, dir, nameFor(iso(), subject), INK_EXT), write(emptyDoc()))
  await plugin.openFile(f)
  return f
}
