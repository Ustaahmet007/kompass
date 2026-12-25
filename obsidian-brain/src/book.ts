// The bookshelf, and a book whose pages turn under the finger. Books are PDFs in the folder "Bücher".
import { Menu, Modal, Notice, TFile, setIcon } from 'obsidian'
import { appendTo, chooseFiles, ensureFolder, filesOf, freePath, iso, noSwipe } from './data'
import { readToday } from './day'
import { openPdf, pdfPage } from './pdf'
import type BrainPlugin from './main'

export const SHELF = 'Bücher'
export interface Reading {
  /** For each book the page, how many it has, when it was last open, and a small picture of its cover. */
  books: Record<string, { page: number; pages: number; last: number; cover: string }>
  /** Seconds read on each day. */
  log: Record<string, number>
  paper: Paper
}
const PAPERS = { hell: ['Hell', 'sun'], sepia: ['Sepia', 'sunset'], nacht: ['Nacht', 'moon'] } as const
type Paper = keyof typeof PAPERS
export const readingDefaults = (): Reading => ({ books: {}, log: {}, paper: 'hell' })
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

/** Strips a page is made of while it turns. Their small angles add up to a bent sheet of paper. */
const STRIPS = 18
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)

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
  /** A sheet that is in the air: `at` runs from 0, lying on the right, to 1, lying on the left. */
  private leaf: { el: HTMLElement; strips: HTMLElement[]; shades: HTMLElement[]; at: number; from: number; to: number } | null = null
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
    const paper = tool(PAPERS[s.paper][1], 'Papier', (e) => {
      const m = new Menu()
      for (const p of Object.keys(PAPERS) as Paper[]) m.addItem((i) => i.setTitle(PAPERS[p][0]).setIcon(PAPERS[p][1]).setChecked(p === s.paper).onClick(() => { s.paper = p; this.stage.dataset.paper = p; setIcon(paper, PAPERS[p][1]); void plugin.saveSettings() }))
      m.showAtMouseEvent(e)
    })
    this.stage = noSwipe(host.createDiv('brain-stage'))
    this.stage.dataset.paper = s.paper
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
      c = pdfPage(this.doc, n, this.w * k, this.h * k)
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
  private drop() { cancelAnimationFrame(this.raf); this.leaf?.el.remove(); this.leaf = null; this.busy = false }
  /** Lifts a sheet. Going back is the same sheet the other way round. */
  private async lift(dir: number) {
    const a = this.first(), b = a + dir * this.step, low = Math.min(a, b), high = Math.max(a, b)
    const front = await this.render(this.two ? low + 1 : low).catch(() => null), under = this.two ? high : 0
    const back = this.two ? await this.render(under).catch(() => null) : null
    const el = createDiv('leaf'), strips: HTMLElement[] = [], shades: HTMLElement[] = [], sw = this.w / STRIPS
    let host = el
    for (let i = 0; i < STRIPS; i++) {
      const s = host.createDiv('strip')
      s.style.width = `${sw}px`
      s.style.left = i ? `${sw}px` : '0'
      for (const [face, c] of [['front', front], ['back', back]] as const) {
        const f = s.createDiv(`face ${face}`)
        if (c) {
          const cut = f.createEl('canvas'), k = c.width / this.w, x = face === 'front' ? i * sw : this.w - (i + 1) * sw
          cut.width = Math.ceil((sw + 1) * k)
          cut.height = c.height
          cut.getContext('2d')!.drawImage(c, face === 'front' ? x * k : (x - 1) * k, 0, cut.width, c.height, 0, 0, cut.width, c.height)
        }
        shades.push(f.createDiv('shade'))
      }
      strips.push(s)
      host = s
    }
    // What lies below: the page the sheet uncovers, and the one it will cover.
    if (this.two) await Promise.all([this.side(0, low), this.side(1, high + 1)])
    else await this.side(1, high)
    if (this.closed) return false
    this.leaf = { el, strips, shades, at: dir > 0 ? 0 : 1, from: a, to: b }
    this.pose(this.leaf.at)
    this.book.append(el)
    return true
  }
  private pose(at: number) {
    const l = this.leaf
    if (!l) return
    l.at = at
    // The outer edge goes ahead and the paper follows in a bow.
    const up = Math.sin(Math.PI * at), bow = 62 * up
    let sum = 0
    l.strips.forEach((s, i) => {
      const deg = i ? -bow / (STRIPS - 1) : -180 * at + bow / 2
      sum += deg
      s.style.transform = `rotateY(${deg}deg)`
      // Each strip shades towards the next one, so that no edges show.
      const dark = (d: number) => `rgba(20, 16, 10, ${(0.26 * Math.abs(Math.sin((d * Math.PI) / 180))).toFixed(3)})`, a = dark(sum), b = dark(sum - bow / (STRIPS - 1))
      l.shades[i * 2].style.background = `linear-gradient(90deg, ${a}, ${b})`
      l.shades[i * 2 + 1].style.background = `linear-gradient(270deg, ${a}, ${b})`
    })
    this.book.style.setProperty('--lift', up.toFixed(3))
    if (!this.two) l.el.style.opacity = String(at < 0.6 ? 1 : 1 - (at - 0.6) / 0.4)
  }
  /** Lets the sheet fall to one side. */
  private fall(to: 0 | 1, ms: number) {
    const from = this.leaf!.at, t0 = performance.now()
    return new Promise<void>((done) => {
      const go = (t: number) => {
        if (this.closed || !this.leaf) return done()
        const x = Math.min(1, Math.max(0, (t - t0) / ms))
        this.pose(from + (to - from) * (from === 0 || from === 1 ? ease(x) : 1 - (1 - x) ** 2))
        if (x < 1) this.raf = requestAnimationFrame(go); else done()
      }
      this.raf = requestAnimationFrame(go)
    })
  }
  private async land(to: 0 | 1, ms: number) {
    const l = this.leaf!, [low, high] = [Math.min(l.from, l.to), Math.max(l.from, l.to)]
    await this.fall(to, ms)
    if (this.closed || this.leaf !== l) return
    this.page = Math.max(1, to ? high : low)
    await this.settle()
    if (this.leaf === l) this.drop()
  }
  async turn(dir: number) {
    if (this.busy || !this.can(dir)) return
    this.busy = true
    this.touched = Date.now()
    if (await this.lift(dir)) await this.land(dir > 0 ? 1 : 0, 720)
    this.busy = false
  }
  private gestures() {
    let g: { x: number; y: number; t: number; id: number; dir: number; now: number; ready: boolean; up: boolean } | null = null
    const s = this.stage
    const place = () => {
      if (!g || !this.leaf) return
      const wide = this.w * (this.two ? 2 : 1.1), moved = Math.min(1, Math.max(0, ((g.x - g.now) * g.dir) / wide))
      this.pose(g.dir > 0 ? moved : 1 - moved)
    }
    const finish = () => {
      const d = g!, moved = (d.x - d.now) * d.dir, fast = moved / Math.max(1, performance.now() - d.t) > 0.35
      g = null
      const go = moved > this.w * 0.45 || (fast && moved > 25), to = (go ? d.dir > 0 : d.dir < 0) ? 1 : 0
      void this.land(to, 160 + 380 * Math.abs(to - this.leaf!.at)).finally(() => { this.busy = false })
    }
    s.onpointerdown = (e) => { if (!g && !this.busy) { g = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId, dir: 0, now: e.clientX, ready: false, up: false }; s.setPointerCapture(e.pointerId) } }
    s.onpointermove = (e) => {
      if (!g || e.pointerId !== g.id || g.up) return
      g.now = e.clientX
      if (!g.dir) {
        const dx = g.x - e.clientX
        if (Math.abs(dx) < 10 || !this.can(Math.sign(dx))) return
        g.dir = Math.sign(dx)
        this.busy = true
        this.touched = Date.now()
        void this.lift(g.dir).then((ok) => { if (!ok || !g) { this.busy = false; return } g.ready = true; place(); if (g.up) finish() })
      }
      if (g.ready) place()
    }
    s.onpointerup = s.onpointercancel = (e) => {
      if (!g || e.pointerId !== g.id) return
      if (g.dir) { g.up = true; if (g.ready) finish(); return }
      const still = Math.hypot(e.clientX - g.x, e.clientY - g.y) < 10, b = s.getBoundingClientRect(), at = (e.clientX - b.left) / b.width
      g = null
      if (still && e.type === 'pointerup' && (at > 0.6 || at < 0.4)) void this.turn(at > 0.6 ? 1 : -1)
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
