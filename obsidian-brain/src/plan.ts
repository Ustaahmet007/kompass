// The study planner: what a test is about, how much that is, and on which days it fits best next to everything else.
import { App, FuzzySuggestModal, Modal, TFile, setIcon } from 'obsidian'
import { INK_EXT, Task, addDays, appendTo, chooseFiles, cleanName, daysUntil, isExam, iso, notesOf, openTasks, parseIso, relDays } from './data'
import { importFiles } from './add'
import { notesFor } from './ask'
import { badge, niceDay, readPlan, subjects, tint, topicOf } from './lessons'
import { subjectIn } from './when'
import type BrainPlugin from './main'

type Exam = Pick<Task, 'text' | 'due'>
/** What someone chose for a test. `pages` is what they typed, like "8-15", and empty for everything. */
export interface Content { files: { path: string; pages: string }[]; topics: string; /** Where the test itself is written down. */ from?: string }
export const examKey = (t: Exam) => `${t.text}|${t.due ?? ''}`
export const examSubject = (app: App, t: Exam) => subjectIn(t.text, subjects(app))
export const noteOf = (kind: string, subject: string | null, t: Exam) => `${subject ? `${subject}/` : ''}${kind} ${cleanName(t.text)}${t.due ? ` ${t.due}` : ''}.md`
export const planPath = (app: App, t: Exam) => noteOf('Lernplan', examSubject(app, t), t)
export const isPlanNote = (f: TFile) => /^Lernplan /.test(f.basename)

/** Everything in a subject that could be on a test. */
export const candidates = (app: App, subject: string | null) =>
  subject ? notesFor(app, subject).filter((f) => !/^Lern(plan|karten) /.test(f.basename) && !f.path.includes('/Anhänge/')) : []
export const labelOf = (f: TFile) => (f.extension === INK_EXT ? topicOf(f) || `Mitschrift ${niceDay(f.basename.slice(0, 10))}` : f.basename)
export function chosenFiles(plugin: BrainPlugin, t: Exam) {
  return (plugin.settings.content[examKey(t)]?.files ?? []).flatMap((x) => {
    const f = plugin.app.vault.getAbstractFileByPath(x.path)
    return f instanceof TFile ? [{ f, pages: x.pages }] : []
  })
}
/** "3, 8-10" out of 12 pages gives 3, 8, 9, 10. Anything else means all pages. */
export function pageList(said: string, of: number) {
  const out = new Set<number>()
  for (const m of said.matchAll(/(\d+)(?:\s*(?:-|–|bis)\s*(\d+))?/g)) for (let n = +m[1]; n <= Math.min(of, +(m[2] ?? m[1])); n++) if (n > 0) out.add(n)
  return out.size ? [...out].sort((a, b) => a - b) : Array.from({ length: of }, (_, i) => i + 1)
}
async function countPages(plugin: BrainPlugin, f: TFile) {
  if (f.extension === 'pdf') return (await plugin.pdf.get(f))?.pages || plugin.pdf.pages(f)
  if (f.extension === INK_EXT) try { return Math.max(1, JSON.parse(await plugin.app.vault.cachedRead(f)).pages.length) } catch { return 1 }
  return plugin.pdf.pages(f)
}

// ---------- spreading ----------
/** Minutes: a page to learn, a topic without notes, the evening before a test, and one homework. */
const PAGE = 4, TOPIC = 20, REVIEW = 30, HOMEWORK = 25
/** One page, or one topic if there is no file. */
export interface Unit { path: string | null; name: string; page: number; of: number; min: number }
export interface Want { key: string; due: number; units: Unit[] }
export interface Day { cap: number; load: number; why: string[] }
export interface Part { in: number; units: Unit[]; min: number }

/** Fills the days like water: a day that is already busy gets less, and a test that comes earlier goes first. Changes `load`. */
export function spread(wants: Want[], days: Day[]) {
  const out = new Map<string, { parts: Part[]; tight: boolean }>()
  for (const w of [...wants].sort((a, b) => a.due - b.due)) {
    const need = w.units.reduce((n, u) => n + u.min, 0)
    // The last day is for going over everything, unless there is no other.
    const free = w.due < 2 ? [0] : Array.from({ length: Math.min(w.due - 1, days.length) }, (_, i) => i)
    const fill = (use: number[]) => {
      let lo = 0, hi = 200
      const quota = (x: number) => use.map((d) => Math.max(0, x * days[d].cap - days[d].load))
      for (let i = 0; i < 50; i++) { const mid = (lo + hi) / 2; if (quota(mid).reduce((a, b) => a + b, 0) < need) lo = mid; else hi = mid }
      return { level: hi, quota: quota(hi) }
    }
    // Close to the test, and only as many days as it takes to keep them relaxed.
    let use = free.slice(-1), got = fill(use)
    for (let k = 2; k <= Math.min(free.length, 21) && (got.level > 0.6 || k <= 3); k++) { use = free.slice(-k); got = fill(use) }
    const worth = use.filter((_, i) => got.quota[i] >= 10)
    if (worth.length && worth.length < use.length) { use = worth; got = fill(use) }
    const parts: Part[] = use.map((d) => ({ in: d, units: [], min: 0 }))
    let at = 0, i = 0, end = got.quota[0]
    for (const u of w.units) {
      while (i < use.length - 1 && at + u.min / 2 > end) end += got.quota[++i]
      parts[i].units.push(u)
      parts[i].min += u.min
      at += u.min
    }
    for (const p of parts) days[p.in].load += p.min
    out.set(w.key, { parts: parts.filter((p) => p.units.length), tight: need > 0 && got.level > 1.05 })
  }
  return out
}

const lineMin = /\((\d+) min\)/
/** Lines Brain wrote and may write anew. Whatever else is in the note stays. */
const MINE = /^- \[ \] .+ lernen: .+?(?: \(\d+ min\))? 📅 \d{4}-\d\d-\d\d\s*$/
const DONE = /^- \[[xX]\] .+ lernen: .+?(?: \(\d+ min\))? 📅 (\d{4}-\d\d-\d\d)/

function text(units: Unit[]) {
  const out: string[] = []
  for (let i = 0; i < units.length; ) {
    const u = units[i]
    let j = i + 1
    while (j < units.length && u.path && units[j].path === u.path && units[j].page === units[j - 1].page + 1) j++
    const name = u.name.replace(/[[\]|]/g, ' ').trim(), last = units[j - 1].page
    const pages = u.of === j - i ? '' : ` S. ${u.page}${last > u.page ? `–${last}` : ''}`
    out.push(u.path ? `[[${u.path.replace(/\.md$/, '')}${u.page > 1 ? `#page=${u.page}` : ''}|${name}${pages}]]` : name)
    i = j
  }
  return out.join(', ')
}
/** Which pages and topics are ticked off already. */
function finished(lines: string[]) {
  const pages = new Set<string>(), whole = new Set<string>()
  let topics = ''
  for (const l of lines) if (DONE.test(l)) {
    for (const m of l.matchAll(/\[\[([^\]|#]+)(?:#[^\]|]*)?\|([^\]]*)\]\]/g)) {
      const r = / S\. (\d+)(?:–(\d+))?$/.exec(m[2])
      if (r) for (let n = +r[1]; n <= +(r[2] ?? r[1]); n++) pages.add(`${m[1]}|${n}`)
      else whole.add(m[1])
    }
    topics += `, ${l.replace(/\[\[.*?\]\]/g, '').replace(/^.*? lernen: /, '').replace(/ \(\d+ min\).*/, '')},`
  }
  return (u: Unit) => u.path ? whole.has(u.path.replace(/\.md$/, '')) || pages.has(`${u.path.replace(/\.md$/, '')}|${u.page}`) : topics.includes(`, ${u.name},`)
}

/** How much time each day has, and what already takes some of it. */
function calendar(plugin: BrainPlugin, tasks: Task[], exams: Task[], length: number, now = new Date()): Day[] {
  const slots = readPlan(plugin.settings.plan)
  const days = Array.from({ length }, (_, i): Day => {
    const d = addDays(now, i), end = Math.max(0, ...slots.filter((s) => s.day === d.getDay()).map((s) => s.to))
    const weekend = d.getDay() % 6 === 0
    let cap = weekend || (slots.length && !end) ? 90 : end > 16 * 60 ? 40 : 60
    const why = !weekend && end > 16 * 60 ? ['lange Schule'] : []
    if (!i && now.getHours() >= 18) { cap = now.getHours() >= 21 ? 5 : cap / 2; why.push('schon spät') }
    return { cap, load: 0, why }
  })
  for (const t of tasks) if (!isExam(t) && t.due && !isPlanNote(t.file)) {
    const d = Math.max(0, daysUntil(t.due) - 1) // homework is done the day before
    if (days[d]) { days[d].load += HOMEWORK; days[d].why.push(t.text) }
  }
  for (const t of exams) {
    const d = daysUntil(t.due!) - 1
    if (days[d]) { days[d].load += REVIEW; days[d].why.push(`vor ${t.text}`) }
  }
  return days
}

export interface Result { parts: Part[]; tight: boolean; days: Day[] }
let queue: Promise<unknown> = Promise.resolve()
/** Spreads all plans anew: after a new test, new homework, or a day on which something was left undone. */
export function replan(plugin: BrainPlugin): Promise<Map<string, Result>> {
  const job = queue.then(() => run(plugin))
  queue = job.catch((e) => console.error('Brain', e))
  return job
}
async function run(plugin: BrainPlugin) {
  const { app, settings: s } = plugin, out = new Map<string, Result>()
  const keys = Object.keys(s.content)
  if (!keys.length) return out
  const tasks = await openTasks(app), exams = tasks.filter((t) => isExam(t) && t.due && daysUntil(t.due) >= 0)
  const read = async (path: string) => { const f = app.vault.getAbstractFileByPath(path); return f instanceof TFile ? (await app.vault.read(f)).split('\n') : null }
  // A test that is over or was taken off the list leaves no open steps behind.
  for (const key of keys) {
    const i = key.lastIndexOf('|'), old: Exam = { text: key.slice(0, i), due: key.slice(i + 1) }
    // Tasks in other notes may not have been read yet right after the start, those in the list always are.
    if (daysUntil(old.due!) >= 0 && (s.content[key].from !== 'Aufgaben.md' || exams.some((t) => examKey(t) === key))) continue
    const path = planPath(app, old), lines = await read(path)
    if (lines?.some((l) => MINE.test(l))) await app.vault.process(app.vault.getAbstractFileByPath(path) as TFile, (d) => d.split('\n').filter((l) => !MINE.test(l)).join('\n'))
    delete s.content[key]
    await plugin.saveSettings()
  }
  const mine = exams.filter((t) => s.content[examKey(t)])
  if (!mine.length) return out
  const days = calendar(plugin, tasks, exams, Math.max(1, ...mine.map((t) => daysUntil(t.due!))))
  const wants: Want[] = []
  for (const t of mine) {
    const key = examKey(t), lines = (await read(planPath(app, t))) ?? [], done = finished(lines), units: Unit[] = []
    for (const { f, pages } of chosenFiles(plugin, t).reverse()) {
      const of = await countPages(plugin, f)
      for (const page of pageList(pages, of)) units.push({ path: f.path, name: labelOf(f), page, of, min: of === 1 ? 10 : PAGE })
    }
    for (const name of s.content[key].topics.split(/[,;\n]/).map((x) => cleanName(x)).filter(Boolean)) units.push({ path: null, name, page: 1, of: 1, min: TOPIC })
    wants.push({ key, due: daysUntil(t.due!), units: units.filter((u) => !done(u)) })
    // What was learnt today counts, so that finishing early doesn't bring more work.
    for (const l of lines) if (DONE.exec(l)?.[1] === iso()) days[0].load += Number(lineMin.exec(l)?.[1] ?? 0)
  }
  await plugin.pdf.save()
  const got = spread(wants, days)
  for (const t of mine) {
    const key = examKey(t), { parts, tight } = got.get(key)!, name = examSubject(app, t) ?? t.text, left = daysUntil(t.due!), path = planPath(app, t)
    const line = (d: number, what: string, min: number) => `- [ ] ${name} lernen: ${what} (${min} min) 📅 ${iso(addDays(new Date(), d))}`
    const old = (await read(path)) ?? [], review = 'alles wiederholen und Lernkarten üben'
    const fresh = parts.map((p) => line(p.in, text(p.units), Math.max(5, Math.round(p.min / 5) * 5)))
    if (left && !old.some((l) => DONE.test(l) && l.includes(review))) fresh.push(line(left - 1, review, REVIEW))
    const file = app.vault.getAbstractFileByPath(path)
    if (file instanceof TFile) {
      const next = (d: string) => [...d.replace(/\s*$/, '').split('\n').filter((l) => !MINE.test(l)), ...fresh].join('\n') + '\n'
      if (next(old.join('\n')) !== old.join('\n')) await app.vault.process(file, next)
    } else if (fresh.length) await appendTo(app, path, fresh.join('\n'), `# Lernplan ${t.text}\n\n`)
    out.set(key, { parts, tight, days })
  }
  return out
}

/** After something was put on the list: a test gets its content, and homework makes the plans move over. */
export async function entered(plugin: BrainPlugin, exam: boolean, due: string | null, said: string) {
  if (!due) return
  if (!exam) return void (await replan(plugin))
  const found = (await openTasks(plugin.app)).filter((t) => isExam(t) && t.due === due)
  const t = found.find((x) => x.text === said.trim()) ?? found[found.length - 1]
  if (t && daysUntil(due) >= 0) new ContentModal(plugin, t, () => undefined).open()
}

const hours = (min: number) => (min < 60 ? `${Math.max(5, Math.round(min / 5) * 5)} min` : `${Math.floor(Math.round(min / 5) * 5 / 60)} h${Math.round(min / 5) * 5 % 60 ? ` ${Math.round(min / 5) * 5 % 60} min` : ''}`)

class NotePicker extends FuzzySuggestModal<TFile> {
  constructor(app: App, private files: TFile[], private cb: (f: TFile) => void) { super(app); this.setPlaceholder('Datei aus Brain suchen') }
  getItems() { return this.files }
  getItemText(f: TFile) { return f.path }
  onChooseItem(f: TFile) { this.cb(f) }
}

/** "What is on it?" - and right after that the plan. */
export class ContentModal extends Modal {
  private list: { f: TFile; on: boolean; pages: string; of: number }[] = []
  private topics = ''
  constructor(private plugin: BrainPlugin, private exam: Task, private done: () => void) { super(plugin.app) }
  onOpen() {
    this.contentEl.addClass('brain-app', 'brain-modal')
    this.modalEl.addClass('brain-sheet')
    const had = this.plugin.settings.content[examKey(this.exam)], subject = examSubject(this.app, this.exam)
    this.topics = had?.topics ?? ''
    const chosen = new Map(chosenFiles(this.plugin, this.exam).map((x) => [x.f, x.pages]))
    for (const f of new Set([...candidates(this.app, subject), ...chosen.keys()])) this.put(f, chosen.has(f), chosen.get(f))
    this.choose()
  }
  onClose() { this.contentEl.empty(); this.done() }
  private put(f: TFile, on: boolean, pages = '') {
    const e = { f, on, pages, of: this.plugin.pdf.pages(f) }
    if (!this.list.some((x) => x.f === f)) this.list.push(e)
    else this.list.find((x) => x.f === f)!.on = true
  }
  /** What it is about: the subject, the day, and how long it is until then. */
  private head() {
    const { exam, contentEl: el } = this, subject = examSubject(this.app, exam), left = daysUntil(exam.due!)
    tint(this.app, el, subject)
    const c = el.createDiv('brain-said banner')
    badge(c, subject ?? '', 'graduation-cap')
    const t = c.createDiv('text')
    t.createEl('b', { text: exam.text })
    t.createEl('small', { text: parseIso(exam.due!).toLocaleDateString('de-AT', { weekday: 'long', day: 'numeric', month: 'long' }) })
    c.createSpan({ cls: 'left', text: relDays(left) })
  }
  private choose() {
    const el = this.contentEl, { plugin, exam } = this, subject = examSubject(this.app, exam)
    el.empty()
    this.titleEl.setText('Was kommt dran?')
    this.head()
    el.createDiv({ cls: 'brain-label', text: 'Tipp an, was drankommt. Seiten kannst du eingrenzen, zum Beispiel 8-15.' })
    const box = el.createDiv('brain-content')
    const sum = createDiv('brain-said sum'), go = createEl('button', { cls: 'brain-btn main', text: 'Lernplan machen' })
    const total = () => {
      const n = this.list.filter((x) => x.on).reduce((a, x) => a + pageList(x.pages, x.of).length, 0), m = n * PAGE + this.topics.split(/[,;\n]/).filter((x) => x.trim()).length * TOPIC
      sum.setText(m ? `${n ? `${n} ${n === 1 ? 'Seite' : 'Seiten'}, ` : ''}etwa ${hours(m)} zu lernen` : '')
      go.disabled = !m
    }
    if (!this.list.length) box.createDiv({ cls: 'brain-dim', text: subject ? `In ${subject} ist noch nichts.` : 'Füg unten hinzu, was drankommt.' })
    for (const x of this.list) {
      const r = box.createDiv('brain-task'), id = `brain-c-${this.list.indexOf(x)}`
      const tick = r.createEl('label', 'brain-tick').createEl('input', { type: 'checkbox', attr: { id } })
      tick.checked = x.on
      r.createEl('label', { cls: 'name', text: labelOf(x.f), attr: { for: id } })
      const p = r.createEl('input', { type: 'text', cls: 'pages', value: x.pages, attr: { 'aria-label': `Seiten aus ${labelOf(x.f)}`, inputmode: 'numeric' } })
      const show = () => { p.placeholder = x.of > 1 ? `alle ${x.of}` : ''; p.toggle(x.on && x.of > 1); r.toggleClass('on', x.on) }
      void countPages(plugin, x.f).then((n) => { x.of = n; show(); total() })
      tick.onchange = () => { x.on = tick.checked; show(); total() }
      p.oninput = () => { x.pages = p.value; total() }
      show()
    }
    const more = el.createDiv('brain-chips left')
    const chip = (icon: string, t: string, fn: () => void) => { const b = more.createEl('button'); setIcon(b.createSpan(), icon); b.createSpan({ text: t }); b.onclick = fn }
    chip('plus', 'Neu vom iPad', () => chooseFiles(el, '', async (files) => {
      for (const f of await importFiles(plugin, subject ?? '', files)) this.put(f, true)
      this.choose()
    }))
    chip('search', 'Andere aus Brain', () => new NotePicker(this.app, notesOf(this.app).filter((f) => !this.list.some((x) => x.f === f)), (f) => { this.put(f, true); this.choose() }).open())
    const topics = el.createEl('input', { type: 'text', cls: 'brain-topics', value: this.topics, placeholder: 'Themen ohne Unterlagen, mit Beistrich getrennt', attr: { 'aria-label': 'Themen' } })
    topics.oninput = () => { this.topics = topics.value; total() }
    const row = el.createDiv('brain-row end')
    row.append(sum)
    row.createEl('button', { cls: 'brain-btn', text: 'Später' }).onclick = () => this.close()
    row.append(go)
    go.onclick = async () => {
      go.disabled = true
      go.setText('Einen Moment …')
      plugin.settings.content[examKey(exam)] = { files: this.list.filter((x) => x.on).map((x) => ({ path: x.f.path, pages: x.pages.trim() })), topics: this.topics.trim(), from: exam.file.path }
      await plugin.saveSettings()
      this.plan((await replan(plugin)).get(examKey(exam)))
    }
    total()
  }
  private plan(r?: Result) {
    const el = this.contentEl, { exam } = this
    el.empty()
    this.titleEl.setText('Dein Lernplan')
    this.head()
    if (!r) el.createDiv({ cls: 'brain-dim', text: 'Der Test wurde in der Zwischenzeit geändert. Öffne ihn unter „Lernen" noch einmal.' })
    else {
      const min = r.parts.reduce((a, p) => a + p.min, 0), left = daysUntil(exam.due!)
      el.createDiv({ cls: 'brain-dim', text: !left ? 'Der Test ist heute. Viel Erfolg!' : `Etwa ${hours(min)} auf ${r.parts.length === 1 ? 'einen Tag' : `${r.parts.length} Tage`} verteilt. Volle Tage bekommen weniger.` })
      if (r.tight) el.createDiv({ cls: 'brain-tight', text: 'Das wird eng. Nimm weniger Seiten, oder fang mit dem Wichtigsten an.' })
      const box = el.createDiv('brain-content days'), most = Math.max(REVIEW, ...r.parts.map((p) => p.min))
      const day = (d: number, what: string, m: number, why: string[]) => {
        const x = box.createDiv('brain-day'), at = addDays(new Date(), d)
        const when = x.createDiv('date')
        when.createEl('small', { text: d < 2 ? (d ? 'Morgen' : 'Heute') : at.toLocaleDateString('de-AT', { weekday: 'short' }).replace('.', '') })
        when.createEl('b', { text: `${at.getDate()}.${at.getMonth() + 1}.` })
        const t = x.createDiv('what')
        t.createDiv({ text: what })
        t.createDiv('bar').createDiv().style.width = `${Math.max(4, Math.round((m / most) * 100))}%`
        x.createSpan({ cls: 'min', text: hours(m) })
        if (why.length) t.createDiv({ cls: 'brain-dim', text: `Außerdem: ${why.slice(0, 3).join(', ')}${why.length > 3 ? ` und ${why.length - 3} weitere` : ''}` })
      }
      for (const p of r.parts) day(p.in, text(p.units).replace(/\[\[[^\]|]*\|([^\]]*)\]\]/g, '$1'), p.min, r.days[p.in].why.filter((w) => w !== `vor ${exam.text}`))
      if (left) day(left - 1, 'Alles wiederholen und Lernkarten üben', REVIEW, r.days[left - 1].why.filter((w) => w !== `vor ${exam.text}`))
    }
    const row = el.createDiv('brain-row end')
    row.createEl('button', { cls: 'brain-btn', text: 'Inhalt ändern' }).onclick = () => this.choose()
    row.createEl('button', { cls: 'brain-btn main', text: 'Passt' }).onclick = () => this.close()
  }
}
