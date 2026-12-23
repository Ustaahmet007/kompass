// Which subject a handwritten note belongs to, and how it is named: "Physik/2026-12-23 Physik Optik.mitschrift".
import { App, Modal, TFile, TFolder } from 'obsidian'
import { INK_EXT, cleanName, filesOf, freePath, iso, parseIso, topFolder } from './data'
import type BrainPlugin from './main'

/** The start of a lesson that was written down: subject, day of the week, minute of the day. */
export type Lesson = [string, number, number]

/** "Fächer anlegen" gives every subject a note with the name of its folder. */
export const subjects = (app: App) =>
  app.vault.getRoot().children.filter((f) => f instanceof TFolder && app.vault.getAbstractFileByPath(`${f.path}/${f.name}.md`)).map((f) => f.name)

export const subjectOf = (f: TFile) => (f.path.includes('/') ? topFolder(f) : '')
const NAME = /^(\d{4}-\d\d-\d\d)(?: (.*))?$/
export const dayOf = (f: TFile) => NAME.exec(f.basename)?.[1] ?? iso(new Date(f.stat.ctime))
/** What the name says besides the day and the subject. */
export function topicOf(f: TFile) {
  const rest = NAME.exec(f.basename)?.[2] ?? f.basename.replace(/^Mitschrift \d+\.\d+\.( \d+)?$/, '')
  const s = subjectOf(f) || 'Mitschrift'
  return rest === s ? '' : rest.startsWith(`${s} `) ? rest.slice(s.length + 1) : rest
}
export const niceDay = (day: string) =>
  parseIso(day).toLocaleDateString('de-AT', { weekday: 'short', day: 'numeric', month: 'long', ...(day.slice(0, 4) === iso().slice(0, 4) ? {} : { year: 'numeric' }) })
export const nameFor = (day: string, subject: string, topic = '') => [day, subject || 'Mitschrift', cleanName(topic)].filter(Boolean).join(' ')

/** Gives a note its place and name. */
export async function file(app: App, f: TFile, subject: string, topic: string) {
  const name = nameFor(dayOf(f), subject, topic)
  const dir = subject === subjectOf(f) ? (f.parent && f.parent.path !== '/' ? f.parent.path : '') : subject
  if (f.path !== `${dir ? `${dir}/` : ''}${name}.${f.extension}`) await app.fileManager.renameFile(f, freePath(app, dir, name, f.extension))
}
export const inkFiles = (app: App) =>
  filesOf(app).filter((f) => f.extension === INK_EXT).sort((a, b) => dayOf(b).localeCompare(dayOf(a)) || b.stat.ctime - a.stat.ctime)

/** The subject that was written in at this time of the week before comes first, then the ones used last. */
export function likely(all: string[], log: Lesson[], now = new Date()) {
  const min = now.getHours() * 60 + now.getMinutes()
  const score = new Map<string, number>()
  log.forEach(([s, day, at], i) => {
    if (day === now.getDay() && Math.abs(at - min) <= 30) score.set(s, (score.get(s) ?? 0) + 1000 + i)
  })
  const sure = [...score].sort((a, b) => b[1] - a[1]).find(([s]) => all.includes(s))?.[0]
  const last = (s: string) => log.map((l) => l[0]).lastIndexOf(s)
  const rest = all.filter((s) => s !== sure).sort((a, b) => last(b) - last(a))
  return { sure, list: sure ? [sure, ...rest] : rest }
}

export interface Slot { day: number; from: number; to: number; subject: string }
const DAYS = ['so', 'mo', 'di', 'mi', 'do', 'fr', 'sa']
/** One lesson per line: "Mo 08:00-08:50 Mathe". Other lines are ignored. */
export function readPlan(text: string): Slot[] {
  return text.split('\n').flatMap((l) => {
    const m = /^\s*(so|mo|di|mi|do|fr|sa)\p{L}*\.?\s+(\d{1,2})[:.](\d\d)\s*[-–]\s*(\d{1,2})[:.](\d\d)\s+(.+?)\s*$/iu.exec(l)
    return m ? [{ day: DAYS.indexOf(m[1].toLowerCase()), from: +m[2] * 60 + +m[3], to: +m[4] * 60 + +m[5], subject: m[6] }] : []
  }).sort((a, b) => a.day - b.day || a.from - b.from)
}
const minutes = (d: Date) => d.getHours() * 60 + d.getMinutes()
/** The lesson that is on, or starts within ten minutes. */
export function lessonAt(plan: Slot[], now = new Date()) {
  const min = minutes(now), today = plan.filter((s) => s.day === now.getDay())
  return today.find((s) => s.from <= min && min < s.to) ?? today.find((s) => s.from > min && s.from - min <= 10)
}
/** The next lesson that hasn't started yet today. */
export const nextLesson = (plan: Slot[], now = new Date()) => plan.find((s) => s.day === now.getDay() && s.from > minutes(now))

export class SubjectModal extends Modal {
  constructor(private plugin: BrainPlugin, private heading: string, private done: (subject: string) => void) { super(plugin.app) }
  onOpen() {
    const { sure, list } = likely(subjects(this.app), this.plugin.settings.lessons)
    this.titleEl.setText(this.heading)
    const grid = this.contentEl.createDiv('brain-pick')
    const add = (text: string, value: string, cls = '') => {
      const b = grid.createEl('button', { text, cls })
      b.onclick = () => { this.close(); this.done(value) }
      return b
    }
    for (const s of list) {
      const b = add(s, s, s === sure ? 'mod-cta sure' : '')
      if (s === sure) b.createEl('small', { text: 'hattest du sonst um diese Zeit' })
    }
    add('Ohne Fach', '', 'none')
  }
  onClose() { this.contentEl.empty() }
}
