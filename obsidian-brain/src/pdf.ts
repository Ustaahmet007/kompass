import { App, TFile, loadPdfJs } from 'obsidian'
import { filesOf } from './data'

const MAX_SIZE = 100 * 1024 * 1024

export async function openPdf(app: App, f: TFile) {
  return (await loadPdfJs()).getDocument({ data: new Uint8Array(await app.vault.readBinary(f)) }).promise
}
/** Draws page n as large as fits into the given size. */
export async function pdfPage(doc: any, n: number, width: number, height = Infinity) {
  const page = await doc.getPage(n)
  const full = page.getViewport({ scale: 1 })
  const viewport = page.getViewport({ scale: Math.min(width / full.width, height / full.height) })
  const c = document.createElement('canvas')
  c.width = Math.round(viewport.width)
  c.height = Math.round(viewport.height)
  await page.render({ canvasContext: c.getContext('2d')!, viewport }).promise
  return c
}

/** Draws only a part of page n, on which the whole page is `width` units wide. */
export async function pdfPart(doc: any, n: number, width: number, p: { k: number; x: number; y: number; w: number; h: number }) {
  const page = await doc.getPage(n)
  const scale = (width * p.k) / page.getViewport({ scale: 1 }).width
  const c = document.createElement('canvas')
  c.width = Math.round(p.w * p.k)
  c.height = Math.round(p.h * p.k)
  await page.render({ canvasContext: c.getContext('2d')!, viewport: page.getViewport({ scale, offsetX: -p.x * p.k, offsetY: -p.y * p.k }) }).promise
  return c
}

/** `text` has one line per page. `ink`: exported on an iPad, so the text may be handwriting that was recognised with mistakes. */
export interface Entry { mtime: number; pages: number; text: string; ink: boolean }
/** Next to no text: photos, a scan, or handwriting that nobody has recognised. */
export const isScan = (e: Entry) => e.text.replace(/\s/g, '').length < e.pages * 20

/** Text of PDFs, kept in memory and in a small index file so that each PDF is read only once. */
export class PdfIndex {
  private map: Record<string, Entry> = {}
  private loading?: Promise<void>
  private queue: Promise<unknown> = Promise.resolve()
  private changed = false
  private saved = 0
  constructor(private app: App, private path: string) {}

  /** Null if the PDF can't be read. `onRead` is called when it isn't in the index yet, which takes a moment. */
  async get(f: TFile, onRead?: () => void): Promise<Entry | null> {
    await (this.loading ??= this.load())
    const known = () => (this.map[f.path]?.mtime === f.stat.mtime ? this.map[f.path] : null)
    if (known()) return known()
    onRead?.()
    // Strictly one after the other: several big PDFs at once can be too much for an iPad.
    const job = this.queue.then(() => known() ?? this.read(f))
    this.queue = job.catch(() => null)
    return job
  }
  private async read(f: TFile): Promise<Entry | null> {
    if (f.stat.size > MAX_SIZE) return null
    const { mtime } = f.stat
    let text = '', pages = 0, ink = false
    try {
      const doc = await openPdf(this.app, f)
      try {
        // Goodnotes puts the handwriting it recognised into the PDF as invisible text.
        const { info } = await doc.getMetadata()
        ink = /Quartz PDFContext|goodnotes|notability/i.test(`${info?.Producer} ${info?.Creator}`)
        for (pages = 0; pages < doc.numPages; pages++) {
          const { items } = await (await doc.getPage(pages + 1)).getTextContent()
          text += items.map((x: { str?: string; hasEOL?: boolean }) => (x.str ?? '') + (x.hasEOL ? ' ' : '')).join('').replace(/\s+/g, ' ') + '\n'
        }
      } finally {
        await doc.destroy()
      }
    } catch (e) {
      console.warn('Brain: PDF nicht lesbar', f.path, e)
      return null // not remembered: the file may just not have been downloaded yet
    }
    this.changed = true
    this.map[f.path] = { mtime, pages, text, ink }
    // iPadOS may end the app in the middle of a big vault. Next time it continues from here.
    if (Date.now() - this.saved > 5000) await this.save()
    return this.map[f.path]
  }
  ready() { return (this.loading ??= this.load()) }
  /** How many pages a file has. Where nobody has counted yet, its size gives a rough idea. */
  pages(f: TFile) {
    const known = this.map[f.path]?.pages
    return known || Math.max(1, Math.round(f.stat.size / (f.extension === 'pdf' ? 250_000 : f.extension === 'md' ? 2500 : 60_000)))
  }
  /** A PDF that was moved doesn't have to be read again. */
  moved(from: string, to: string) {
    if (!this.map[from]) return
    this.map[to] = this.map[from]
    delete this.map[from]
    this.changed = true
  }
  /** PDFs the last search could only judge by their name: handwriting, scans, and files that can't be read. */
  scans(): { file: TFile; pages?: number }[] {
    return filesOf(this.app).filter((f) => f.extension === 'pdf' && (!this.map[f.path] || isScan(this.map[f.path])))
      .map((file) => ({ file, pages: this.map[file.path]?.pages }))
  }
  private async load() {
    try {
      if (await this.app.vault.adapter.exists(this.path)) this.map = JSON.parse(await this.app.vault.adapter.read(this.path)) ?? {}
    } catch {
      this.map = {}
    }
  }
  async save() {
    if (!this.changed) return
    this.changed = false
    this.saved = Date.now()
    for (const p of Object.keys(this.map)) if (!this.app.vault.getAbstractFileByPath(p)) delete this.map[p]
    try {
      await this.app.vault.adapter.write(this.path, JSON.stringify(this.map))
    } catch (e) {
      this.changed = true // the search works without the file, it only has to read the PDFs again next time
      console.warn('Brain: PDF-Verzeichnis nicht gespeichert', e)
    }
  }
}
