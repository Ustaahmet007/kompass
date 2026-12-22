import { App, TFile, loadPdfJs } from 'obsidian'
import { INK_EXT } from './data'

export interface Hit { file: TFile; score: number; snippet: string }

const MAX_PDF = 40 * 1024 * 1024

/** Text of PDFs, kept in memory and (via load/save) in a small index file so each PDF is read once. */
export class PdfIndex {
  private map: Record<string, { mtime: number; text: string }> = {}
  private loaded = false
  private changed = false
  constructor(private app: App, private path: string) {}

  async text(f: TFile): Promise<string> {
    await this.load()
    const hit = this.map[f.path]
    if (hit?.mtime === f.stat.mtime) return hit.text
    if (f.stat.size > MAX_PDF) return ''
    let text = ''
    try {
      const pdfjs = await loadPdfJs()
      const doc = await pdfjs.getDocument({ data: new Uint8Array(await this.app.vault.readBinary(f)) }).promise
      for (let i = 1; i <= doc.numPages; i++) {
        const c = await (await doc.getPage(i)).getTextContent()
        text += c.items.map((x: { str?: string }) => x.str ?? '').join(' ') + '\n'
      }
      await doc.destroy()
    } catch (e) {
      console.warn('Brain: PDF nicht lesbar', f.path, e)
      return '' // not remembered: the file may just not have been downloaded yet
    }
    this.map[f.path] = { mtime: f.stat.mtime, text }
    this.changed = true
    return text
  }
  private async load() {
    if (this.loaded) return
    this.loaded = true
    try {
      if (await this.app.vault.adapter.exists(this.path)) this.map = JSON.parse(await this.app.vault.adapter.read(this.path))
    } catch {
      this.map = {}
    }
  }
  async save() {
    if (!this.changed) return
    this.changed = false
    for (const p of Object.keys(this.map)) if (!this.app.vault.getAbstractFileByPath(p)) delete this.map[p]
    await this.app.vault.adapter.write(this.path, JSON.stringify(this.map))
  }
}

export async function textOf(app: App, f: TFile, pdf: PdfIndex | null): Promise<string> {
  if (f.extension === 'md') return app.vault.cachedRead(f)
  if (f.extension === INK_EXT) {
    try {
      return String(JSON.parse(await app.vault.cachedRead(f)).text ?? '')
    } catch {
      return ''
    }
  }
  return f.extension === 'pdf' && pdf ? pdf.text(f) : ''
}

/** An extract without the Markdown signs. */
const plain = (s: string) =>
  s
    .replace(/!?\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1')
    .replace(/^\s*(?:#{1,6}|>|[-*+]|\d+\.)\s+(?:\[.\]\s+)?/gm, '')
    .replace(/\*\*|`/g, '')
    .replace(/\s+/g, ' ')
    .trim()

/** Every word has to occur in the title or text. Matches in the title count much more. */
export async function search(app: App, query: string, pdf: PdfIndex | null, onProgress?: (msg: string) => void): Promise<Hit[]> {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return []
  const hits: Hit[] = []
  const pdfs = app.vault.getFiles().filter((f) => f.extension === 'pdf').length
  let seen = 0
  for (const file of app.vault.getFiles()) {
    if (file.extension === 'pdf' && pdf) onProgress?.(`Lese PDFs (${++seen} von ${pdfs})`)
    const text = await textOf(app, file, pdf)
    const low = text.toLowerCase()
    const title = file.basename.toLowerCase()
    let score = 0
    let all = true
    for (const w of words) {
      const n = Math.min(low.split(w).length - 1, 20)
      const t = title.includes(w) ? 12 : file.path.toLowerCase().includes(w) ? 3 : 0
      if (!n && !t) {
        all = false
        break
      }
      score += Math.log2(1 + n) * 2 + t
    }
    if (!all) continue
    const at = Math.max(0, low.indexOf(words.find((w) => low.includes(w)) ?? '') - 50)
    hits.push({ file, score, snippet: (at ? '…' : '') + plain(text.slice(at, at + 220)) })
  }
  if (seen) await pdf!.save()
  return hits.sort((a, b) => b.score - a.score)
}
