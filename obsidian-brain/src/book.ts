// The bookshelf, and a book whose pages turn under the finger. Books are PDFs in the folder "Bücher".
import { Menu, Modal, Notice, TFile, setIcon } from 'obsidian'
import { appendTo, chooseFiles, ensureFolder, filesOf, freePath, iso, noSwipe } from './data'
import { readToday } from './day'
import { light } from './light'
import { openPdf, pdfPage } from './pdf'
import type BrainPlugin from './main'

export const SHELF = 'Bücher'
export interface Reading {
  /** For each book the page, how many it has, when it was last open, and a small picture of its cover. */
  books: Record<string, { page: number; pages: number; last: number; cover: string }>
  /** Seconds read on each day. */
  log: Record<string, number>
  paper: Paper
  /** The paper follows the lamp. */
  auto: boolean
}
const PAPERS = { hell: ['Hell', 'sun'], sepia: ['Sepia', 'sunset'], nacht: ['Nacht', 'moon'] } as const
type Paper = keyof typeof PAPERS
export const readingDefaults = (): Reading => ({ books: {}, log: {}, paper: 'hell', auto: true })
const paperOf = ({ auto, paper }: Reading): Paper => (auto ? (light.night ? 'nacht' : 'hell') : paper)
export const booksOf = (plugin: BrainPlugin) => {
  const { books } = plugin.settings.reading
  return filesOf(plugin.app).filter((f) => f.extension === 'pdf' && f.path.startsWith(`${SHELF}/`))
    .sort((a, b) => (books[b.path]?.last ?? 0) - (books[a.path]?.last ?? 0) || a.basename.localeCompare(b.basename, 'de'))
}

export function drawShelf(body: HTMLElement, plugin: BrainPlugin, current: () => boolean, open: (f: TFile) => void, redraw: () => void) {
  const { app } = plugin, s = plugin.settings.reading, list = booksOf(plugin)
  const add = () => chooseFiles(body, '.pdf,application/pdf', async (files) => {
    await ensureFolder(app, SHELF)
    for (const f of files) await app.vault.createBinary(freePath(app, SHELF, f.name.replace(/\.pdf$/i, ''), 'pdf'), await f.arrayBuffer())
    new Notice(files.length === 1 ? 'Das Buch steht im Regal.' : `${files.length} Bücher stehen im Regal.`)
    redraw()
  })
  const grid = body.createDiv('brain-shelf'), missing: [TFile, HTMLElement][] = []
  for (const f of list) {
    const b = s.books[f.path], c = grid.createEl('button', { cls: 'book' }), cover = c.createDiv('cover')
    if (b?.cover) cover.createEl('img', { attr: { src: b.cover, alt: '' } })
    else { cover.createSpan({ text: f.basename }); missing.push([f, cover]) }
    c.createEl('b', { text: f.basename })
    const pct = b?.pages ? Math.round((b.page / b.pages) * 100) : 0
    c.createDiv({ cls: 'brain-dim', text: b?.last ? `Seite ${b.page} von ${b.pages}` : 'noch nicht begonnen' })
    c.createDiv('meter').createDiv().style.width = `${b?.last ? pct : 0}%`
    c.onclick = () => open(f)
  }
  const plus = grid.createEl('button', { cls: 'book new' }), box = plus.createDiv('cover')
  setIcon(box.createSpan(), 'plus')
  plus.createEl('b', { text: 'Buch hinzufügen' })
  plus.createDiv({ cls: 'brain-dim', text: 'PDF vom iPad' })
  plus.onclick = add
  // Covers one after the other: each book has to be opened once for its own.
  void (async () => {
    for (const [f, el] of missing) {
      if (!current()) return
      try {
        const doc = await openPdf(app, f)
        try { remember(plugin, f, doc.numPages, await thumb(doc)) } finally { await doc.destroy() }
        if (current()) { el.empty(); el.createEl('img', { attr: { src: s.books[f.path].cover, alt: '' } }) }
      } catch (e) { console.warn('Brain: Buch nicht lesbar', f.path, e) }
    }
    if (missing.length) await plugin.saveSettings()
  })()
}
const thumb = async (doc: any) => (await pdfPage(doc, 1, 240, 340)).toDataURL('image/jpeg', 0.7)
function remember(plugin: BrainPlugin, f: TFile, pages: number, cover: string) {
  const { books } = plugin.settings.reading, b = books[f.path]
  books[f.path] = { page: Math.min(b?.page || 1, pages), pages, last: b?.last ?? 0, cover: cover || b?.cover || '' }
  return books[f.path]
}

/** Prints a page onto the chosen paper. At night light and dark change places, and colours stay what they are. */
function onPaper(c: HTMLCanvasElement, paper: Paper) {
  const g = c.getContext('2d')!, blend = (mode: GlobalCompositeOperation, fill: string) => { g.globalCompositeOperation = mode; g.fillStyle = fill; g.fillRect(0, 0, c.width, c.height) }
  g.setTransform(1, 0, 0, 1, 0, 0)
  if (paper === 'sepia') blend('multiply', '#f3e4c6')
  if (paper === 'nacht') {
    const other = createEl('canvas')
    other.width = c.width
    other.height = c.height
    const o = other.getContext('2d')!
    o.drawImage(c, 0, 0)
    o.globalCompositeOperation = 'difference'
    o.fillStyle = '#fff'
    o.fillRect(0, 0, c.width, c.height)
    g.globalCompositeOperation = 'luminosity'
    g.drawImage(other, 0, 0)
    blend('multiply', '#d6d1c6')
    blend('lighten', '#17181c')
  }
  g.globalCompositeOperation = 'source-over'
  return c
}

interface Pt { x: number; y: number }
/** A sheet in the air. Its corner `c` is held at `p`, and the paper folds in the middle between the two. */
interface Leaf {
  el: HTMLCanvasElement; ctx: CanvasRenderingContext2D; k: number; mx: number; my: number
  /** -1 when it lies on the left and is turned back. Then everything is drawn as in a mirror. */
  side: 1 | -1
  face: HTMLCanvasElement | null; rev: HTMLCanvasElement | null
  c: Pt; p: Pt; start: Pt; end: Pt; lift: number
  low: number; high: number; dir: number
}
/** The part of a shape on one side of a line through `m`, towards `n`. */
function cut(shape: Pt[], m: Pt, n: Pt): Pt[] {
  const out: Pt[] = [], d = (q: Pt) => (q.x - m.x) * n.x + (q.y - m.y) * n.y
  shape.forEach((a, i) => {
    const b = shape[(i + 1) % shape.length], da = d(a), db = d(b)
    if (da >= 0) out.push(a)
    if (da * db < 0) { const t = da / (da - db); out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }) }
  })
  return out
}
/** Paper doesn't stretch: the held corner can't get further from the spine than it was. */
export function reach(p: Pt, c: Pt, h: number): Pt {
  let q = p
  for (let i = 0; i < 6; i++) for (const y of [0, h]) {
    const r = Math.hypot(c.x, c.y - y), d = Math.hypot(q.x, q.y - y)
    if (d > r) q = { x: (q.x * r) / d, y: y + ((q.y - y) * r) / d }
  }
  return q
}

export class Reader {
  private doc: any
  private cache = new Map<number, Promise<HTMLCanvasElement>>()
  private stage!: HTMLElement
  private book!: HTMLElement
  private sides: HTMLElement[] = []
  private bar!: { text: HTMLElement; slide: HTMLInputElement }
  private page = 1
  private pages = 1
  private two = false
  private w = 0
  private h = 0
  private ratio = 0.7
  private leaf: Leaf | null = null
  /** Set while a sheet falls: the next touch lets it land at once, and what was tapped follows. */
  private falling = false
  private hurry = false
  private next = 0
  private busy = false
  private closed = false
  private raf = 0
  private touched = Date.now()
  private unsaved = 0
  private off: (() => void)[] = []

  constructor(private host: HTMLElement, private plugin: BrainPlugin, private file: TFile, private back: () => void) {}

  async open() {
    const { host, plugin, file } = this, s = plugin.settings.reading
    const top = host.createDiv('brain-row bookbar')
    const tool = (icon: string, name: string, fn: (e: MouseEvent) => void) => { const b = top.createEl('button', { cls: 'brain-tool', attr: { 'aria-label': name } }); setIcon(b, icon); b.onclick = fn; return b }
    tool('arrow-left', 'Zum Regal', this.back)
    top.createEl('b', { cls: 'brain-grow name', text: file.basename })
    tool('message-square-plus', 'Gedanke notieren', () => new ThoughtModal(plugin, file, this.page).open())
    const paper = tool('lamp', 'Papier', (e) => {
      const m = new Menu(), pick = (auto: boolean, p: Paper) => () => { s.auto = auto; s.paper = p; show(); void plugin.saveSettings() }
      m.addItem((i) => i.setTitle('Wie die Lampe').setIcon('lamp').setChecked(s.auto).onClick(pick(true, 'hell')))
      for (const p of Object.keys(PAPERS) as Paper[]) m.addItem((i) => i.setTitle(PAPERS[p][0]).setIcon(PAPERS[p][1]).setChecked(!s.auto && p === s.paper).onClick(pick(false, p)))
      m.showAtMouseEvent(e)
    })
    const show = () => {
      const p = paperOf(s)
      setIcon(paper, s.auto ? 'lamp' : PAPERS[p][1])
      if (this.stage.dataset.paper === p) return
      this.stage.dataset.paper = p
      this.cache.clear()
      if (this.sides.length) void this.settle()
    }
    window.addEventListener('brain-light', show)
    this.off.push(() => window.removeEventListener('brain-light', show))
    this.stage = noSwipe(host.createDiv('brain-stage'))
    show()
    this.book = this.stage.createDiv('brain-book')
    const wait = this.stage.createDiv({ cls: 'brain-dim wait', text: 'Ich schlage das Buch auf …' })
    try { this.doc = await openPdf(plugin.app, file) } catch (e) {
      console.warn('Brain: Buch nicht lesbar', e)
      return void wait.setText('Dieses Buch lässt sich nicht öffnen. Ist es fertig geladen und ohne Passwort?')
    }
    if (this.closed) return void this.doc.destroy()
    this.pages = this.doc.numPages
    const known = s.books[file.path]
    const mine = remember(plugin, file, this.pages, known?.cover ?? await thumb(this.doc))
    mine.last = Date.now()
    this.page = mine.page
    const v = (await this.doc.getPage(Math.min(2, this.pages))).getViewport({ scale: 1 })
    this.ratio = v.width / v.height
    wait.remove()
    if (this.closed) return
    for (const side of ['left', 'right']) this.sides.push(this.book.createDiv(`side ${side}`))
    const foot = host.createDiv('brain-row bookfoot')
    const slide = foot.createEl('input', { type: 'range', attr: { min: '1', max: String(this.pages), 'aria-label': 'Seite' } })
    this.bar = { slide, text: foot.createSpan('brain-dim') }
    slide.oninput = () => this.bar.text.setText(`${slide.value} / ${this.pages}`)
    slide.onchange = () => void this.jump(Number(slide.value))
    this.gestures()
    const size = new ResizeObserver(() => void this.layout())
    size.observe(this.stage)
    const clock = window.setInterval(() => this.tick(), 5000)
    this.off.push(() => size.disconnect(), () => window.clearInterval(clock))
    await this.layout()
  }
  close() {
    if (this.closed) return
    this.closed = true
    cancelAnimationFrame(this.raf)
    this.off.forEach((f) => f())
    this.cache.clear()
    void this.doc?.destroy()
    void this.plugin.saveSettings()
  }

  /** Reading counts while the book is on screen and a page was turned in the last minutes. */
  private tick() {
    if (!this.stage.isShown() || document.hidden || Date.now() - this.touched > 4 * 60_000) return
    const { log } = this.plugin.settings.reading, day = iso()
    log[day] = (log[day] ?? 0) + 5
    void readToday(this.plugin, log[day] / 60).then((done) => { if (done) new Notice('Lesen für heute geschafft. Lies ruhig weiter.') })
    if (++this.unsaved >= 6) { this.unsaved = 0; void this.plugin.saveSettings() }
  }

  // ---------- pages ----------
  /** The first page on screen. With two pages side by side the cover lies alone on the right. */
  private first(p = this.page) { return this.two ? p - (p % 2) : p }
  private get step() { return this.two ? 2 : 1 }
  private can(dir: number) { const n = this.first() + dir * this.step; return dir > 0 ? n <= this.pages : n + this.step > 1 }
  private render(n: number) {
    if (n < 1 || n > this.pages) return Promise.resolve(null)
    let c = this.cache.get(n)
    if (!c) {
      const k = Math.min(2, window.devicePixelRatio || 1)
      c = pdfPage(this.doc, n, this.w * k, this.h * k).then((p) => onPaper(p, paperOf(this.plugin.settings.reading)))
      c.catch(() => this.cache.delete(n))
      this.cache.set(n, c)
    }
    return c
  }
  private async layout() {
    const W = this.stage.clientWidth - 24, H = this.stage.clientHeight - 36
    if (W < 50 || H < 50 || this.closed) return
    const two = W > H * 1.05, w = Math.floor(Math.min(H * this.ratio, W / (two ? 2 : 1))), h = Math.floor(w / this.ratio)
    if (two === this.two && w === this.w && h === this.h) return
    this.drop()
    Object.assign(this, { two, w, h })
    this.cache.clear()
    this.book.toggleClass('two', two)
    this.book.style.width = `${w * (two ? 2 : 1)}px`
    this.book.style.height = `${h}px`
    await this.settle()
  }
  private async side(i: number, n: number) {
    const el = this.sides[i], c = await this.render(n).catch(() => null)
    if (this.closed) return
    el.toggleClass('blank', n < 1 || n > this.pages)
    el.dataset.n = String(n)
    if (!c) return void el.empty()
    let own = el.querySelector('canvas')
    if (!own) own = el.createEl('canvas')
    own.width = c.width
    own.height = c.height
    own.getContext('2d')!.drawImage(c, 0, 0)
  }
  /** Lays the pages down where they belong, and gets the neighbours ready. */
  private async settle() {
    const a = this.first()
    await (this.two ? Promise.all([this.side(0, a), this.side(1, a + 1)]) : this.side(1, a))
    if (this.closed) return
    const s = this.plugin.settings.reading.books[this.file.path], shown = Math.min(this.pages, this.two ? a + 1 : a)
    if (s) { s.page = shown; s.last = Date.now() }
    this.bar.slide.value = String(shown)
    this.bar.text.setText(this.two && a > 0 && a < this.pages ? `${a}–${a + 1} / ${this.pages}` : `${shown} / ${this.pages}`)
    for (const n of [...this.cache.keys()]) if (n < a - 3 || n > a + 5) this.cache.delete(n)
    for (const n of [a + 2, a + 3, a - 1, a - 2, ...(this.two ? [] : [a + 1])]) void this.render(n).catch(() => null)
  }
  private async jump(n: number) {
    if (this.busy) return
    this.touched = Date.now()
    this.page = Math.min(this.pages, Math.max(1, n))
    await this.settle()
  }

  // ---------- turning ----------
  private drop() { cancelAnimationFrame(this.raf); this.leaf?.el.remove(); this.leaf = null; this.busy = this.falling = this.hurry = false }
  /** Lifts a sheet where it is touched. `y` runs from 0 at the top to 1 at the bottom, near a corner it takes the corner. */
  private async raise(dir: number, y: number) {
    const a = this.first(), b = a + dir * this.step, low = Math.min(a, b), high = Math.max(a, b), { w, h, two } = this
    const front = await this.render(two ? low + 1 : low).catch(() => null), back = two ? await this.render(high).catch(() => null) : null
    // What lies below: the page the sheet uncovers, and the one it will cover.
    if (two) await Promise.all([this.side(0, low), this.side(1, high + 1)])
    else await this.side(1, high)
    if (this.closed) return false
    const side = two && dir < 0 ? -1 : 1, corner = y < 0.36 ? 0 : y > 0.64 ? 1 : y, c = { x: w, y: corner * h }, far = { x: -w, y: c.y }
    const el = createEl('canvas', 'leaf'), k = Math.min(2, window.devicePixelRatio || 1)
    // Folded paper sticks out over the book, so there is room around it.
    const mx = Math.round((this.stage.clientWidth - this.book.clientWidth) / 2) + 14, my = Math.round((this.stage.clientHeight - h) / 2) + 44
    const W = this.book.clientWidth + 2 * mx, H = h + 2 * my
    el.width = W * k
    el.height = H * k
    Object.assign(el.style, { left: `${-mx}px`, top: `${-my}px`, width: `${W}px`, height: `${H}px` })
    const start = !two && dir < 0 ? far : c
    this.leaf = {
      el, ctx: el.getContext('2d')!, k, mx, my, side, face: side > 0 ? front : back, rev: side > 0 ? back : front,
      c, p: { ...start }, start, end: start === c ? far : c, lift: corner === 0 ? 0.17 : corner === 1 ? -0.17 : 0, low, high, dir,
    }
    this.draw()
    this.book.append(el)
    return true
  }
  private draw() {
    const l = this.leaf
    if (!l) return
    const { ctx, side, c, k } = l, { w, h, two } = this
    const at = Math.min(1, Math.max(0, (w - l.p.x) / (2 * w)))
    // A corner always comes up a little, which folds it into a triangle.
    const p = reach({ x: l.p.x, y: l.p.y + l.lift * h * Math.sin(Math.PI * at) }, c, h)
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, l.el.width, l.el.height)
    ctx.setTransform(k * side, 0, 0, k, (l.mx + (two ? w : 0)) * k, l.my * k)
    const page = [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }], len = Math.hypot(c.x - p.x, c.y - p.y)
    const paper = { hell: '#fffefb', sepia: '#f3e4c6', nacht: '#17181c' }[paperOf(this.plugin.settings.reading)]
    const path = (q: Pt[]) => { ctx.beginPath(); q.forEach((x, i) => (i ? ctx.lineTo(x.x, x.y) : ctx.moveTo(x.x, x.y))); ctx.closePath() }
    const print = (img: HTMLCanvasElement | null, flip: boolean) => {
      ctx.fillStyle = paper
      ctx.fillRect(0, 0, w, h)
      if (img) { ctx.save(); if (flip) { ctx.translate(w, 0); ctx.scale(-1, 1) } ctx.drawImage(img, 0, 0, w, h); ctx.restore() }
      const g = ctx.createLinearGradient(0, 0, w * 0.09, 0)
      g.addColorStop(0, 'rgba(0,0,0,0.26)')
      g.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = g
      ctx.fillRect(0, 0, w * 0.09, h)
    }
    if (len < 0.5) return void print(l.face, side < 0)
    const m = { x: (c.x + p.x) / 2, y: (c.y + p.y) / 2 }, n = { x: (c.x - p.x) / len, y: (c.y - p.y) / len }
    /** Shade across the fold, from `a` to `b` units away from it towards the corner. */
    const shade = (a: number, b: number, stops: [number, string][]) => {
      const g = ctx.createLinearGradient(m.x + n.x * a, m.y + n.y * a, m.x + n.x * b, m.y + n.y * b)
      for (const [t, col] of stops) g.addColorStop(t, col)
      ctx.fillStyle = g
      ctx.fillRect(-w - 40, -h, 2 * w + 80, 3 * h)
    }
    const flat = cut(page, m, { x: -n.x, y: -n.y }), over = cut(page, m, n), soft = Math.min(1, len / 60)
    const mirror = (q: Pt) => { const d = 2 * ((q.x - m.x) * n.x + (q.y - m.y) * n.y); return { x: q.x - d * n.x, y: q.y - d * n.y } }, flap = over.map(mirror)
    // The page below lies in the shadow of the fold.
    if (over.length > 2) {
      ctx.save()
      path(over)
      ctx.clip()
      shade(0, Math.min(w * 0.35, len * 0.6 + 14), [[0, `rgba(0,0,0,${0.42 * soft})`], [0.35, `rgba(0,0,0,${0.15 * soft})`], [1, 'rgba(0,0,0,0)']])
      ctx.restore()
    }
    if (flat.length > 2) {
      ctx.save()
      path(flat)
      ctx.clip()
      print(l.face, side < 0)
      ctx.restore()
    }
    if (flap.length > 2) {
      ctx.save()
      // On its way out a single page fades away.
      if (!two && at > 0.7) ctx.globalAlpha = Math.max(0, 1 - (at - 0.7) / 0.3)
      ctx.lineJoin = 'round'
      path(flap)
      for (const [wide, dark] of [[34, 0.035], [22, 0.05], [12, 0.07], [5, 0.09]]) { ctx.lineWidth = wide * soft; ctx.strokeStyle = `rgba(0,0,0,${dark})`; ctx.stroke() }
      ctx.clip()
      ctx.save()
      ctx.transform(1 - 2 * n.x * n.x, -2 * n.x * n.y, -2 * n.x * n.y, 1 - 2 * n.y * n.y, 2 * (m.x * n.x + m.y * n.y) * n.x, 2 * (m.x * n.x + m.y * n.y) * n.y)
      print(l.rev, side > 0)
      // Print shines through a page that has nothing on its back.
      if (!two && l.face) { ctx.globalAlpha *= 0.09; ctx.drawImage(l.face, 0, 0, w, h) }
      ctx.restore()
      // Round at the fold: dark at the edge, a gleam, and flat again.
      const bend = Math.min(w * 0.3, len * 0.42)
      shade(0, -bend, [[0, `rgba(0,0,0,${0.34 * soft})`], [0.16, 'rgba(0,0,0,0.1)'], [0.34, 'rgba(255,255,255,0.22)'], [0.62, 'rgba(0,0,0,0.07)'], [1, 'rgba(0,0,0,0)']])
      ctx.restore()
    }
  }
  /** Lets the sheet fall to where it was going, or back. */
  private async land(done: boolean, ms: number, held: boolean) {
    const l = this.leaf!, from = { ...l.p }, to = done ? l.end : l.start, t0 = performance.now()
    cancelAnimationFrame(this.raf)
    this.falling = true
    await new Promise<void>((over) => {
      const go = (t: number) => {
        if (this.closed || this.leaf !== l) return over()
        const x = this.hurry ? 1 : Math.min(1, Math.max(0, (t - t0) / ms)), e = held ? 1 - (1 - x) ** 3 : 0.5 - Math.cos(Math.PI * x) / 2
        l.p = { x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e }
        this.draw()
        if (x < 1) this.raf = requestAnimationFrame(go); else over()
      }
      this.raf = requestAnimationFrame(go)
    })
    if (this.closed || this.leaf !== l) return
    this.page = Math.max(1, done === l.dir > 0 ? l.high : l.low)
    await this.settle()
    if (this.leaf === l) this.drop()
    const next = this.next
    this.next = 0
    if (next) void this.turn(next)
  }
  async turn(dir: number, y = 1) {
    // Impatient taps are not lost: the sheet in the air lands, and the next one follows.
    if (this.busy) { if (this.falling) { this.hurry = true; this.next = dir } return }
    if (!this.can(dir)) return
    this.busy = true
    this.touched = Date.now()
    if (await this.raise(dir, y)) await this.land(true, 680, false)
    else this.busy = false
  }
  private gestures() {
    let g: { x: number; y: number; t: number; id: number; dir: number; now: Pt; ready: boolean; up: boolean } | null = null
    const s = this.stage
    /** The paper follows the finger with a tiny delay, which takes out every jerk. */
    const follow = () => {
      const l = this.leaf
      if (!g || !l || !g.ready || g.up) return
      const pull = this.two ? 1 : 1.7, x = l.start.x + (g.now.x - g.x) * l.side * pull, y = l.start.y + (g.now.y - g.y)
      const dx = Math.min(this.w, Math.max(-this.w, x)) - l.p.x, dy = y - l.p.y
      if (Math.abs(dx) + Math.abs(dy) > 0.3) { l.p = { x: l.p.x + dx * 0.42, y: l.p.y + dy * 0.42 }; this.draw() }
      this.raf = requestAnimationFrame(follow)
    }
    const finish = () => {
      const d = g!, l = this.leaf!, moved = (d.x - d.now.x) * d.dir, fast = moved / Math.max(1, performance.now() - d.t) > 0.35
      g = null
      const left = Math.abs(l.end.x - l.p.x) / (2 * this.w), go = 1 - left > 0.3 || (fast && moved > 25)
      void this.land(go, 200 + 420 * (go ? left : 1 - left), true)
    }
    s.onpointerdown = (e) => {
      if (g) return
      if (this.falling) this.hurry = true
      g = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId, dir: 0, now: { x: e.clientX, y: e.clientY }, ready: false, up: false }
      s.setPointerCapture(e.pointerId)
    }
    s.onpointermove = (e) => {
      if (!g || e.pointerId !== g.id || g.up) return
      g.now = { x: e.clientX, y: e.clientY }
      if (g.dir || this.busy) return
      const dx = g.x - e.clientX
      if (Math.abs(dx) < 7 || !this.can(Math.sign(dx))) return
      g.dir = Math.sign(dx)
      this.busy = true
      this.touched = Date.now()
      const b = this.book.getBoundingClientRect()
      void this.raise(g.dir, (g.y - b.top) / b.height).then((ok) => {
        if (!ok || !g) { this.drop(); return }
        g.ready = true
        if (g.up) finish(); else follow()
      })
    }
    s.onpointerup = s.onpointercancel = (e) => {
      if (!g || e.pointerId !== g.id) return
      if (g.dir) { g.up = true; if (g.ready) finish(); return }
      const still = Math.hypot(e.clientX - g.x, e.clientY - g.y) < 10, b = s.getBoundingClientRect(), at = (e.clientX - b.left) / b.width
      g = null
      if (still && e.type === 'pointerup' && (at > 0.6 || at < 0.4)) void this.turn(at > 0.6 ? 1 : -1, e.clientY < b.top + b.height * 0.36 ? 0 : 1)
    }
    const key = (e: KeyboardEvent) => { if (s.isShown() && !/^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName ?? '')) { if (e.key === 'ArrowRight') void this.turn(1); if (e.key === 'ArrowLeft') void this.turn(-1) } }
    document.addEventListener('keydown', key)
    this.off.push(() => document.removeEventListener('keydown', key))
  }
}

/** Something worth remembering, kept with its page in a note next to the book. */
class ThoughtModal extends Modal {
  constructor(private plugin: BrainPlugin, private file: TFile, private page: number) { super(plugin.app) }
  onOpen() {
    const { app, contentEl: el, file } = this, n = this.plugin.settings.reading.books[file.path]?.page ?? this.page
    this.modalEl.addClass('brain-sheet')
    el.addClass('brain-app', 'brain-modal')
    this.titleEl.setText(`Gedanke zu Seite ${n}`)
    const t = el.createEl('textarea', { cls: 'brain-setup', attr: { placeholder: 'Was ist passiert? Was fällt dir auf? Gut für Deutsch.' } })
    const row = el.createDiv('brain-row end')
    row.createEl('button', { cls: 'brain-btn main', text: 'Merken' }).onclick = async () => {
      const say = t.value.trim().replace(/\s*\n\s*/g, ' ')
      if (!say) return
      await appendTo(app, `${SHELF}/${file.basename} Gedanken.md`, `- [[${file.path}#page=${n}|S. ${n}]]: ${say}`, `# ${file.basename}\n\n`)
      this.close()
      new Notice('Gemerkt.')
    }
    window.setTimeout(() => t.focus(), 50)
  }
  onClose() { this.contentEl.empty() }
}
