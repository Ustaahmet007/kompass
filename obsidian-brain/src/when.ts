// Understands a line the way it is said in class: "HÜ Mathe Nr. 5 bis morgen", "Physik Test am Freitag".
import { addDays, iso } from './data'
import type { Slot } from './lessons'

export interface Said { text: string; due: string | null; exam: boolean; subject: string | null }

// \b doesn't know umlauts.
const A = '(?<![\\p{L}\\d])', Z = '(?![\\p{L}\\d])'
const re = (s: string) => new RegExp(A + s + Z, 'iu')
/** "bis zum", "am", "für den" and so on, which go away together with the date. */
const PRE = '(?:(?:bis(?:\\s+(?:zum|am))?|am|für(?:\\s+den)?|zum|fällig(?:\\s+am)?|due)\\s+)?'
const DAYS = ['sonntag', 'montag', 'dienstag', 'mittwoch', 'donnerstag', 'freitag', 'samstag']
const SHORT = ['so', 'mo', 'di', 'mi', 'do', 'fr', 'sa']
const MONTHS = ['jän|jan', 'feb', 'mär|mar', 'apr', 'mai', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dez']
const COUNT: Record<string, number> = { einem: 1, einer: 1, zwei: 2, drei: 3, vier: 4, fünf: 5, sechs: 6 }
const LONG: Record<string, string> = {
  mathematik: 'mathe', geo: 'geografie', geographie: 'geografie', gesch: 'geschichte', werkstatt: 'werkstätte', phy: 'physik', eng: 'englisch', english: 'englisch', physics: 'physik', math: 'mathe', maths: 'mathe', german: 'deutsch', history: 'geschichte', geography: 'geografie', deu: 'deutsch', messtechnik: 'mtrs', hardwareentwicklung: 'hwe', digitaltechnik: 'dic', softwareentwicklung: 'fsst', kommunikationssysteme: 'ksn',
}

/** The subject a line is about: the first one that is mentioned. */
export function subjectIn(text: string, all: string[]): string | null {
  const known = new Map(all.map((s) => [s.toLowerCase(), s]))
  for (const [w] of text.toLowerCase().matchAll(/[\p{L}\d]+/gu)) {
    const s = known.get(w) ?? known.get(LONG[w] ?? '')
    if (s) return s
  }
  // Names of several words.
  return all.find((s) => /[^\p{L}\d]/u.test(s) && text.toLowerCase().includes(s.toLowerCase())) ?? null
}

const EXAM = re('(?:test|schularbeit|sa|smü|lzk|prüfung|klausur|matura)')
/** Something to do for or after a test is a task, not the test itself. */
const AROUND = re('(?:für|lernen|lern|üben|verbessern|verbesserung|berichtigung|unterschrift|unterschreiben|wiederholen|vorbereiten)')
export const looksLikeExam = (text: string) => EXAM.test(text) && !AROUND.test(text)

function find(text: string, now: Date, subject: string | null, plan: Slot[]): [RegExpExecArray, Date] | null {
  let m: RegExpExecArray | null
  /** The next such day after today. */
  const next = (day: number) => addDays(now, (day - now.getDay() + 7) % 7 || 7)
  if ((m = re(`${PRE}(heute|übermorgen|morgen)`).exec(text))) return [m, addDays(now, { heute: 0, morgen: 1, übermorgen: 2 }[m[1].toLowerCase()]!)]
  if (subject && (m = re(`${PRE}(?:zur\\s+|in\\s+der\\s+)?nächste[rn]?\\s+(?:stunde|mal)`).exec(text))) {
    const days = plan.filter((s) => s.subject.toLowerCase() === subject.toLowerCase()).map((s) => next(s.day)).sort((a, b) => +a - +b)
    if (days.length) return [m, days[0]]
  }
  if ((m = re(`${PRE}in\\s+(\\d{1,2}|${Object.keys(COUNT).join('|')})\\s+(tag|woche)(?:en|n)?`).exec(text)))
    return [m, addDays(now, (COUNT[m[1].toLowerCase()] ?? Number(m[1])) * (m[2].toLowerCase() === 'woche' ? 7 : 1))]
  if ((m = re(`${PRE}(?:(?:nächsten|kommenden|diesen)\\s+)?(${DAYS.join('|')})`).exec(text))) return [m, next(DAYS.indexOf(m[1].toLowerCase()))]
  // "do" and "so" are words as well, so the short names need a word before them.
  if ((m = re(`(?:bis|am|für|zum)\\s+(${SHORT.join('|')})\\.?`).exec(text))) return [m, next(SHORT.indexOf(m[1].toLowerCase()))]

  const date = (d: number, mo: number, y?: string) => {
    let t = new Date(y ? (y.length === 2 ? 2000 : 0) + Number(y) : now.getFullYear(), mo - 1, d)
    if (!y && iso(t) < iso(now)) t = new Date(now.getFullYear() + 1, mo - 1, d)
    return t.getDate() === d && t.getMonth() === mo - 1 ? t : null
  }
  if ((m = re(`${PRE}(\\d{1,2})\\.\\s*(${MONTHS.join('|')})\\p{L}*\\.?(?:\\s+(\\d{4}))?`).exec(text))) {
    const name = m[2].toLowerCase(), t = date(+m[1], MONTHS.findIndex((x) => x.split('|').includes(name)) + 1, m[3])
    if (t) return [m, t]
  }
  // "Nr. 5.3." is an exercise, unless it says "bis 5.3.".
  for (const x of text.matchAll(new RegExp(`${A}${PRE}(\\d{1,2})\\.\\s?(\\d{1,2})\\.(\\d{4}|\\d{2})?${Z}`, 'giu'))) {
    if (/(?:nr|nummer|bsp|beispiel|aufg|aufgabe|kap|kapitel|s|seite|übung)\.?\s*$/iu.test(text.slice(0, x.index)) && /^\d/.test(x[0])) continue
    const t = date(+x[1], +x[2], x[3])
    if (t) return [x as RegExpExecArray, t]
  }
  return null
}

export function understand(line: string, all: string[], plan: Slot[] = [], now = new Date()): Said {
  const subject = subjectIn(line, all)
  const hit = find(line, now, subject, plan)
  const text = (hit ? `${line.slice(0, hit[0].index)} ${line.slice(hit[0].index + hit[0][0].length)}` : line)
    .replace(/\s+/g, ' ').replace(/\s+([,.;:!])/g, '$1').replace(/^[\s,;:–-]+|[\s,;:–-]+$/g, '')
  return { text: text || line.trim(), due: hit ? iso(hit[1]) : null, exam: looksLikeExam(line), subject }
}
