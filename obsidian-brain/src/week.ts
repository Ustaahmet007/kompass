// The routine and the week: small steps that grow by level, and free time that fits around school, homework and tests.
import { Task, addDays, daysUntil, isExam, iso, openTasks, parseIso } from './data'
import { Slot, readPlan, subjects } from './lessons'
import { calendar, isPlanNote } from './plan'
import { subjectIn } from './when'
import type BrainPlugin from './main'

export interface Step { id: string; text: string; from: number }
export interface Group { id: string; name: string; icon: string; at: string; steps: Step[] }
/** Free time. `week` and `min` are the goal on the highest level, `easy` also fits after a long day. */
export interface Act { id: string; name: string; icon: string; h: number; week: number; min: number; from: number; easy: boolean }
/** What was done on a day: steps, glasses of water, percent, and the groups that were complete. */
export interface DayLog { d: string[]; w: number; p: number; g: string[] }
export interface Block { act: string; day: string; min: number; done?: boolean; pin?: boolean }
export interface Routine {
  groups: Group[]; acts: Act[]; water: number; level: number
  /** When this level began, and when Brain last asked about another one. */
  since: string; asked: string
  days: Record<string, DayLog>
  weeks: Record<string, Block[]>
  /** Homework that was put on another day by hand. */
  tasks: Record<string, string>
  /** What else has its time every week, and the holidays. */
  fixed: string; free: string
  /** Nothing is planned after this time. */
  bed: string
}

export const LEVELS = 4
export const BOOK = 'buch'
const steps = (id: string, ...list: [string, number][]): Step[] => list.map(([text, from], i) => ({ id: `${id}${i}`, text, from }))
export const routineDefaults = (): Routine => ({
  groups: [
    { id: 'morgen', name: 'Morgen', icon: 'sunrise', at: '07:00', steps: steps('m', ['Ein Glas Wasser trinken', 1], ['Gesicht waschen', 1], ['Zähne putzen', 2], ['Bett machen', 2]) },
    { id: 'schule', name: 'Nach der Schule', icon: 'backpack', at: 'zu Hause', steps: steps('s', ['Etwas essen', 4], ['15 Minuten Pause', 4], ['Schauen, was fällig ist', 4]) },
    { id: 'abend', name: 'Abend', icon: 'moon', at: '22:00', steps: steps('a', ['Tasche packen', 2], ['Zähne putzen', 2], ['Handy weglegen', 3]) },
  ],
  acts: [
    { id: BOOK, name: 'Buch lesen', icon: 'book-open', h: 38, week: 6, min: 20, from: 1, easy: true },
    { id: 'dehnen', name: 'Dehnen für die Haltung', icon: 'stretch-horizontal', h: 150, week: 5, min: 10, from: 1, easy: true },
    { id: 'kraft', name: 'Calisthenics', icon: 'dumbbell', h: 8, week: 3, min: 20, from: 2, easy: false },
    { id: 'schach', name: 'Schach lernen', icon: 'crown', h: 265, week: 3, min: 20, from: 2, easy: false },
    { id: 'zeichnen', name: 'Zeichnen', icon: 'pencil', h: 320, week: 2, min: 20, from: 3, easy: false },
  ],
  water: 8, level: 1, since: '', asked: '', days: {}, weeks: {}, tasks: {}, fixed: '', free: '', bed: '22:30',
})

// ---------- levels ----------
const SHARE = [0.4, 0.6, 0.8, 1]
const share = (level: number) => SHARE[Math.min(LEVELS, Math.max(1, level)) - 1]
export const timesOf = (a: Act, level: number) => (level < a.from ? 0 : Math.min(7, Math.max(1, Math.ceil(a.week * share(level) - 0.001))))
export const minutesOf = (a: Act, level: number) => (level >= LEVELS ? a.min : Math.min(a.min, Math.max(5, Math.round((a.min * share(level)) / 5) * 5)))
export const waterOf = (r: Routine) => Math.max(1, Math.round(r.water * [0.5, 0.65, 0.8, 1][Math.min(LEVELS, Math.max(1, r.level)) - 1]))
export const stepsOf = (g: Group, level: number) => g.steps.filter((s) => s.from <= level)
export const GOOD = 70

/** Whether it is time for another level. Nobody is pushed: it only asks, and not every day. */
export function offer(r: Routine, today = iso()): 'up' | 'down' | null {
  const ago = (d: string) => Math.round((parseIso(today).getTime() - parseIso(d).getTime()) / 86_400_000)
  if (!r.since || (r.asked && ago(r.asked) < 5)) return null
  const good = (days: number) => Array.from({ length: days }, (_, i) => iso(addDays(parseIso(today), -i))).filter((d) => d >= r.since && (r.days[d]?.p ?? 0) >= GOOD).length
  if (r.level < LEVELS && good(10) >= 7) return 'up'
  // Today isn't over yet, so it doesn't count against anyone.
  if (r.level > 1 && ago(r.since) >= 7 && good(8) <= 2) return 'down'
  return null
}
export function setLevel(r: Routine, level: number, today = iso()) { r.level = level; r.since = today; r.asked = '' }

export const logOf = (r: Routine, day = iso()): DayLog => (r.days[day] ??= { d: [], w: 0, p: 0, g: [] })
export const mondayOf = (d: Date) => iso(addDays(d, -((d.getDay() + 6) % 7)))
export const blocksOn = (r: Routine, day: string) => (r.weeks[mondayOf(parseIso(day))] ?? []).filter((b) => b.day === day)
/** Works out anew how much of a day is done. */
export function tally(r: Routine, day = iso()) {
  const log = logOf(r, day), goal = waterOf(r), acts = blocksOn(r, day)
  let all = 1, done = Math.min(1, log.w / goal)
  log.g = []
  for (const g of r.groups) {
    const list = stepsOf(g, r.level), n = list.filter((s) => log.d.includes(s.id)).length
    all += list.length
    done += n
    if (list.length && n === list.length) log.g.push(g.id)
  }
  all += acts.length
  done += acts.filter((b) => b.done).length
  log.p = Math.round((done / all) * 100)
  return log
}
/** Days in a row. Today only counts once it is done, and doesn't break anything before. */
export function streak(has: (day: string) => boolean, today = iso()) {
  let n = has(today) ? 1 : 0
  for (let i = 1; has(iso(addDays(parseIso(today), -i))); i++) n++
  return n
}

// ---------- days ----------
/** "2026-12-24 bis 2027-01-06" or "24.12.2026 - 6.1.2027", one per line. A single day works as well. */
export function readFree(text: string): [string, string][] {
  return text.split('\n').flatMap((l): [string, string][] => {
    const d = [...l.matchAll(/(\d{4})-(\d\d?)-(\d\d?)|(\d\d?)\.\s?(\d\d?)\.\s?(\d{4})/g)].map((m) => iso(m[1] ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date(+m[6], +m[5] - 1, +m[4])))
    return d.length ? [[d[0], d[1] ?? d[0]]] : []
  })
}
export const isFree = (r: Routine, day: string) => readFree(r.free).some(([a, b]) => a <= day && day <= b)
/** Lessons of a day. In the holidays there are none. */
export const slotsOn = (plugin: BrainPlugin, d: Date): Slot[] =>
  isFree(plugin.settings.routine, iso(d)) ? [] : readPlan(plugin.settings.plan).filter((s) => s.day === d.getDay())
export const fixedOn = (plugin: BrainPlugin, d: Date): Slot[] =>
  readPlan(plugin.settings.routine.fixed).filter((s) => s.day === d.getDay() && !(isFree(plugin.settings.routine, iso(d)) && /^schule$/i.test(s.subject)))
export const endOf = (plugin: BrainPlugin, d: Date) => Math.max(0, ...[...slotsOn(plugin, d), ...fixedOn(plugin, d)].map((s) => s.to))

export const taskKey = (t: Task) => `${t.file.path}|${t.text}`
/** The day on which homework gets done: the one someone chose, otherwise the day before. */
export function workDay(r: Routine, t: Task, today = iso()) {
  const own = r.tasks[taskKey(t)], due = t.due!
  if (own && own >= today && own <= due) return own
  const before = iso(addDays(parseIso(due), -1))
  return before < today ? today : before
}

// ---------- the week ----------
const quarter = (min: number) => Math.ceil(min / 15) * 15
/** What something takes including a breath afterwards. */
const slotOf = (min: number) => quarter(min + 5)
/** Bedtime in minutes. Anything before noon means after midnight. */
export function bedOf(r: Routine) {
  const m = /^\s*(\d\d?)[:.](\d\d)\s*$/.exec(r.bed ?? ''), min = m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : 22 * 60 + 30
  return min < 12 * 60 ? min + 24 * 60 : min
}
const SCHOOL = /(^|[^\p{L}])(hü|haus(ü|ue)bung|haus(auf|arbeit)|protokoll|referat|pr(ä|ae)sentation|aufsatz|leserbrief|zusammenfassung|arbeitsblatt|lernen|(ü|ue)ben)/iu
/** Homework takes a while, a phone call doesn't. "(40 min)" in the text says it exactly. */
export const taskMinutes = (plugin: BrainPlugin, t: Task) => lineMinutes(t) || (SCHOOL.test(t.text) || subjectIn(t.text, subjects(plugin.app)) ? 25 : 5)

export interface Room { cap: number; load: number; long: boolean; free: boolean; /** There is a workout already. */ sport?: boolean; /** Minutes left before bedtime. */ time?: number }
const SPORT = /^(sport|bsp\w*|turnen|training|pe|gym)$/i, WORKOUT = 'kraft'
const heavy = (d: Room) => d.load >= d.cap * 0.75
/** How many things fit next to school and learning, however full the day is. */
const limit = (d: Room) => (heavy(d) ? 1 : d.long ? 2 : 3)
/**
 * Puts the free time of one week onto its days. What is done or was moved by hand stays. The rest stays as long as its day allows it,
 * and what was missed gets a new place only where there is room.
 */
export function arrange(r: Routine, monday: string, today: string, rooms: Map<string, Room>): Block[] {
  const all = Array.from({ length: 7 }, (_, i) => iso(addDays(parseIso(monday), i))), days = all.filter((d) => d >= today && rooms.has(d))
  const acts = new Map(r.acts.map((a) => [a.id, a])), old = (r.weeks[monday] ?? []).filter((b) => all.includes(b.day))
  const out = old.filter((b) => b.done || (b.pin && b.day >= today && acts.has(b.act)))
  const on = (d: string) => out.filter((b) => b.day === d)
  const cost = (d: string) => on(d).filter((b) => !b.done).reduce((n, b) => n + slotOf(minutesOf(acts.get(b.act)!, r.level)), 0)
  const fits = (a: Act, d: string) => days.includes(d) && !on(d).some((b) => b.act === a.id) && on(d).length < limit(rooms.get(d)!) && cost(d) + slotOf(minutesOf(a, r.level)) <= (rooms.get(d)!.time ?? Infinity) && !(a.id === WORKOUT && rooms.get(d)!.sport) && (a.easy || !(rooms.get(d)!.long || heavy(rooms.get(d)!)))
  // Whoever starts in the middle of a week isn't behind already.
  const begun = Math.max(0, all.indexOf(r.since)), part = (7 - begun) / 7
  const want = new Map(r.acts.map((a) => [a.id, Math.ceil(timesOf(a, r.level) * part - 0.001) - out.filter((b) => b.act === a.id).length]))
  const put = (a: Act, day: string) => { out.push({ act: a.id, day, min: 0 }); want.set(a.id, want.get(a.id)! - 1) }
  for (const a of r.acts) for (const b of old) if (!out.includes(b) && b.act === a.id && want.get(a.id)! > 0 && fits(a, b.day)) put(a, b.day)
  for (const a of r.acts) while (want.get(a.id)! > 0) {
    const at = (d: string) => all.indexOf(d), mine = out.filter((b) => b.act === a.id).map((b) => at(b.day))
    const score = (d: string) => {
      const room = rooms.get(d)!, gap = mine.length ? Math.min(...mine.map((i) => Math.abs(i - at(d)))) : 7
      return room.load / room.cap + 0.45 * on(d).length + 0.9 / gap + 0.01 * at(d)
    }
    const best = days.filter((d) => fits(a, d)).sort((x, y) => score(x) - score(y))[0]
    if (!best) break
    put(a, best)
  }
  for (const b of out) if (!b.done) { const m = minutesOf(acts.get(b.act)!, r.level); b.min = heavy(rooms.get(b.day)!) ? Math.min(10, m) : m }
  return out.sort((a, b) => a.day.localeCompare(b.day) || r.acts.findIndex((x) => x.id === a.act) - r.acts.findIndex((x) => x.id === b.act))
}

export interface Item { kind: 'exam' | 'task' | 'learn' | 'act'; text: string; min: number; at: number | null; task?: Task; block?: Block; act?: Act; late?: boolean }
export interface DayPlan { day: string; date: Date; school: Slot[]; fixed: Slot[]; free: boolean; items: Item[] }
export const lineMinutes = (t: Task) => Number(/\((\d+) min\)/.exec(t.text)?.[1] ?? 0)

/** Plans the week anew and lists what belongs to each day, in the order in which it fits best. */
export async function planWeek(plugin: BrainPlugin, monday: string, now = new Date()): Promise<DayPlan[]> {
  const r = plugin.settings.routine, today = iso(now), tasks = await openTasks(plugin.app), bed = bedOf(r)
  if (!r.since) r.since = today
  const last = iso(addDays(parseIso(monday), 6)), ahead = daysUntil(last) + 1
  const exams = tasks.filter((t) => isExam(t) && t.due && t.due >= today), learn = tasks.filter((t) => isPlanNote(t.file) && t.due)
  const onDay = (t: Task) => (t.due! < today ? today : t.due!)
  const min = now.getHours() * 60 + now.getMinutes()

  // School things first, day by day from today. What doesn't fit before bedtime moves on, unless it can't wait.
  const work = new Map<string, { items: Item[]; from: number }>()
  let moved: Item[] = []
  for (let i = 0; i < ahead; i++) {
    const date = addDays(parseIso(today), i), day = iso(date), next = iso(addDays(date, 1)), end = endOf(plugin, date), items = moved
    moved = []
    for (const t of tasks) if (t.due) {
      if (isExam(t)) { if (t.due === day) items.push({ kind: 'exam', text: t.text, min: 0, at: null, task: t }) }
      else if (isPlanNote(t.file)) { if (onDay(t) === day) items.push({ kind: 'learn', text: t.text.replace(/\s*\(\d+ min\)/, ''), min: lineMinutes(t) || 20, at: null, task: t }) }
      else if (workDay(r, t, today) === day) items.push({ kind: 'task', text: t.text.replace(/\s*\(\d+ min\)/, ''), min: taskMinutes(plugin, t), at: null, task: t, late: t.due < today })
    }
    const own = (x: Item) => r.tasks[taskKey(x.task!)] === day
    const waits = (x: Item) => x.kind === 'learn' ? !exams.some((t) => t.due === next) : x.kind === 'task' && !own(x) && (x.late || x.task!.due! > next)
    const rank = (x: Item) => (x.kind === 'exam' ? 0 : x.kind === 'learn' ? 3 : waits(x) ? 2 : 1)
    items.sort((a, b) => rank(a) - rank(b))
    // Home, something to eat, and a breath. In the last half hour before bed nothing jumps away anymore.
    let at = end ? quarter(end + 45) : 11 * 60
    if (day === today) at = Math.max(at, min < bed ? Math.min(quarter(min), quarter(bed - 30)) : quarter(min))
    const stay: Item[] = []
    for (const x of items) {
      if (x.kind !== 'exam' && at + x.min <= bed) { x.at = at; at += slotOf(x.min) }
      else if (x.kind !== 'exam' && waits(x)) { moved.push(x); continue }
      stay.push(x)
    }
    work.set(day, { items: stay, from: at })
  }

  if (ahead > 0) {
    const rooms = new Map(calendar(plugin, tasks, exams, ahead, now).map((c, i): [string, Room] => {
      const d = addDays(now, i), day = iso(d)
      const more = learn.filter((t) => onDay(t) === day && !/alles wiederholen/.test(t.text)).reduce((n, t) => n + (lineMinutes(t) || 20), 0)
      return [day, { cap: c.cap, load: c.load + more, long: endOf(plugin, d) > 16 * 60, free: !slotsOn(plugin, d).length, sport: [...slotsOn(plugin, d), ...fixedOn(plugin, d)].some((s) => SPORT.test(s.subject)), time: bed - work.get(day)!.from }]
    }))
    const next = arrange(r, monday, today, rooms)
    if (JSON.stringify(next) !== JSON.stringify(r.weeks[monday])) { r.weeks[monday] = next; await plugin.saveSettings() }
  }
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(parseIso(monday), i), day = iso(date), { items, from } = work.get(day) ?? { items: [], from: 0 }
    const free = (r.weeks[monday] ?? []).filter((b) => b.day === day).flatMap((b): Item[] => {
      const act = r.acts.find((a) => a.id === b.act)
      return act ? [{ kind: 'act', text: act.name, min: b.min, at: null, block: b, act }] : []
    }).sort((a, b) => Number(a.act!.easy) - Number(b.act!.easy))
    const open = day < today ? [] : free.filter((x) => !x.block!.done), easy = open.filter((x) => x.act!.easy)
    // What is calm belongs to the end of the day, but not after bedtime.
    let at = from, eve = Math.min(21 * 60 + 30, Math.floor((bed - easy.reduce((n, x) => n + slotOf(x.min), 0)) / 15) * 15)
    for (const x of open) {
      const start = x.act!.easy ? (eve = Math.max(eve, at)) : at
      if (start + x.min > bed) continue
      x.at = start
      at = start + slotOf(x.min)
      if (x.act!.easy) eve = at
    }
    return { day, date, school: slotsOn(plugin, date), fixed: fixedOn(plugin, date), free: isFree(r, day), items: [...items, ...free] }
  })
}
