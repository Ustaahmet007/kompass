// "Mein Tag": the routine to tick off, the week that arranges itself, and a year of small squares.
import { SPOTS, Scene, touchable } from './scene'
import { Menu, Modal, Notice, Setting, setIcon } from 'obsidian'
import { Task, addDays, addTask, daysUntil, finishTask, iso, noSwipe, parseIso, relDays } from './data'
import { clock } from './ask'
import { Slot, badge, readPlan, subjects, tint } from './lessons'
import { TaskModal } from './form'
import { entered, replan } from './plan'
import { BOOK, bedOf, Block, DayPlan, Item, LEVELS, Routine, blocksOn, logOf, mondayOf, offer, planWeek, routineDefaults, setLevel, stepsOf, streak, tally, taskKey, waterOf } from './week'
import { subjectIn, understand } from './when'
import type BrainPlugin from './main'

export type Tab = 'heute' | 'woche' | 'jahr'
export interface DayHost {
  body: HTMLElement; plugin: BrainPlugin; tab: Tab; week: number
  /** False as soon as something newer is on screen. */
  current: () => boolean
  redraw: () => void
  go: (tab: Tab, week?: number) => void
  openTask: (t: Task) => void
  /** The desk above the page, where a plant grows with the day and the glass fills. */
  scene: Scene | null
  read: () => void
}
/** What was typed into "Kopf leeren" survives a redraw. */
let draft = ''
const shown = new Set<string>()
const SVG = 'http://www.w3.org/2000/svg'

/** A ring that fills up. */
export function ring(host: HTMLElement, pct: number, size: number, width: number) {
  const s = document.createElementNS(SVG, 'svg'), r = (size - width) / 2, c = 2 * Math.PI * r
  s.setAttribute('viewBox', `0 0 ${size} ${size}`)
  s.classList.add('brain-ring')
  for (const on of [false, true]) {
    const e = document.createElementNS(SVG, 'circle')
    for (const [k, v] of Object.entries({ cx: size / 2, cy: size / 2, r, 'stroke-width': width, class: on ? 'on' : '', 'stroke-dasharray': c, 'stroke-dashoffset': on ? c * (1 - pct / 100) : 0 })) e.setAttribute(k, String(v))
    s.append(e)
  }
  host.append(s)
  return (p: number) => s.lastElementChild!.setAttribute('stroke-dashoffset', String(c * (1 - p / 100)))
}
const days = (n: number) => `${n} ${n === 1 ? 'Tag' : 'Tage'}`
const span = (list: Slot[]) => {
  // Lessons of the same subject that follow each other read as one.
  const out: Slot[] = []
  for (const s of list) { const l = out[out.length - 1]; if (l && l.subject === s.subject && s.from - l.to <= 15) l.to = s.to; else out.push({ ...s }) }
  return out
}

export async function drawDay(h: DayHost) {
  const { body, plugin } = h
  const sw = body.createDiv('brain-switch three')
  for (const [id, icon, text] of [['heute', 'sun', 'Heute'], ['woche', 'calendar-days', 'Woche'], ['jahr', 'layout-grid', 'Jahr']] as const) {
    const b = sw.createEl('button', { cls: id === h.tab ? 'on' : '' })
    setIcon(b.createSpan(), icon)
    b.createSpan({ text })
    b.onclick = () => h.go(id)
  }
  const week = await planWeek(plugin, mondayOf(addDays(new Date(), h.tab === 'woche' ? h.week * 7 : 0)))
  if (!h.current()) return
  if (h.tab === 'heute') today(h, week.find((d) => d.day === iso())!)
  else if (h.tab === 'woche') weekView(h, week)
  else year(h)
}

// ---------- today ----------
function today(h: DayHost, day: DayPlan) {
  const { body, plugin } = h, r = plugin.settings.routine, log = tally(r)
  const top = body.createDiv('brain-today')
  const say = top.createDiv('brain-card hero'), dial = say.createDiv('dial'), fill = ring(dial, log.p, 132, 7), num = dial.createEl('b')
  const info = say.createDiv('brain-grow'), hour = new Date().getHours()
  info.createEl('h1', { text: hour < 11 ? 'Guten Morgen' : hour < 18 ? 'Dein Tag' : 'Guten Abend' })
  const line = info.createDiv('brain-dim'), row = info.createDiv('brain-chips left')
  row.createSpan({ cls: 'pill', text: `Stufe ${r.level} von ${LEVELS}` })
  if (day.free) row.createSpan({ cls: 'pill', text: 'Ferien' })
  row.createEl('button', { text: 'Anpassen' }).onclick = () => new RoutineModal(plugin, h.redraw).open()
  /** After every tap: numbers and ring move, the page stays where it is. */
  const count = () => {
    const l = tally(r)
    fill(l.p)
    h.scene?.grow(l.p / 100)
    num.setText(`${l.p} %`)
    line.setText(l.p >= 100 ? 'Alles geschafft. Stark!' : l.p >= 70 ? 'Das ist schon ein guter Tag.' : l.p ? 'Weiter so. Ab 70 % ist es ein guter Tag.' : 'Fang mit einer Kleinigkeit an.')
  }
  const changed = () => { count(); void plugin.saveSettings() }
  count()
  empty(h, top)

  const ask = offer(r)
  if (ask) {
    const b = body.createDiv('brain-start'), up = ask === 'up', to = r.level + (up ? 1 : -1)
    b.createSpan({ text: up ? `Das läuft richtig gut. Willst du auf Stufe ${to}? Dann kommt ein bisschen was dazu.` : `Die letzten Tage waren viel. Willst du wieder auf Stufe ${to}, mit weniger auf einmal?` })
    const x = b.createDiv('brain-row')
    x.createEl('button', { cls: 'brain-btn', text: up ? 'Noch nicht' : 'So lassen' }).onclick = () => { r.asked = iso(); void plugin.saveSettings(); h.redraw() }
    x.createEl('button', { cls: 'brain-btn main', text: `Auf Stufe ${to}` }).onclick = () => { setLevel(r, to); void plugin.saveSettings(); h.redraw() }
  }

  const cols = body.createDiv('brain-cols'), left = cols.createDiv(), right = cols.createDiv()
  // The group that fits the time of day is open.
  const now = hour < 12 ? 'morgen' : hour >= 20 ? 'abend' : ''
  for (const g of r.groups) {
    const list = stepsOf(g, r.level)
    if (!list.length) continue
    const card = left.createDiv('brain-card group'), head = card.createDiv('brain-row head')
    const all = head.createEl('button', { cls: 'brain-check-all', attr: { 'aria-label': `${g.name} ganz erledigt` } })
    const set = ring(all, 0, 40, 4)
    setIcon(all.createSpan(), g.icon)
    const t = head.createDiv('brain-grow')
    t.createEl('b', { text: g.name })
    const sub = t.createDiv('brain-dim'), flame = head.createSpan('flame')
    const arrow = head.createSpan('arrow')
    setIcon(arrow, 'chevron-down')
    const inner = card.createDiv('steps'), boxes: (() => void)[] = []
    const show = () => {
      const l = logOf(r), n = list.filter((s) => l.d.includes(s.id)).length, days = streak((d) => !!r.days[d]?.g.includes(g.id))
      set((n / list.length) * 100)
      card.toggleClass('full', n === list.length)
      sub.setText(`${g.at ? `${g.at} · ` : ''}${n} von ${list.length}`)
      flame.empty()
      if (days > 1) { setIcon(flame.createSpan(), 'flame'); flame.createSpan({ text: String(days) }) }
      boxes.forEach((f) => f())
    }
    for (const s of list) {
      const x = inner.createEl('button', { cls: 'step' })
      x.createSpan('brain-dot')
      x.createSpan({ text: s.text })
      boxes.push(() => x.toggleClass('done', logOf(r).d.includes(s.id)))
      x.onclick = () => {
        const l = logOf(r)
        l.d = l.d.includes(s.id) ? l.d.filter((i) => i !== s.id) : [...l.d, s.id]
        changed()
        show()
      }
    }
    all.onclick = (e) => {
      e.stopPropagation()
      const l = logOf(r), full = list.every((s) => l.d.includes(s.id)), ids = list.map((s) => s.id)
      l.d = full ? l.d.filter((i) => !ids.includes(i)) : [...new Set([...l.d, ...ids])]
      changed()
      show()
    }
    const open = (on: boolean) => { card.toggleClass('open', on); if (on) shown.add(g.id); else shown.delete(g.id) }
    open(shown.has(g.id) || g.id === now)
    head.onclick = () => open(!card.hasClass('open'))
    show()
  }

  // Water
  const w = left.createDiv('brain-card water'), glass = w.createDiv('glass'), level = glass.createDiv('level'), goal = waterOf(r)
  const wt = w.createDiv('brain-grow')
  wt.createEl('b', { text: 'Wasser' })
  const wn = wt.createDiv('brain-dim')
  const water = (n: number) => { const l = logOf(r); l.w = Math.max(0, l.w + n); wn.setText(`${l.w} von ${goal} Gläsern`); h.scene?.drink(l.w / goal); level.style.height = `${Math.min(100, (l.w / goal) * 100)}%`; if (n) changed() }
  for (const [icon, n, name] of [['minus', -1, 'Ein Glas weniger'], ['plus', 1, 'Ein Glas mehr']] as const) {
    const b = w.createEl('button', { cls: `round${n > 0 ? ' main' : ''}`, attr: { 'aria-label': name } })
    setIcon(b, icon)
    b.onclick = () => water(n)
  }
  water(0)
  if (h.scene) {
    touchable(h.scene.paint, SPOTS.tisch.glass, 'Ein Glas Wasser trinken', () => water(1))
    touchable(h.scene.paint, SPOTS.tisch.books, 'Lesen', h.read)
  }

  // What the day holds besides
  const plan = right.createDiv('brain-card')
  const ph = plan.createDiv('brain-row')
  ph.createEl('h3', { text: 'Heute dran' })
  const last = Math.max(0, ...[...day.school, ...day.fixed].map((s) => s.to))
  ph.createSpan({ cls: 'brain-dim', text: last ? `Schule und Termine bis ${clock(last)}` : 'keine Schule' })
  ph.createDiv('brain-grow')
  plus(h, ph, day.day)
  if (!day.items.length) plan.createDiv({ cls: 'brain-dim', text: 'Nichts geplant. Genieß es.' })
  for (const x of day.items) itemRow(h, plan, x, changed)
  const foot = plan.createDiv('brain-chips left foot')
  foot.createEl('button', { text: 'Ganze Woche' }).onclick = () => h.go('woche')
  foot.createEl('button', { text: 'Buch öffnen' }).onclick = () => void plugin.show('lesen')
}
function plus(h: DayHost, host: HTMLElement, day: string) {
  const b = host.createEl('button', { cls: 'brain-btn main brain-plus' })
  setIcon(b.createSpan(), 'plus')
  b.createSpan({ text: 'Aufgabe' })
  b.onclick = () => new TaskModal(h.plugin.app, h.plugin, '', '', false, day).open()
}
function itemRow(h: DayHost, host: HTMLElement, x: Item, changed: () => void) {
  const { plugin } = h, row = host.createDiv('brain-item')
  look(h, row, x)
  const box = row.createEl('button', { cls: 'tick', attr: { 'aria-label': 'Erledigt' } })
  box.createSpan('brain-dot')
  const t = row.createDiv('brain-grow')
  t.createEl('b', { text: x.text })
  t.createDiv({ cls: 'brain-dim', text: [x.at !== null && `ab ${clock(x.at)}`, x.min && `${x.min} min`, x.kind === 'task' && x.task?.due && `fällig ${relDays(daysUntil(x.task.due))}`, x.kind === 'exam' && 'heute ist der Test', x.kind !== 'exam' && x.at === null && !x.block?.done && 'vor dem Schlafen kein Platz mehr'].filter(Boolean).join(' · ') })
  if (x.kind === 'exam') box.remove()
  row.toggleClass('done', !!x.block?.done)
  box.onclick = async () => {
    if (x.block) { x.block.done = !x.block.done; row.toggleClass('done', x.block.done); return changed() }
    if (x.task && (await finishTask(plugin.app, x.task))) { row.addClass('done'); window.setTimeout(() => h.current() && h.redraw(), 700) } else h.redraw()
  }
  if (x.task) t.onclick = () => h.openTask(x.task!)
  if (x.act) {
    const go = row.createEl('button', { cls: 'brain-tool', attr: { 'aria-label': x.act.id === BOOK ? 'Buch öffnen' : `${x.min} Minuten starten` } })
    setIcon(go, x.act.id === BOOK ? 'book-open' : 'play')
    go.onclick = () => void (x.act!.id === BOOK ? plugin.show('lesen') : plugin.focus(x.min))
  }
}
/** Colour of the subject, or the one of the free time. */
function look(h: DayHost, el: HTMLElement, x: Item) {
  const { app } = h.plugin
  tint(app, el, x.task ? subjectIn(x.text, subjects(app)) : null)
  if (x.act) el.style.setProperty('--h', String(x.act.h))
}

// ---------- empty your head ----------
interface Thought { text: string; due: string | null; exam: boolean; subject: string | null }
function empty(h: DayHost, host: HTMLElement) {
  const c = host.createDiv('brain-card dump')
  const r = c.createDiv('brain-row')
  r.createEl('h3', { text: 'Kopf leeren' })
  r.createSpan({ cls: 'brain-dim', text: 'ein Gedanke pro Zeile' })
  const t = c.createEl('textarea', { attr: { placeholder: 'HÜ Mathe bis Freitag\nPhysik Test am 15.1.\nOma anrufen morgen', 'aria-label': 'Kopf leeren', rows: '3' } })
  t.value = draft
  const go = c.createEl('button', { cls: 'brain-btn main', text: 'Sortieren' })
  t.oninput = () => { draft = t.value; go.disabled = !draft.trim() }
  go.disabled = !draft.trim()
  go.onclick = () => new DumpModal(h.plugin, draft, () => { draft = ''; h.redraw() }).open()
}
export class DumpModal extends Modal {
  constructor(private plugin: BrainPlugin, private said: string, private saved: () => void) { super(plugin.app) }
  onOpen() {
    const { app, plugin, contentEl: el } = this, all = subjects(app), plan = readPlan(plugin.settings.plan)
    this.modalEl.addClass('brain-sheet')
    el.addClass('brain-app', 'brain-modal')
    this.titleEl.setText('Passt das so?')
    const list: Thought[] = this.said.split('\n').map((l) => l.replace(/^\s*[-*•]\s*/, '').trim()).filter(Boolean).map((l) => understand(l, all, plan))
    const box = el.createDiv('brain-thoughts'), foot = el.createDiv('brain-row end')
    foot.createEl('button', { cls: 'brain-btn', text: 'Abbrechen' }).onclick = () => this.close()
    const go = foot.createEl('button', { cls: 'brain-btn main' })
    const draw = () => {
      box.empty()
      go.setText(list.length === 1 ? 'Eintragen' : `Alle ${list.length} eintragen`)
      go.disabled = !list.length
      for (const x of list) {
        const r = tint(app, box.createDiv('brain-thought'), x.subject)
        badge(r, x.subject ?? '', x.exam ? 'graduation-cap' : 'list-checks')
        const t = r.createDiv('text')
        t.createEl('b', { text: x.text })
        t.createEl('small', { text: [x.exam ? 'Test' : x.subject ? 'Hausübung' : 'Aufgabe', x.due ? relDays(daysUntil(x.due)) : 'ohne Datum'].join(' · ') })
        const kind = r.createEl('button', { cls: 'brain-btn', text: x.exam ? 'Doch kein Test' : 'Ist ein Test' })
        kind.onclick = () => { x.exam = !x.exam; draw() }
        const d = r.createEl('input', { type: 'date', cls: 'brain-date', value: x.due ?? '', attr: { 'aria-label': 'Datum' } })
        d.onchange = () => { x.due = d.value || null; draw() }
        const no = r.createEl('button', { cls: 'brain-tool', attr: { 'aria-label': 'Weglassen' } })
        setIcon(no, 'x')
        no.onclick = () => { list.remove(x); draw() }
      }
    }
    draw()
    let busy = false
    go.onclick = async () => {
      if (busy) return
      const lost = list.find((x) => x.exam && !x.due)
      if (lost) return void new Notice(`Wann ist „${lost.text}"? Wähl noch den Tag aus.`)
      busy = true
      for (const x of list) await addTask(app, x.exam && !/#\p{L}/u.test(x.text) ? `${x.text} #test` : x.text, x.due)
      this.close()
      this.saved()
      new Notice(list.length === 1 ? 'Eingetragen.' : `${list.length} Sachen eingetragen.`)
      const tests = list.filter((x) => x.exam)
      if (tests.length === 1) await entered(plugin, true, tests[0].due, tests[0].text)
      else {
        await replan(plugin)
        if (tests.length) new Notice('Unter Lernen sagst du Brain noch, was bei den Tests drankommt.', 8000)
      }
    }
  }
  onClose() { this.contentEl.empty() }
}

// ---------- week ----------
function weekView(h: DayHost, week: DayPlan[]) {
  const { body, plugin } = h, r = plugin.settings.routine
  const head = body.createDiv('brain-row weekhead')
  const step = (icon: string, name: string, n: number) => { const b = head.createEl('button', { cls: 'brain-tool', attr: { 'aria-label': name } }); setIcon(b, icon); b.onclick = () => h.go('woche', h.week + n) }
  step('chevron-left', 'Woche davor', -1)
  const say = (d: Date) => d.toLocaleDateString('de-AT', { day: 'numeric', month: 'long' })
  head.createEl('h3', { text: h.week === 0 ? 'Diese Woche' : h.week === 1 ? 'Nächste Woche' : `${say(week[0].date)} bis ${say(week[6].date)}` })
  step('chevron-right', 'Woche danach', 1)
  head.createSpan({ cls: 'brain-dim brain-grow', text: 'Zieh Hausübungen und Freizeit auf einen anderen Tag, oder tipp darauf. Den Rest ordnet Brain neu.' })
  plus(h, head, week.some((d) => d.day === iso()) ? iso() : week[0].day)
  const grid = noSwipe(body.createDiv('brain-days')), cols: HTMLElement[] = []

  const move = async (x: Item, to: string) => {
    if (x.task) {
      if (to > x.task.due!) return void new Notice(`Das ist schon ${relDays(daysUntil(x.task.due!))} fällig.`)
      r.tasks[taskKey(x.task)] = to
    } else if (x.block) {
      if (week.find((d) => d.day === to)!.items.some((y) => y.act === x.act)) return void new Notice(`${x.text} steht an dem Tag schon.`)
      x.block.day = to
      x.block.pin = true
    }
    await plugin.saveSettings()
    if (x.task) await replan(plugin)
    h.redraw()
  }
  for (const d of week) {
    const past = d.day < iso(), c = grid.createDiv(`col${d.day === iso() ? ' now' : ''}${past ? ' past' : ''}`)
    c.dataset.day = d.day
    cols.push(c)
    const top = c.createDiv('top')
    top.createSpan({ text: d.date.toLocaleDateString('de-AT', { weekday: 'short' }).replace('.', '') })
    top.createEl('b', { text: String(d.date.getDate()) })
    const log = r.days[d.day]
    if (log && d.day <= iso()) ring(top, log.p, 26, 4)
    if (d.free) c.createDiv({ cls: 'lesson', text: 'Ferien' })
    for (const s of span([...d.school, ...d.fixed].sort((a, b) => a.from - b.from))) {
      const l = tint(plugin.app, c.createDiv('lesson'), subjects(plugin.app).find((n) => n.toLowerCase() === s.subject.toLowerCase()) ?? null)
      l.createSpan({ text: s.subject })
      l.createSpan({ cls: 'brain-dim', text: clock(s.from) })
    }
    for (const x of d.items) {
      const e = c.createDiv(`item ${x.kind}${x.block?.done ? ' done' : ''}`)
      look(h, e, x)
      e.createEl('b', { text: x.text })
      e.createSpan({ text: x.kind === 'exam' ? 'Test' : [x.at !== null && clock(x.at), `${x.min} min`].filter(Boolean).join(' · ') })
      const free = !past && !x.block?.done && (x.kind === 'act' || x.kind === 'task')
      if (!free) { if (x.task) e.onclick = () => h.openTask(x.task!); continue }
      drag(e, grid, cols, (to) => { if (to !== d.day && to >= iso()) void move(x, to) }, (at) => {
        const m = new Menu()
        if (x.task) m.addItem((i) => i.setTitle('Öffnen').setIcon('file-text').onClick(() => h.openTask(x.task!)))
        for (const y of week) if (y.day >= iso() && y.day !== d.day && (!x.task || y.day <= x.task.due!))
          m.addItem((i) => i.setTitle(`Auf ${y.date.toLocaleDateString('de-AT', { weekday: 'long' })}`).setIcon('calendar-days').onClick(() => void move(x, y.day)))
        m.showAtPosition(at)
      })
    }
    if (!past) {
      const add = c.createEl('button', { cls: 'plus', attr: { 'aria-label': `Aufgabe am ${d.date.toLocaleDateString('de-AT', { weekday: 'long' })}` } })
      setIcon(add, 'plus')
      add.onclick = () => new TaskModal(plugin.app, plugin, '', '', false, d.day).open()
    }
  }
}
/** Sideways it moves to another day, up and down the page still scrolls. A tap does something else. */
function drag(e: HTMLElement, grid: HTMLElement, cols: HTMLElement[], drop: (day: string) => void, tap: (at: { x: number; y: number }) => void) {
  let from: { x: number; y: number; id: number } | null = null, moving = false
  const over = (x: number) => cols.find((c) => { const b = c.getBoundingClientRect(); return x >= b.left && x <= b.right })
  const end = () => { from = null; moving = false; e.removeClass('moving'); e.style.transform = ''; cols.forEach((c) => c.removeClass('over')); grid.removeClass('drags') }
  e.addClass('free')
  e.onpointerdown = (v) => { if (!from) { from = { x: v.clientX, y: v.clientY, id: v.pointerId }; e.setPointerCapture(v.pointerId); grid.addClass('drags') } }
  e.onpointermove = (v) => {
    if (!from || v.pointerId !== from.id) return
    const dx = v.clientX - from.x, dy = v.clientY - from.y
    if (!moving && Math.hypot(dx, dy) < 8) return
    moving = true
    e.addClass('moving')
    e.style.transform = `translate(${dx}px, ${dy}px)`
    const c = over(v.clientX)
    cols.forEach((x) => x.toggleClass('over', x === c && !x.hasClass('past')))
  }
  e.onpointerup = (v) => {
    if (!from || v.pointerId !== from.id) return
    const was = moving, c = over(v.clientX)
    end()
    if (!was) tap({ x: v.clientX, y: v.clientY })
    else if (c) drop(c.dataset.day!)
  }
  e.onpointercancel = end
}

// ---------- year ----------
function year(h: DayHost) {
  const { body, plugin } = h, r = plugin.settings.routine, known = Object.keys(r.days).sort()
  const good = known.filter((d) => r.days[d].p >= 70), row = streak((d) => (r.days[d]?.p ?? 0) >= 70)
  let best = 0
  for (const d of good) { let n = 1; while (good.includes(iso(addDays(parseIso(d), n)))) n++; best = Math.max(best, n) }
  const top = body.createDiv('brain-stats')
  for (const [n, text] of [[days(row), 'in Folge gut'], [days(best), 'längste Serie'], [days(good.length), 'insgesamt gut']]) { const s = top.createDiv('brain-card'); s.createEl('b', { text: n }); s.createDiv({ cls: 'brain-dim', text }) }
  // It fills from the left. After a year the oldest week drops out.
  const monday = parseIso(mondayOf(new Date())), first = parseIso(mondayOf(parseIso(known[0] ?? iso())))
  const start = addDays(monday, -52 * 7) > first ? addDays(monday, -52 * 7) : first
  const card = body.createDiv('brain-card'), scroll = noSwipe(card.createDiv('brain-yearbox')), grid = scroll.createDiv('brain-year'), info = card.createDiv({ cls: 'brain-dim', text: 'Jedes Kästchen ist ein Tag. Je mehr du geschafft hast, desto kräftiger. Tipp eins an.' })
  let month = -1
  for (let w = 0; w < 53; w++) {
    const col = grid.createDiv('w'), d0 = addDays(start, w * 7), name = col.createSpan('m')
    if (d0.getMonth() !== month) { month = d0.getMonth(); name.setText(d0.toLocaleDateString('de-AT', { month: 'short' }).replace('.', '')) }
    for (let i = 0; i < 7; i++) {
      const d = addDays(d0, i), key = iso(d), p = r.days[key]?.p ?? 0, c = col.createDiv(`d${key === iso() ? ' now' : ''}${key > iso() ? ' later' : ''}`)
      c.style.setProperty('--p', String(p / 100))
      c.onclick = () => info.setText(`${d.toLocaleDateString('de-AT', { weekday: 'long', day: 'numeric', month: 'long' })}: ${key > iso() ? 'kommt noch' : `${p} % geschafft${r.days[key]?.w ? `, ${r.days[key].w} Gläser Wasser` : ''}`}`)
    }
  }
}

// ---------- changing it ----------
export class RoutineModal extends Modal {
  constructor(private plugin: BrainPlugin, private saved: () => void) { super(plugin.app) }
  onOpen() { this.modalEl.addClass('brain-sheet'); this.titleEl.setText('Routine anpassen'); this.contentEl.addClass('brain-app', 'brain-modal', 'brain-routine'); this.draw() }
  private draw() {
    const { contentEl: el } = this, r = this.plugin.settings.routine, top = el.scrollTop
    el.empty()
    const id = () => `x${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`
    const from = (host: HTMLElement, x: { from: number }) => {
      const s = host.createEl('select', { cls: 'dropdown', attr: { 'aria-label': 'Ab welcher Stufe' } })
      for (let n = 1; n <= LEVELS; n++) s.createEl('option', { value: String(n), text: `ab Stufe ${n}` })
      s.value = String(x.from)
      s.onchange = () => { x.from = Number(s.value) }
    }
    const text = (host: HTMLElement, value: string, name: string, set: (v: string) => void, cls = '') => { const i = host.createEl('input', { type: 'text', value, cls, attr: { 'aria-label': name } }); i.oninput = () => set(i.value); return i }
    const count = (host: HTMLElement, value: number, name: string, max: number, set: (v: number) => void) => {
      const l = host.createEl('label')
      const i = l.createEl('input', { type: 'number', value: String(value), attr: { 'aria-label': name, min: '1', max: String(max), inputmode: 'numeric' } })
      l.createSpan({ cls: 'brain-dim', text: name })
      i.onchange = () => { const v = Math.min(max, Math.max(1, Math.round(Number(i.value)) || 1)); i.value = String(v); set(v) }
    }
    const bin = (host: HTMLElement, name: string, fn: () => void) => { const b = host.createEl('button', { cls: 'brain-tool', attr: { 'aria-label': name } }); setIcon(b, 'trash-2'); b.onclick = () => { fn(); this.draw() } }
    const more = (host: HTMLElement, name: string, fn: () => void) => { host.createEl('button', { cls: 'brain-btn add', text: `+ ${name}` }).onclick = () => { fn(); this.draw() } }

    new Setting(el).setName('Stufe').setDesc('Weiter oben kommt mehr dazu. Brain fragt von selbst, wenn es gut läuft.').addDropdown((d) => {
      for (let n = 1; n <= LEVELS; n++) d.addOption(String(n), `Stufe ${n}`)
      d.setValue(String(r.level)).onChange((v) => setLevel(r, Number(v)))
    })
    for (const g of r.groups) {
      const c = el.createDiv('brain-card'), h = c.createDiv('brain-row')
      text(h, g.name, 'Name der Gruppe', (v) => { g.name = v }, 'strong')
      text(h, g.at, 'Wann', (v) => { g.at = v }, 'short')
      bin(h, 'Gruppe löschen', () => r.groups.remove(g))
      for (const s of g.steps) {
        const row = c.createDiv('brain-row')
        text(row, s.text, 'Schritt', (v) => { s.text = v })
        from(row, s)
        bin(row, 'Schritt löschen', () => g.steps.remove(s))
      }
      more(c, 'Schritt', () => g.steps.push({ id: id(), text: '', from: r.level }))
    }
    more(el, 'Gruppe', () => r.groups.push({ id: id(), name: 'Neue Gruppe', icon: 'sparkles', at: '', steps: [] }))
    const c = el.createDiv('brain-card')
    c.createEl('h3', { text: 'Freizeit' })
    c.createDiv({ cls: 'brain-dim', text: 'Das Ziel für Stufe 4. Darunter ist es entsprechend weniger. Was oben steht, bekommt zuerst einen Platz.' })
    for (const [i, a] of r.acts.entries()) {
      const row = c.createDiv('brain-row acts')
      text(row, a.name, 'Name', (v) => { a.name = v })
      count(row, a.week, 'mal pro Woche', 7, (v) => { a.week = v })
      count(row, a.min, 'Minuten', 180, (v) => { a.min = v })
      from(row, a)
      const up = row.createEl('button', { cls: 'brain-tool', attr: { 'aria-label': 'Wichtiger' } })
      setIcon(up, 'arrow-up')
      up.disabled = !i
      up.onclick = () => { r.acts.splice(i - 1, 0, r.acts.splice(i, 1)[0]); this.draw() }
      bin(row, 'Löschen', () => r.acts.remove(a))
    }
    more(c, 'Freizeit', () => r.acts.push({ id: id(), name: '', icon: 'sparkles', h: (r.acts.length * 67) % 360, week: 2, min: 20, from: r.level, easy: false }))
    const area = (name: string, desc: string, get: string, set: (v: string) => void) => new Setting(el).setName(name).setDesc(desc).addTextArea((t) => { t.inputEl.addClass('brain-plan'); t.setValue(get).onChange(set) })
    new Setting(el).setName('Wasser').setDesc('Gläser am Tag auf Stufe 4.').addText((t) => { t.inputEl.type = 'number'; t.setValue(String(r.water)).onChange((v) => { const n = Math.round(Number(v)); if (n > 0 && n < 31) r.water = n }) })
    new Setting(el).setName('Schlafenszeit').setDesc('Danach plant Brain nichts mehr. Was nicht mehr passt, kommt am nächsten Tag dran.').addText((t) => {
      t.inputEl.type = 'time'
      t.inputEl.setAttr('aria-label', 'Schlafenszeit')
      t.setValue(clock(bedOf(r))).onChange((v) => { if (/^\d\d:\d\d/.test(v)) r.bed = v.slice(0, 5) })
    })
    area('Feste Termine', 'Jede Woche gleich, eine Zeile pro Termin. Zum Beispiel: Di 18:00-19:30 Training', r.fixed, (v) => { r.fixed = v })
    area('Ferien', 'Dann gibt es keine Schule. Zum Beispiel: 24.12.2026 bis 6.1.2027', r.free, (v) => { r.free = v })
    const foot = el.createDiv('brain-row end')
    foot.createEl('button', { cls: 'brain-btn', text: 'Vorschlag wiederherstellen' }).onclick = () => { const d = routineDefaults(); r.groups = d.groups; r.acts = d.acts; r.water = d.water; this.draw() }
    foot.createEl('button', { cls: 'brain-btn main', text: 'Fertig' }).onclick = () => this.close()
    el.scrollTop = top
  }
  onClose() {
    const { plugin } = this, r: Routine = plugin.settings.routine
    // Lines that were left empty were only started.
    for (const g of r.groups) g.steps = g.steps.filter((s) => s.text.trim())
    r.acts = r.acts.filter((a) => a.name.trim())
    this.contentEl.empty()
    tally(r)
    void plugin.saveSettings().then(() => replan(plugin)).then(this.saved)
  }
}

/** Reading long enough ticks off today's reading, also on a day it wasn't planned for. */
export async function readToday(plugin: BrainPlugin, minutes: number) {
  const r = plugin.settings.routine, day = iso(), act = r.acts.find((a) => a.id === BOOK)
  if (!act) return false
  const mine: Block | undefined = blocksOn(r, day).find((b) => b.act === BOOK)
  if (mine?.done || minutes < (mine?.min ?? 10)) return false
  if (mine) mine.done = true
  else (r.weeks[mondayOf(new Date())] ??= []).push({ act: BOOK, day, min: Math.round(minutes), done: true })
  tally(r, day)
  await plugin.saveSettings()
  return true
}
