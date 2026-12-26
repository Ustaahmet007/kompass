// What someone wants when they type "Physik von gestern" or "letzte Stunde HWE", and what Brain asks by itself at this time of day.
import { App, TFile } from 'obsidian'
import { Task, addDays, daysUntil, isExam, INK_EXT, iso, notesOf, pad, relDays } from './data'
import { Slot, dayOf, lessonAt, nextLesson, subjectOf } from './lessons'
import { subjectIn, understand } from './when'

export type Goal = 'aufgaben' | 'lernen' | 'fokus' | 'projekte' | 'claude' | 'mitschriften' | 'universum' | 'tagebuch' | 'faecher' | 'sortieren' | 'sichern' | 'hinzufuegen' | 'test' | 'tag' | 'lesen'
export type Wish =
  | { kind: 'go'; to: Goal }
  | { kind: 'write'; subject: string | null }
  | { kind: 'task' }
  | { kind: 'learn'; subject: string | null }
  | { kind: 'find'; subject: string | null; day: string | null; latest: boolean; words: string }

const A = '(?<![\\p{L}\\d])', Z = '(?![\\p{L}\\d])'
const re = (s: string, flags = 'iu') => new RegExp(`${A}(?:${s})${Z}`, flags)
const DAYS = ['sonntag', 'montag', 'dienstag', 'mittwoch', 'donnerstag', 'freitag', 'samstag']
const GOALS: [Goal, string][] = [
  ['test', '(?:neuer?n?\\s+)?(?:test|schularbeit|prüfung)?\\s*-?(?:termin\\s+)?(?:eintragen|insert|add)|(?:add|insert)\\s+(?:a\\s+)?(?:test|exam)\\s*-?(?:termin)?|test\\s*-?termin'],
  ['hinzufuegen', '(?:(?:neue\\s+)?(?:dateien?|pdfs?|foto|fotos)\\s+)?hinzufügen|(?:add|import)(?:\\s+(?:a\\s+)?(?:new\\s+)?(?:files?|pdfs?|photos?))?'],
  ['tag', '(?:mein\\s+)?tag|routine|woche|(?:my\\s+)?(?:day|week)|kopf leeren'], ['lesen', 'lesen|buch|bücher|read|books?'],
  ['aufgaben', 'aufgaben?|hausübungen|hausaufgaben|hüs?|to-?dos?|homework'], ['lernen', 'lernen|lernkarten|karten|tests?|study'], ['fokus', 'fokus|timer|focus'], ['projekte', 'projekte?|projekt-labor'],
  ['claude', 'claude|chat'], ['mitschriften', 'mitschriften|notizen|notes|hefte'], ['universum', 'universum|galaxie|galaxy'], ['tagebuch', 'tagebuch|diary'], ['faecher', 'fächer anlegen'], ['sortieren', 'hefte sortieren|sortieren'], ['sichern', 'alles sichern|backup|sichern'],
]
/** Words around the thing itself. */
const FILL = re('ich|brauche?|will|möchte|muss|suche?|finde?|such|öffne|aufmachen|auf|mach|zeige?|gib|mir|mich|bitte|wo|ist|sind|war|waren|was|wir|haben|hatten?|gemacht|geschrieben|das|die|der|den|dem|des|ein|eine|einen|meine?|meinen|meiner|von|vom|aus|in|im|am|an|über|zu|zum|zur|für|und|noch|nochmal|mal|alte[ns]?|mitschrift(?:en)?|notiz(?:en)?|heft(?:e|es)?|stunde|unterricht|fach|datei|open|show|find|me|my|the|notes?|from|about|i|need|want|lesson|file|of|for|to', 'giu')
const SEEK = re('öffne|zeige?|suche?|such|finde?|wo|hatten?|gemacht|geschrieben|war|waren|open|show|find|letzte[nrsm]?|last|vorige[nrsm]?')

export function wish(line: string, all: string[], plan: Slot[] = [], now = new Date()): Wish {
  const subject = subjectIn(line, all), bare = line.replace(/[?!.]+$/, '').trim()
  const goal = bare.replace(re('ich|will|möchte|muss|öffne|zeige?|geh|mir|meine?|zu|zum|zur|den|die|das|open|show|my', 'giu'), ' ').trim()
  for (const [to, words] of GOALS) if (new RegExp(`^(?:${words})$`, 'iu').test(goal)) return { kind: 'go', to }
  if (re('mitschreiben|(?:neue|new)\\s+(?:mitschrift|notiz|seite|note)').test(line)) return { kind: 'write', subject }

  // Days that are over. "Freitag" is the last one if someone looks for something, the next one if something is due.
  let rest = line, day: string | null = null, latest = false
  const cut = (r: RegExp, fn: (m: RegExpExecArray) => string | null) => {
    const m = day ? null : r.exec(rest), d = m && fn(m)
    if (d) { day = d; rest = `${rest.slice(0, m!.index)} ${rest.slice(m!.index + m![0].length)}` }
  }
  const back = (n: number) => iso(addDays(now, -n)), last = (d: number) => back((now.getDay() - d + 7) % 7 || 7)
  cut(re('vorgestern'), () => back(2))
  cut(re('gestern|yesterday'), () => back(1))
  cut(re(`(?:letzte[nr]?|vorige[nr]?|vom|von)\\s+(${DAYS.join('|')})`), (m) => last(DAYS.indexOf(m[1].toLowerCase())))
  const seek = !!day || SEEK.test(line)
  if (seek) {
    cut(re(`(?:am\\s+)?(${DAYS.join('|')})`), (m) => last(DAYS.indexOf(m[1].toLowerCase())))
    cut(re('von\\s+heute|heute|today'), () => iso(now))
  }
  if (!day && re('letzte[nrsm]?|vorige[nrsm]?|neueste[nrsm]?|zuletzt|last|latest').test(rest)) {
    latest = true
    rest = rest.replace(re('letzte[nrsm]?|vorige[nrsm]?|neueste[nrsm]?|zuletzt|last|latest|mal|time', 'giu'), ' ')
  }
  if (!seek && !latest) {
    const said = understand(line, all, plan, now)
    if (re('lernen|lern|üben|study').test(line) && !said.due) return { kind: 'learn', subject }
    // Only a subject and a date: that is a note from this day.
    const bareDay = !!subject && said.text.toLowerCase() === subject.toLowerCase() && /\d\./.test(line)
    if ((said.due && !bareDay) || re('hü|hausübung|hausaufgabe').test(line)) return { kind: 'task' }
    if (said.exam) return { kind: 'learn', subject }
  }
  if (subject) {
    // The subject may have been written in another way, like "Mathematik".
    const w = [...rest.matchAll(/[\p{L}\d]+/gu)].find((m) => subjectIn(m[0], all) === subject)
    rest = w ? `${rest.slice(0, w.index)} ${rest.slice(w.index + w[0].length)}` : rest.replace(new RegExp(subject.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), ' ')
  }
  const words = rest.replace(FILL, ' ').replace(/[?!,;:„“"']+/g, ' ').replace(/\s+/g, ' ').trim()
  return { kind: 'find', subject, day, latest, words }
}

/** When something was written: the day in its name, otherwise the last change. */
export const when = (f: TFile) => (f.extension === INK_EXT ? dayOf(f) : iso(new Date(f.stat.mtime)))
/** Notes of a subject or a day, newest first. The overview of a subject is no note. */
export const notesFor = (app: App, subject: string | null, day: string | null = null) =>
  notesOf(app).filter((f) => (!subject || subjectOf(f) === subject) && f.path !== `${subjectOf(f)}/${subjectOf(f)}.md` && f.path !== 'Aufgaben.md' && (!day || when(f) === day))
    .sort((a, b) => when(b).localeCompare(when(a)) || b.stat.mtime - a.stat.mtime)
/** What was written the last time before today. Handwriting from Brain tells the day best, then a notebook that is called like that. */
export function lastTime(app: App, subject: string | null) {
  const list = notesFor(app, subject)
  return list.find((f) => f.extension === INK_EXT && when(f) < iso()) ?? list.find((f) => f.extension !== INK_EXT && /mitschrift/i.test(f.basename)) ?? list.find((f) => f.extension !== INK_EXT) ?? list[0]
}

export const clock = (min: number) => `${pad(Math.floor(min / 60) % 24)}:${pad(min % 60)}`
/** What this moment is about. `subject` is the lesson that is on or comes next. */
export interface Moment { say: string; ask: string; subject: string | null; now: boolean; exam: Task | null }
export function moment(plan: Slot[], all: string[], tasks: Task[], now = new Date()): Moment {
  const known = (s?: Slot) => all.find((x) => x.toLowerCase() === s?.subject.toLowerCase()) ?? null
  const on = lessonAt(plan, now), next = nextLesson(plan, now), exam = tasks.find((t) => isExam(t) && t.due && daysUntil(t.due) >= 0) ?? null
  const min = now.getHours() * 60 + now.getMinutes()
  if (on) return { say: on.from > min ? `Gleich hast du ${on.subject}.` : `Du hast gerade ${on.subject}.`, ask: 'Mitschreiben, oder darf es etwas anderes sein?', subject: known(on), now: true, exam }
  if (next) return { say: `Um ${clock(next.from)} hast du ${next.subject}.`, ask: 'Was darf es sein?', subject: known(next), now: false, exam }
  if (exam && daysUntil(exam.due!) <= 7) return { say: `${exam.text} ist ${relDays(daysUntil(exam.due!))}.`, ask: 'Dafür lernen, oder darf es etwas anderes sein?', subject: null, now: false, exam }
  const open = tasks.filter((t) => t.due && daysUntil(t.due) <= 1).length
  if (open) return { say: `Bis morgen ${open === 1 ? 'ist noch eine Aufgabe' : `sind noch ${open} Aufgaben`} offen.`, ask: 'Was darf es sein?', subject: null, now: false, exam }
  const h = now.getHours()
  return { say: h < 11 ? 'Guten Morgen.' : h < 18 ? 'Hallo.' : 'Guten Abend.', ask: 'Was darf es sein?', subject: null, now: false, exam }
}
