import { App, TFile, getAllTags } from 'obsidian'

export const INK_EXT = 'mitschrift'
const DAY = 86_400_000

export const pad = (n: number) => String(n).padStart(2, '0')
export const iso = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const parseIso = (s: string) => {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}
export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
/** Whole days from today; rounding absorbs the hour lost or gained when the clocks change. */
export const daysUntil = (s: string) => Math.round((parseIso(s).getTime() - parseIso(iso()).getTime()) / DAY)
export const relDays = (n: number) =>
  n === 0 ? 'heute' : n === 1 ? 'morgen' : n === -1 ? 'gestern' : n > 0 ? `in ${n} Tagen` : `vor ${-n} Tagen`

/** Copies made for others land here. They are no notes of their own. */
export const EXPORT = 'Brain-Export'
export const filesOf = (app: App) => app.vault.getFiles().filter((f) => !f.path.startsWith(`${EXPORT}/`))
/** The file behind a page. If it is gone, it was probably moved in the Files app. Then the only one with the same name is the right one. */
export function sourceOf(app: App, path: string) {
  const f = app.vault.getAbstractFileByPath(path)
  if (f instanceof TFile) return f
  const same = filesOf(app).filter((x) => x.name === path.split('/').pop())
  if (same.length !== 1) throw new Error('fehlt')
  return same[0]
}
/** PDFs count as well: notebooks from other handwriting apps arrive as PDF. */
export const isNote = (f: TFile) => ['md', INK_EXT, 'pdf'].includes(f.extension)
export const notesOf = (app: App) => filesOf(app).filter(isNote)
/** Subjects come first, so that a new folder next to them doesn't change their colours. */
export function foldersOf(files: TFile[]) {
  const all = [...new Set(files.map(topFolder))], own = new Set(files.filter((f) => f.path === `${topFolder(f)}/${topFolder(f)}.md`).map(topFolder))
  return all.sort((a, b) => Number(own.has(b)) - Number(own.has(a)) || a.localeCompare(b))
}
export const topFolder = (f: TFile) => (f.path.includes('/') ? f.path.split('/')[0] : 'Lose Notizen')

/** Opens the system's own picker, which on the iPad offers photos, camera and files. */
export function chooseFiles(el: HTMLElement, accept: string, done: (f: File[]) => void, multiple = true) {
  // Has to be part of the page, otherwise iPadOS may forget it before the choice is made.
  const input = el.createEl('input', { type: 'file', cls: 'brain-hidden', attr: { accept } })
  input.multiple = multiple
  input.onchange = () => {
    const f = Array.from(input.files ?? [])
    input.remove()
    if (f.length) done(f)
  }
  input.oncancel = () => input.remove()
  input.click()
}

const TASKS = 'Aufgaben.md'
export interface Task {
  file: TFile
  line: number
  text: string
  due: string | null
  tags: string[]
  /** The first note it links to. */
  link?: { path: string; page?: number }
}
const DUE = /(?:📅|⏳|@|due::)\s*(\d{4}-\d{2}-\d{2})/u

/** Open checkboxes from all notes, soonest first. A due date is written as "📅 2026-12-24". */
export async function openTasks(app: App): Promise<Task[]> {
  const out: Task[] = []
  for (const file of app.vault.getMarkdownFiles()) {
    // Obsidian looks into a changed note a few seconds later. What was just typed in should be there at once.
    const own = file.path === TASKS || Date.now() - file.stat.mtime < 15_000
    const items = own ? [] : app.metadataCache.getFileCache(file)?.listItems?.filter((l) => l.task === ' ') ?? []
    if (!own && !items.length) continue
    const lines = (await (own ? app.vault.read(file) : app.vault.cachedRead(file))).split('\n')
    let code = false
    for (const line of own ? lines.keys() : items.map((it) => it.position.start.line)) {
      if (own && /^\s*(```|~~~)/.test(lines[line])) code = !code
      if (code) continue
      const m = /^\s*(?:[-*+]|\d+[.)])\s+\[ \]\s+(.*)$/.exec(lines[line] ?? '')
      if (!m || !m[1].trim()) continue
      const tags = m[1].match(/#[\p{L}\d_/-]+/gu) ?? []
      const text = m[1]
        .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1') // [[Note|name]] reads as its name
        .replace(DUE, '')
        .replace(/#[\p{L}\d_/-]+/gu, '')
        .replace(/\(\s*\)|\[\s*\]/g, '') // left over from "(due:: 2026-12-24)"
        .replace(/\s+/g, ' ')
        .trim()
      const to = /\[\[([^\]|#]+)(?:#page=(\d+))?/.exec(m[1])
      out.push({ file, line, link: to ? { path: to[1], page: to[2] ? Number(to[2]) : undefined } : undefined, text, due: DUE.exec(m[1])?.[1] ?? null, tags: tags.map((t) => t.toLowerCase()) })
    }
  }
  return out.sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999'))
}
const EXAM_TAGS = ['#test', '#schularbeit', '#prüfung', '#pruefung', '#smü']
export const isExam = (t: Task) => t.tags.some((x) => EXAM_TAGS.includes(x))

export async function finishTask(app: App, t: Task) {
  let ok = false
  const word = t.text.split(' ')[0]
  await app.vault.process(t.file, (data) => {
    const lines = data.split('\n')
    // The note may have changed since the list was drawn; only tick the line if it is still this task.
    if (lines[t.line]?.includes('[ ]') && lines[t.line].includes(word)) {
      lines[t.line] = lines[t.line].replace('[ ]', '[x]')
      ok = true
    }
    return lines.join('\n')
  })
  return ok
}

export async function appendTo(app: App, path: string, line: string, heading = '') {
  const f = app.vault.getAbstractFileByPath(path)
  if (f instanceof TFile) return app.vault.process(f, (d) => `${d.replace(/\s*$/, '')}\n${line}\n`)
  await ensureFolder(app, path.split('/').slice(0, -1).join('/'))
  await app.vault.create(path, `${heading}${line}\n`)
}
export const addTask = (app: App, text: string, due?: string | null) =>
  appendTo(app, TASKS, `- [ ] ${text.replace(/\s*\n\s*/g, ' ')}${due ? ` 📅 ${due}` : ''}`, '# Aufgaben\n\n')

export async function ensureFolder(app: App, path: string) {
  let cur = ''
  for (const part of path.split('/').filter(Boolean)) {
    cur = cur ? `${cur}/${part}` : part
    if (!app.vault.getAbstractFileByPath(cur)) await app.vault.createFolder(cur)
  }
}
/** Without the signs that file names or links can't have, and never hidden. */
export const cleanName = (s: string) => s.trim().replace(/[\\/:*?"<>|#^[\]]/g, '-').replace(/^\.+/, '').trim()
export function freePath(app: App, folder: string, name: string, ext: string) {
  const clean = cleanName(name) || 'Ohne Titel'
  const base = folder ? `${folder}/${clean}` : clean
  let p = `${base}.${ext}`
  for (let i = 2; app.vault.getAbstractFileByPath(p); i++) p = `${base} ${i}.${ext}`
  return p
}

export interface Project { file: TFile; next: string | null; idle: number }
export async function projects(app: App, tasks: Task[]): Promise<Project[]> {
  return app.vault
    .getMarkdownFiles()
    .filter((f) => {
      const c = app.metadataCache.getFileCache(f)
      const status = String(c?.frontmatter?.status ?? '').toLowerCase()
      if (['fertig', 'done', 'erledigt', 'archiv'].includes(status)) return false
      return /(^|\/)projekte\//i.test(f.path) || (c ? (getAllTags(c) ?? []).some((t) => t.toLowerCase() === '#projekt') : false)
    })
    .map((file) => ({
      file,
      next: tasks.find((t) => t.file.path === file.path)?.text ?? null,
      idle: Math.max(0, -daysUntil(iso(new Date(file.stat.mtime)))),
    }))
    .sort((a, b) => a.idle - b.idle)
}

export const diaryPath = (d = iso()) => `Tagebuch/${d}.md`

/** Undirected note-to-note links as path pairs. */
export function links(app: App): [string, string][] {
  const seen = new Set<string>()
  const out: [string, string][] = []
  const all = app.metadataCache.resolvedLinks
  for (const a in all)
    for (const b in all[a]) {
      const k = a < b ? `${a}\0${b}` : `${b}\0${a}`
      if (a !== b && !seen.has(k)) {
        seen.add(k)
        out.push([a, b])
      }
    }
  return out
}

/** Lernkarten are lines written as "Frage :: Antwort". */
export interface Card { id: string; q: string; a: string; file: TFile }
export async function cards(app: App): Promise<Card[]> {
  const out: Card[] = []
  for (const file of app.vault.getMarkdownFiles()) {
    const text = await app.vault.cachedRead(file)
    if (!text.includes(' :: ')) continue
    for (const raw of text.split('\n')) {
      const m = /^\s*(?:[-*+]\s+)?(.+?) :: (.+)$/.exec(raw)
      if (m) out.push({ id: hash(m[1]), q: m[1].trim(), a: m[2].trim(), file })
    }
  }
  return out
}
export function hash(s: string) {
  let h = 5381
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0
  return h.toString(36)
}

/** Keeps Obsidian from opening its sidebars when someone swipes here. */
export function noSwipe(el: HTMLElement) {
  el.dataset.ignoreSwipe = 'true'
  return el
}
