import { App, TFile } from 'obsidian'
import { INK_EXT } from './data'
import { PdfIndex } from './pdf'

export interface Hit { file: TFile; score: number; snippet: string }

export async function textOf(app: App, f: TFile, pdf: PdfIndex, onRead?: () => void): Promise<string> {
  if (f.extension === 'md') return app.vault.cachedRead(f)
  if (f.extension === INK_EXT) {
    try {
      return String(JSON.parse(await app.vault.cachedRead(f)).text ?? '')
    } catch {
      return ''
    }
  }
  return f.extension === 'pdf' ? (await pdf.get(f, onRead))?.text ?? '' : ''
}

/** An extract without the Markdown signs. */
const plain = (s: string) =>
  s
    .replace(/!?\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1')
    .replace(/^\s*(?:#{1,6}|>|[-*+]|\d+\.)\s+(?:\[.\]\s+)?/gm, '')
    .replace(/\*\*|`/g, '')
    .replace(/\s+/g, ' ')
    .trim()

/** Every word has to occur in the title or text. Matches in the title count much more. PDFs are read on the first search. */
export async function search(app: App, query: string, pdf: PdfIndex, onRead?: (nr: number, of: number) => void, signal?: AbortSignal): Promise<Hit[]> {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return []
  const hits: Hit[] = []
  const files = app.vault.getFiles()
  const pdfs = files.filter((f) => f.extension === 'pdf')
  for (const file of files) {
    signal?.throwIfAborted()
    const text = await textOf(app, file, pdf, () => onRead?.(pdfs.indexOf(file) + 1, pdfs.length))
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
  await pdf.save()
  return hits.sort((a, b) => b.score - a.score)
}
