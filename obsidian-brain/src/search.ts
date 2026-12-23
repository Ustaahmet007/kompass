import { App, TFile } from 'obsidian'
import { INK_EXT, filesOf } from './data'
import type { Page } from './strokes'
import { PdfIndex } from './pdf'

/** `pages` are the pages of a PDF on which it was found, `page` is the best of them. */
export interface Hit { file: TFile; score: number; snippet: string; pages: number[]; page?: number }

/** The text of a note or of a pen page that was turned into text. */
export async function textOf(app: App, f: TFile): Promise<string> {
  if (f.extension === 'md') return app.vault.cachedRead(f)
  if (f.extension !== INK_EXT) return ''
  try {
    const d = JSON.parse(await app.vault.cachedRead(f))
    return [d.text, ...(d.pages ?? []).flatMap((p: Page) => (p.x ?? []).map((t) => t.t))].filter(Boolean).join('\n')
  } catch {
    return ''
  }
}

/** An extract without the Markdown signs. */
const plain = (s: string) =>
  s
    .replace(/!?\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1')
    .replace(/^\s*(?:#{1,6}|>|[-*+]|\d+\.)\s+(?:\[.\]\s+)?/gm, '')
    .replace(/\*\*|`/g, '')
    .replace(/\s+/g, ' ')
    .trim()

/** Lower case without accents: "Länge" also finds "Lange". Letters keep their position. */
const fold = (s: string) => s.normalize('NFC').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')

/** Whether at most k letters are wrong, missing or too many. */
function close(a: string, b: string, k: number) {
  if (Math.abs(a.length - b.length) > k) return false
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    if (Math.min(...next) > k) return false
    row = next
  }
  return row[b.length] <= k
}
/** Where handwriting has a word that was probably meant to be this one ("Pendal" for "Pendel"), or -1. */
function similar(text: string, word: string) {
  const n = word.length, k = n < 9 ? 1 : 2
  if (n < 4 || /\d/.test(word)) return -1
  for (const m of text.matchAll(/[\p{L}\d]+/gu)) {
    const t = m[0]
    if (n === 4 && t[0] !== word[0]) continue // short words resemble too many others
    if (close(t, word, k) || (n > 6 && t.length > n && (close(t.slice(0, n), word, k) || close(t.slice(-n), word, k)))) return m.index
  }
  return -1
}

/** Names of handwritten notes start with the day. "23.12." and "Dezember" find it as well. */
const spoken = (name: string) => {
  const m = /^(\d{4})-(\d\d)-(\d\d)\b/.exec(name)
  return m ? ` ${+m[3]}.${+m[2]}.${m[1]} ${new Date(+m[1], +m[2] - 1, 1).toLocaleDateString('de-DE', { month: 'long' })}` : ''
}

/** Every word has to occur in the title or text. Matches in the title count much more. PDFs are read on the first search. */
export async function search(app: App, query: string, pdf: PdfIndex, onRead?: (nr: number, of: number) => void, signal?: AbortSignal): Promise<Hit[]> {
  const words = fold(query).split(/\s+/).filter(Boolean)
  if (!words.length) return []
  const hits: Hit[] = []
  const files = filesOf(app)
  const pdfs = files.filter((f) => f.extension === 'pdf')
  for (const file of files) {
    signal?.throwIfAborted()
    const entry = file.extension === 'pdf' ? await pdf.get(file, () => onRead?.(pdfs.indexOf(file) + 1, pdfs.length)) : null
    // PDFs are searched page by page, everything else in one piece.
    const parts = (entry ? entry.text.split('\n') : [await textOf(app, file)]).map((s) => s.normalize('NFC'))
    const found = parts.map((part) => {
      const low = fold(part)
      return words.map((w) => {
        const n = low.split(w).length - 1
        const at = n ? low.indexOf(w) : entry?.ink ? similar(low, w) : -1
        return { at, n: n || (at < 0 ? 0 : 0.4) } // a similar word counts less than the word itself
      })
    })
    const title = fold(file.basename + spoken(file.basename)), path = fold(file.path)
    let score = 0
    const all = words.every((w, i) => {
      const n = Math.min(found.reduce((sum, p) => sum + p[i].n, 0), 20)
      const t = title.includes(w) ? 12 : path.includes(w) ? 3 : 0
      score += Math.log2(1 + n) * 2 + t
      return n || t
    })
    if (!all) continue
    // The best places have most of the words, and rather the words themselves than similar ones.
    const count = found.map((p) => p.filter((x) => x.n).length), most = Math.max(...count)
    const best = found.map((p, i) => ({ i, sum: p.reduce((s, x) => s + Math.min(x.n, 1), 0) })).filter(({ i }) => most && count[i] === most)
    const top = best.reduce((a, b) => (b.sum > a.sum ? b : a), best[0])?.i ?? 0
    const at = Math.max(0, (found[top].find((x) => x.at >= 0)?.at ?? 0) - 50)
    hits.push({
      file, score, snippet: (at ? '…' : '') + plain(parts[top].slice(at, at + 220)),
      pages: entry ? best.map((x) => x.i + 1) : [], page: entry && best.length ? top + 1 : undefined,
    })
  }
  await pdf.save()
  return hits.sort((a, b) => b.score - a.score)
}
