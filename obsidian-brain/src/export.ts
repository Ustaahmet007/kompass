// Handwritten notes as real PDFs: strokes stay sharp lines, and of a PDF behind them the text stays searchable. And a backup of everything.
import { App, Modal, Notice, Setting, TFile } from 'obsidian'
import {
  LineCapStyle, LineJoinStyle, PDFDocument, PDFImage, PDFOperator, PDFPage, appendBezierCurve, concatTransformationMatrix, lineTo, moveTo, popGraphicsState, pushGraphicsState,
  StandardFonts, beginText, drawObject, endText, setFillingRgbColor, setFontAndSize, setGraphicsState, setLineCap, setLineJoin, setLineWidth, setStrokingRgbColor, setTextMatrix, showText, stroke,
} from 'pdf-lib'
import { EXPORT, INK_EXT, ensureFolder, filesOf, freePath, iso, sourceOf } from './data'
import { openPdf, pdfPage } from './pdf'
import { Page, Paper, Stroke, Text, W, penWidth, read } from './strokes'
import { BASE, LINE, drawTexts, heightOf, linesOf } from './text'
import type BrainPlugin from './main'

const A4_WIDTH = 595.28
const num = (n: number) => Math.round(n * 100) / 100
const rgb = (hex: string) => [1, 3, 5].map((i) => num(parseInt(hex.slice(i, i + 2), 16) / 255)) as [number, number, number]

/** The same curves as on the screen (see segments in ink.ts). */
function strokeOps(s: Stroke): PDFOperator[] {
  const p = s.p, out: PDFOperator[] = [setStrokingRgbColor(...rgb(s.c))]
  // A line without length and with round ends is a dot.
  if (p.length === 3) return [...out, setLineWidth(num(s.t === 'marker' ? s.w : penWidth(s, p[2]))), moveTo(p[0], p[1]), lineTo(p[0], p[1]), stroke()]
  let width = 0, x = p[0], y = p[1]
  for (let i = 3; i < p.length; i += 3) {
    const [x0, y0, x1, y1] = [p[i - 3], p[i - 2], p[i], p[i + 1]]
    const w = s.t === 'marker' ? s.w : penWidth(s, (p[i - 1] + p[i + 2]) / 2)
    if (w !== width) {
      if (width) out.push(stroke())
      out.push(setLineWidth(num(width = w)), moveTo(num(x), num(y)))
    }
    const last = i + 3 >= p.length, ex = last ? x1 : (x0 + x1) / 2, ey = last ? y1 : (y0 + y1) / 2
    // PDF only knows cubic curves.
    out.push(appendBezierCurve(num(x + (2 / 3) * (x0 - x)), num(y + (2 / 3) * (y0 - y)), num(ex + (2 / 3) * (x0 - ex)), num(ey + (2 / 3) * (y0 - ey)), num(ex), num(ey)))
    x = ex
    y = ey
  }
  return [...out, stroke()]
}
/** Typed text stays text. Signs the built-in font of PDFs doesn't have, like Ω, come as a picture. */
async function textOps(out: PDFDocument, to: PDFPage, t: Text): Promise<PDFOperator[]> {
  const font = await out.embedFont(t.b ? StandardFonts.HelveticaBold : StandardFonts.Helvetica)
  try {
    const rows = linesOf(t).map((l) => font.encodeText(l)), name = to.node.newFontDictionary(font.name, font.ref)
    return [beginText(), setFillingRgbColor(...rgb(t.c)), setFontAndSize(name, t.z), ...rows.flatMap((r, i) => [setTextMatrix(1, 0, 0, -1, t.x, num(t.y + (i * LINE + BASE) * t.z)), showText(r)]), endText()]
  } catch {
    const c = document.createElement('canvas'), k = 3, w = t.w + t.z, h = heightOf(t) + t.z * 0.3
    c.width = Math.ceil(w * k)
    c.height = Math.ceil(h * k)
    const g = c.getContext('2d')!
    g.setTransform(k, 0, 0, k, -t.x * k, -t.y * k)
    drawTexts(g, [t], (x) => x)
    const img = await out.embedPng(c.toDataURL('image/png'))
    c.width = c.height = 0
    return [pushGraphicsState(), concatTransformationMatrix(num(w), 0, 0, -num(h), t.x, num(t.y + h)), drawObject(to.node.newXObject('BrainText', img.ref)), popGraphicsState()]
  }
}
function paperOps(paper: Paper, h: number): PDFOperator[] {
  const out: PDFOperator[] = [setStrokingRgbColor(0.82, 0.86, 0.91), setLineWidth(1)]
  const line = (a: number, b: number, c: number, d: number) => out.push(moveTo(a, b), lineTo(c, d))
  const step = paper === 'liniert' ? 40 : 25
  if (paper === 'leer') return []
  if (paper === 'punkte') {
    out.push(setLineWidth(2))
    for (let y = step; y < h; y += step) for (let x = step; x < W; x += step) line(x, y, x, y)
  } else {
    for (let y = paper === 'liniert' ? 120 : step; y < h; y += step) line(0, y, W, y)
    if (paper === 'kariert') for (let x = step; x < W; x += step) line(x, 0, x, h)
  }
  return [...out, stroke()]
}

const jpeg = (c: HTMLCanvasElement) => new Promise<ArrayBuffer>((ok, no) => c.toBlob((b) => (b ? b.arrayBuffer().then(ok, no) : no(new Error('Bild'))), 'image/jpeg', 0.88))

/** Several notes become one PDF, one after the other. */
export async function inkPdf(app: App, files: TFile[], onPage?: (nr: number, of: number) => void): Promise<Uint8Array> {
  const out = await PDFDocument.create()
  out.setTitle(files.length === 1 ? files[0].basename : 'Mitschriften')
  out.setProducer('Brain')
  const docs = await Promise.all(files.map(async (f) => { const d = await app.vault.read(f); return d.trim() ? read(d) : null }))
  const total = docs.reduce((n, d) => n + (d?.pages.length ?? 0), 0)
  let nr = 0
  for (const doc of docs) {
    if (!doc) continue
    const sources = new Map<string, { js: any; pages: Map<number, PDFPage> }>()
    try {
      for (const path of new Set(doc.pages.flatMap((p) => (p.bg?.page ? [p.bg.file] : [])))) {
        const f = sourceOf(app, path), pages = new Map<number, PDFPage>()
        try {
          const lib = await PDFDocument.load(await app.vault.readBinary(f))
          const wanted = [...new Set(doc.pages.flatMap((p) => (p.bg?.file === path && p.bg.page ? [p.bg.page] : [])))]
          // All at once, so that fonts and pictures the pages share are only taken over once.
          ;(await out.copyPages(lib, wanted.map((n) => n - 1))).forEach((p, i) => pages.set(wanted[i], p))
        } catch (e) { console.warn('Brain: Seiten werden als Bild übernommen', path, e) } // locked or unusual PDFs
        sources.set(path, { js: await openPdf(app, f), pages })
      }
      for (const page of doc.pages) {
        onPage?.(++nr, total)
        await addPage(app, out, page, doc.paper, page.bg ? sources.get(page.bg.file) : undefined)
      }
    } finally {
      for (const s of sources.values()) await s.js.destroy()
    }
  }
  if (!out.getPageCount()) out.addPage([A4_WIDTH, 841.89])
  return out.save()
}
async function addPage(app: App, out: PDFDocument, page: Page, paper: Paper, src?: { js: any; pages: Map<number, PDFPage> }) {
  const k = A4_WIDTH / W, height = page.h * k
  let to: PDFPage, matrix = [k, 0, 0, -k, 0, height]
  const ready = page.bg?.page ? src?.pages.get(page.bg.page) : undefined
  if (ready) {
    src!.pages.delete(page.bg!.page!) // the same page a second time comes as a picture
    to = out.addPage(ready)
    // From our units to those of the original, whichever way it is rotated or cut.
    const js = await src!.js.getPage(page.bg!.page), [a, b, c, d, e, f] = js.getViewport({ scale: W / js.getViewport({ scale: 1 }).width }).transform, det = a * d - b * c
    matrix = [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det]
  } else {
    to = out.addPage([A4_WIDTH, height])
    if (page.bg) {
      let img: PDFImage
      if (page.bg.page) img = await out.embedJpg(await jpeg(await pdfPage(src!.js, page.bg.page, 1650)))
      else {
        const el = new Image()
        el.src = app.vault.getResourcePath(sourceOf(app, page.bg.file))
        await el.decode()
        const c = document.createElement('canvas'), z = Math.min(1, 2000 / el.naturalWidth)
        c.width = Math.round(el.naturalWidth * z)
        c.height = Math.round(el.naturalHeight * z)
        const g = c.getContext('2d')!
        g.fillStyle = '#fff'
        g.fillRect(0, 0, c.width, c.height)
        g.drawImage(el, 0, 0, c.width, c.height)
        img = await out.embedJpg(await jpeg(c))
        c.width = c.height = 0
      }
      to.drawImage(img, { x: 0, y: 0, width: A4_WIDTH, height })
    }
  }
  const texts: PDFOperator[] = []
  for (const t of page.x ?? []) texts.push(...(await textOps(out, to, t)))
  const see = page.s.some((s) => s.t === 'marker') ? to.node.newExtGState('BrainMarker', out.context.obj({ Type: 'ExtGState', CA: 0.38 })) : null
  to.pushOperators(
    pushGraphicsState(), concatTransformationMatrix(...(matrix as [number, number, number, number, number, number])), setLineCap(LineCapStyle.Round), setLineJoin(LineJoinStyle.Round),
    ...(page.bg ? [] : paperOps(paper, page.h)),
    ...texts,
    ...page.s.flatMap((s) => (s.t === 'marker' ? [pushGraphicsState(), setGraphicsState(see!), ...strokeOps(s), popGraphicsState()] : strokeOps(s))),
    popGraphicsState(),
  )
}

// ---------- backup ----------
const CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0 })
function crc32(b: Uint8Array) {
  let c = 0xffffffff
  for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
/** A ZIP written piece by piece, so that a big vault never has to fit into memory. Nothing is compressed: PDFs already are. */
class Zip {
  private at = 0
  private list: Uint8Array[] = []
  private n = 0
  constructor(private put: (b: Uint8Array) => Promise<void>) {}
  private head(size: number, fill: (v: DataView) => void, ...rest: Uint8Array[]) {
    const h = new Uint8Array(size + rest.reduce((s, r) => s + r.length, 0))
    fill(new DataView(h.buffer))
    let at = size
    for (const r of rest) { h.set(r, at); at += r.length }
    return h
  }
  async add(path: string, data: Uint8Array, time: number) {
    const name = new TextEncoder().encode(path), crc = crc32(data), d = new Date(time), start = this.at
    const common = (v: DataView, o: number) => {
      v.setUint16(o, 20, true); v.setUint16(o + 2, 0x800, true) // names are UTF-8
      v.setUint16(o + 6, (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), true)
      v.setUint16(o + 8, ((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(), true)
      v.setUint32(o + 10, crc, true); v.setUint32(o + 14, data.length, true); v.setUint32(o + 18, data.length, true); v.setUint16(o + 22, name.length, true)
    }
    const piece = this.head(30, (v) => { v.setUint32(0, 0x04034b50, true); common(v, 4) }, name, data)
    await this.put(piece)
    this.at += piece.length
    this.n++
    this.list.push(this.head(46, (v) => { v.setUint32(0, 0x02014b50, true); v.setUint16(4, 20, true); common(v, 6); v.setUint32(42, start, true) }, name))
  }
  async end() {
    const size = this.list.reduce((s, r) => s + r.length, 0)
    await this.put(this.head(0, () => {}, ...this.list, this.head(22, (v) => { v.setUint32(0, 0x06054b50, true); v.setUint16(8, this.n, true); v.setUint16(10, this.n, true); v.setUint32(12, size, true); v.setUint32(16, this.at, true) })))
  }
}

const mb = (n: number) => (n < 1e6 ? 'unter 1 MB' : `${Math.round(n / 1e6)} MB`)
const buffer = (b: Uint8Array) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer

/** Makes a file, then offers to share it. The iPad only opens its share sheet right after a tap, so that is a second step. */
abstract class FileModal extends Modal {
  protected gone = false
  onClose() { this.gone = true; this.contentEl.empty() }
  /** Null if this device can't share such a file. */
  protected share(bytes: ArrayBuffer, name: string, type: string) {
    const file = new File([bytes], name, { type })
    return navigator.canShare?.({ files: [file] }) ? async () => {
      try {
        await navigator.share({ files: [file] })
        return true
      } catch (e) {
        if ((e as Error).name !== 'AbortError') new Notice('Das Teilen hat nicht geklappt. Nimm „In Dateien sichern".')
        return false
      }
    } : null
  }
  protected where(path: string) { return `In der App „Dateien": Obsidian → ${this.app.vault.getName()} → ${path.replace(/\//g, ' → ')}` }
}

export class PdfModal extends FileModal {
  constructor(plugin: BrainPlugin, private files: TFile[], private name = files[0].basename) { super(plugin.app) }
  onOpen() {
    this.titleEl.setText('Als PDF teilen')
    const info = this.contentEl.createEl('p', { text: 'Einen Moment …' })
    inkPdf(this.app, this.files, (nr, of) => { if (this.gone) throw new Error('geschlossen'); info.setText(`Seite ${nr} von ${of} …`) }).then((bytes) => {
      if (this.gone) return
      const data = buffer(bytes), name = `${this.name}.pdf`, go = this.share(data, name, 'application/pdf')
      info.setText(`„${name}" ist fertig (${mb(data.byteLength)}).`)
      const row = new Setting(this.contentEl)
      if (go) row.addButton((b) => b.setButtonText('Teilen').setCta().onClick(async () => { if (await go()) this.close() }))
      row.addButton((b) => {
        b.setButtonText('In Dateien sichern').onClick(async () => {
          b.setDisabled(true)
          await ensureFolder(this.app, EXPORT)
          const f = await this.app.vault.createBinary(freePath(this.app, EXPORT, this.name, 'pdf'), data)
          info.setText(this.where(f.path))
        })
        if (!go) b.setCta()
      })
    }).catch((e) => {
      if (this.gone) return
      console.error('Brain', e)
      info.setText('Das PDF konnte nicht erstellt werden. Fehlt vielleicht eine Datei, auf der du geschrieben hast?')
    })
  }
}

export class BackupModal extends FileModal {
  constructor(private plugin: BrainPlugin) { super(plugin.app) }
  onOpen() {
    const { app, plugin: p, contentEl: el } = this
    this.titleEl.setText('Alles sichern')
    const all = filesOf(app), size = (l: TFile[]) => l.reduce((s, f) => s + f.stat.size, 0)
    const big = all.filter((f) => !['md', INK_EXT, 'canvas'].includes(f.extension)), small = all.filter((f) => !big.includes(f))
    let whole = true
    el.createEl('p', { text: 'Packt deine Notizen und Aufgaben in eine ZIP. Jede Mitschrift ist zusätzlich als PDF dabei, damit du sie auch ohne Brain lesen kannst.' })
    new Setting(el).setName('Auch Hefte, PDFs und Bilder').setDesc(mb(size(big))).addToggle((t) => t.setValue(whole).onChange((v) => { whole = v }))
    const info = el.createEl('p', { text: p.settings.backup ? `Zuletzt gesichert am ${p.settings.backup.split('-').reverse().map(Number).join('.')}.` : 'Noch nie gesichert.' })
    const row = new Setting(el)
    row.addButton((b) => b.setButtonText('Sichern').setCta().onClick(async () => {
      b.setDisabled(true)
      try {
        const { path, failed } = await this.write(whole ? [...small, ...big] : small, (n, of) => info.setText(`Datei ${n} von ${of} …`))
        p.settings.backup = iso()
        await p.saveSettings()
        if (this.gone) return
        const f = app.vault.getAbstractFileByPath(path), bytes = (await app.vault.adapter.stat(path))?.size ?? 0
        info.setText(`Fertig (${mb(bytes)}). ${this.where(path)}. Leg sie noch woanders ab, zum Beispiel in iCloud Drive: Auf diesem iPad allein hilft sie dir nicht, wenn es kaputtgeht.${failed ? ` ${failed} Dateien ließen sich nicht lesen.` : ''}`)
        row.clear()
        const go = f instanceof TFile || bytes ? bytes < 150e6 && this.share(await app.vault.adapter.readBinary(path), path.split('/').pop()!, 'application/zip') : null
        if (go) row.addButton((x) => x.setButtonText('Teilen').setCta().onClick(async () => { if (await go()) this.close() }))
      } catch (e) {
        if (this.gone) return
        console.error('Brain', e)
        info.setText('Das Sichern hat nicht geklappt. Ist auf dem iPad noch genug Platz?')
        b.setDisabled(false)
      }
    }))
  }
  private async write(files: TFile[], onFile: (n: number, of: number) => void) {
    const { app } = this, { adapter } = app.vault
    await ensureFolder(app, EXPORT)
    const path = freePath(app, EXPORT, `Brain-Backup ${iso()}`, 'zip')
    let failed = 0, first = true
    const zip = new Zip(async (b) => { await (first ? adapter.writeBinary(path, buffer(b)) : adapter.appendBinary(path, buffer(b))); first = false })
    try {
      for (const [i, f] of files.entries()) {
        if (this.gone) throw new Error('geschlossen')
        onFile(i + 1, files.length)
        try {
          const data = new Uint8Array(await app.vault.readBinary(f))
          await zip.add(f.path, data, f.stat.mtime)
          if (f.extension === INK_EXT) await zip.add(`Mitschriften als PDF/${f.path.slice(0, -f.extension.length)}pdf`, await inkPdf(app, [f]), f.stat.mtime)
        } catch (e) {
          failed++
          console.warn('Brain: nicht gesichert', f.path, e)
        }
      }
      await zip.add('Brain-Einstellungen.json', new TextEncoder().encode(JSON.stringify(this.plugin.settings)), Date.now())
      await zip.end()
    } catch (e) {
      if (!first) await adapter.remove(path).catch(() => {}) // half a backup is none
      throw e
    }
    return { path, failed }
  }
}
