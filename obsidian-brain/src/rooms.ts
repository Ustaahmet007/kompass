import { Component, ItemView, MarkdownRenderer, Menu, Notice, TFile, ViewStateResult, WorkspaceLeaf, debounce, setIcon } from 'obsidian'
import { lamp } from './light'
import {
  Card, INK_EXT, Task, addDays, cards, daysUntil, ensureFolder, filesOf, finishTask, hash, isExam, iso, links, noSwipe, openTasks, pad, parseIso, projects, relDays,
} from './data'
import { Goal, clock, lastTime, moment, notesFor, when, wish } from './ask'
import { getKey } from './claude'
import { CardsModal } from './exam'
import { ContentModal, chosenFiles, examKey, examSubject, isPlanNote, labelOf, planPath } from './plan'
import { TaskModal, lineInput, taskForm } from './form'
import { subjectIn } from './when'
import { Hit, search } from './search'
import { SubjectModal, dayOf, readPlan, file, inkFiles, niceDay, subjectOf, subjects, topicOf, tint } from './lessons'
import { preview, writeOn } from './ink'
import { Reader, booksOf, drawShelf } from './book'
import { Tab, drawDay } from './day'
import { isFree, planWeek, mondayOf, slotsOn, tally } from './week'
import { fitCanvas } from './universe'
import { drawCup } from './cafe'
import { BALL, SEATS, SPOTS, STACKS, Place, Seat, WEATHERS, Weather, drawScene } from './scene'
import { KlangModal } from './klang'
import type BrainPlugin from './main'

export const VIEW_ROOM = 'brain-room'
export const ROOMS = {
  zentrale: ['Zentrale', 'aperture'],
  tag: ['Mein Tag', 'circle-check-big'],
  mitschriften: ['Mitschriften', 'notebook-pen'],
  aufgaben: ['Aufgaben', 'list-checks'],
  lernen: ['Lernen', 'graduation-cap'],
  claude: ['Claude', 'sparkles'],
  lesen: ['Lesen', 'book-open'],
  projekte: ['Projekt-Labor', 'flask-conical'],
  fokus: ['Fokus', 'timer'],
} as const
export type Room = keyof typeof ROOMS
/** The rooms for every day. The others are under "Mehr". */
/** So many flashcards a day, the others wait. */
const DAILY = 20
export const MAIN: Room[] = ['zentrale', 'tag', 'mitschriften', 'aufgaben', 'lernen', 'lesen']
/** Rooms that have become part of another one. Old tabs still ask for them. */
const MOVED: Record<string, Room> = { recherche: 'mitschriften', karten: 'lernen' }

const SIZE = 'Welche Größe?'
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** Rooms that show what is in the notes and so change with them. */
const LIVE: Room[] = ['zentrale', 'tag', 'mitschriften', 'projekte', 'aufgaben', 'lernen']

export class RoomView extends ItemView {
  private room: Room = 'zentrale'
  private body!: HTMLElement
  private raf = 0
  private tick = 0
  /** Counts up with every redraw, so slow work from an older one can tell it is outdated. */
  private run = 0
  private md = new Component()
  private query = ''
  /** The subject whose handwritten notes are shown, or all. */
  private subject: string | null = null
  /** The day on screen, and whether the notes changed while nobody was looking. */
  private day = ''
  private stale = false
  private painting = false
  /** The test someone is learning for, and whether they are in the middle of the cards. */
  private exam: string | null = null
  private practising = false
  /** Blends the café into the light of this hour. Then what the start page was drawn for, whether cups are on the table, and how to skip the wait for one. */
  private sky: (() => void) | null = null
  private hurry: (() => void) | null = null
  private moment = ''
  private asked = false
  /** What "Mein Tag" shows, and the book that lies open. */
  private tab: Tab = 'heute'
  private week = 0
  private reading: TFile | null = null
  private reader: Reader | null = null
  navigation = true

  constructor(leaf: WorkspaceLeaf, private plugin: BrainPlugin) { super(leaf) }
  getViewType() { return VIEW_ROOM }
  // Obsidian may ask for these before the fields above are set.
  getDisplayText() { return ROOMS[this.room ?? 'zentrale'][0] }
  getIcon() { return ROOMS[this.room ?? 'zentrale'][1] }
  getState() { return { room: this.room } }
  async setState(state: any, result: ViewStateResult) {
    const want = MOVED[state?.room] ?? state?.room
    const room: Room = want in ROOMS ? want : this.room
    if (room !== this.room) result.history = true // makes the back button work between rooms
    this.room = room
    await super.setState(state, result)
    this.draw()
  }

  async onOpen() {
    this.contentEl.empty()
    this.contentEl.addClass('brain-app', 'brain-page')
    this.registerDomEvent(this.contentEl, 'scroll', () => this.contentEl.toggleClass('down', this.contentEl.scrollTop > 4))
    const changed = debounce(() => {
      if (LIVE.includes(this.room)) this.stale = true
      check()
    }, 1500, true)
    const check = () => {
      this.sky?.()
      if (!this.contentEl.isShown() || this.asked || this.practising || this.hurry || (this.room === 'mitschriften' && this.query) || this.contentEl.querySelector('.drags')) return
      if (!(this.stale || this.day !== iso() || (this.room === 'zentrale' && this.moment !== this.lesson()))) return
      // Don't redraw under someone who is typing; the next check catches up.
      const at = document.activeElement
      if (!(this.contentEl.contains(at) && /^(INPUT|TEXTAREA)$/.test(at!.tagName))) this.draw(true)
    }
    this.registerDomEvent(window, 'brain-light' as keyof WindowEventMap, () => { this.sky?.(); if (this.room === 'mitschriften' && !(this.contentEl.contains(document.activeElement) && /^(INPUT|TEXTAREA)$/.test(document.activeElement!.tagName))) this.draw(true) })
    this.registerDomEvent(window, 'brain-room' as keyof WindowEventMap, () => { if (!this.practising && !this.contentEl.hasClass('reads')) this.draw(true) })
    this.registerEvent(this.app.metadataCache.on('resolved', changed))
    this.registerEvent(this.app.vault.on('delete', changed))
    this.registerEvent(this.app.vault.on('rename', changed))
    // A new task should be there at once.
    this.registerEvent(this.app.vault.on('modify', (f) => { if (f.path === 'Aufgaben.md') { this.stale = true; window.setTimeout(check, 100) } }))
    // Obsidian doesn't look into handwritten notes, so nobody else reports a change there.
    for (const f of [this.app.vault.on('create', (x) => { if (x instanceof TFile && x.extension === INK_EXT) changed() }), this.app.vault.on('modify', (x) => { if (x instanceof TFile && x.extension === INK_EXT) changed() })]) this.registerEvent(f)
    this.registerEvent(this.app.workspace.on('layout-change', check))
    this.registerEvent(this.app.workspace.on('active-leaf-change', check))
    this.registerInterval(window.setInterval(check, 5000))
    const { talk } = this.plugin
    this.registerEvent(talk.on('change', () => { if (this.room === 'claude') this.draw() }))
    this.registerEvent(talk.on('live', () => this.follow()))
    this.draw()
  }
  async onClose() { this.stop() }
  private stop() {
    this.reader?.close()
    this.reader = null
    this.sky = null
    this.hurry?.()
    cancelAnimationFrame(this.raf)
    window.clearInterval(this.tick)
    this.removeChild(this.md)
    this.run++
  }
  go(room: Room) { return this.leaf.setViewState({ type: VIEW_ROOM, state: { room }, active: true }) }

  private draw(keepPlace = false) {
    this.stop()
    this.md = this.addChild(new Component())
    this.day = iso()
    this.stale = false
    // Obsidian only renews the tab title by itself, not the one in the header below it.
    ;(this as { titleEl?: HTMLElement }).titleEl?.setText(this.getDisplayText())
    const el = this.contentEl
    const top = keepPlace ? el.scrollTop : 0
    el.empty()
    lamp(el, this.plugin)
    const nav = noSwipe(el.createDiv('brain-nav'))
    const tab = (icon: string, text: string, on: boolean, fn: (e: MouseEvent) => void) => {
      const b = nav.createEl('button', { cls: on ? 'on' : '' })
      setIcon(b.createSpan(), icon)
      b.createSpan({ text })
      b.onclick = fn
      if (on) window.setTimeout(() => { nav.scrollLeft = b.offsetLeft - (nav.clientWidth - b.offsetWidth) / 2 })
    }
    // Tapping a room again leads back to its first page.
    for (const r of MAIN) tab(ROOMS[r][1], ROOMS[r][0], r === this.room, () => { this.query = ''; this.exam = null; this.reading = null; this.tab = 'heute'; this.week = 0; void this.go(r) })
    const extra = !MAIN.includes(this.room)
    tab(extra ? ROOMS[this.room][1] : 'ellipsis', extra ? ROOMS[this.room][0] : 'Mehr', extra, (e) => {
      const m = new Menu()
      for (const [icon, text, fn] of this.plugin.more()) m.addItem((i) => i.setTitle(text).setIcon(icon).onClick(() => void fn()))
      m.showAtMouseEvent(e)
    })
    this.asked = this.practising = false
    el.removeClass('asked', 'reads', 'scened')
    el.toggleClass('home', this.room === 'zentrale')
    this.body = el.createDiv(`brain-body room-${this.room}`)
    const run = this.run
    const done = () => { if (run === this.run) el.scrollTop = this.room === 'claude' ? el.scrollHeight : top }
    void this[this.room](run).then(done).catch((e: unknown) => {
      console.error('Brain', e)
      if (run === this.run) this.body.createDiv({ cls: 'brain-empty', text: 'Hier ist etwas schiefgegangen. Schließ den Tab und öffne ihn neu.' })
    })
  }
  /** The painted room above a page. It scrolls away with it. */
  private scene(place: Place) {
    this.contentEl.addClass('scened')
    const s = drawScene(this.contentEl, this.plugin, place, true)
    s.view.addClass('top')
    this.sky = s.sky
    return s
  }
  private title(t: string, sub: string) {
    this.body.createEl('h1', { text: t })
    this.body.createDiv({ cls: 'brain-dim lead', text: sub })
  }
  private show(f: TFile, at?: number) { void this.plugin.openFile(f, at) }
  private card(parent: HTMLElement, name: string, sub: string, onOpen: () => void) {
    const c = parent.createDiv('brain-card')
    const h = c.createDiv('brain-row')
    h.createEl('h3', { text: name })
    h.createSpan({ cls: 'brain-dim', text: sub })
    h.createDiv('brain-grow')
    const b = h.createEl('button', { cls: 'brain-tool', attr: { 'aria-label': `${name} öffnen` } })
    setIcon(b, 'arrow-up-right')
    b.onclick = onOpen
    return c
  }
  private taskRow(parent: HTMLElement, t: Task) {
    const row = parent.createDiv('brain-task')
    const box = row.createEl('button', { cls: 'brain-box', attr: { 'aria-label': 'Erledigt' } })
    box.onclick = async () => {
      const { run } = this
      if (await finishTask(this.app, t)) { row.addClass('done'); box.disabled = true } else new Notice('Die Notiz hat sich geändert. Die Liste wird neu geladen.')
      window.setTimeout(() => { if (run === this.run) this.draw(true) }, 700)
    }
    const name = row.createEl('a', { text: t.text || 'Ohne Text' })
    name.onclick = () => this.openTask(t)
    if (t.due) row.createSpan({ cls: `when${daysUntil(t.due) < 0 ? ' late' : ''}`, text: relDays(daysUntil(t.due)) })
  }
  private openTask(t: Task) {
    // A step of a study plan opens what has to be learnt.
    const f = isPlanNote(t.file) && t.link ? this.app.metadataCache.getFirstLinkpathDest(t.link.path, t.file.path) : null
    if (f?.extension === INK_EXT) void this.plugin.openInk(f, t.link!.page)
    else if (f) this.show(f, f.extension === 'pdf' ? t.link!.page : undefined)
    else this.show(t.file, t.line)
  }

  // ---------- Zentrale ----------
  private slots() { return readPlan(this.plugin.settings.plan) }
  /** The same, but in the holidays there are no lessons. */
  private now() { return isFree(this.plugin.settings.routine, iso()) ? [] : this.slots() }
  /** Changes when a lesson begins or ends, or the part of the day. */
  private lesson() { const m = moment(this.now(), [], []); return m.say }
  private reset: (() => void) | null = null
  /** Waits, unless someone taps because it takes too long. */
  private wait(ms: number) {
    if (this.still) ms = Math.min(ms, 150)
    return new Promise<void>((done) => { const t = window.setTimeout(done, ms); this.hurry = () => { window.clearTimeout(t); done() } })
  }
  private still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  private called(f: TFile) { return f.extension === INK_EXT ? topicOf(f) || subjectOf(f) || 'Mitschrift' : f.basename }
  /** The order is made, the cup comes to the table, and in the cup is the note. `ready` is there already if someone chose a size. */
  private async serve(f: TFile, at?: number, ready?: HTMLElement) {
    const { run } = this, cafe = this.body.querySelector<HTMLElement>('.brain-cafe')
    if (this.hurry) return
    if (!cafe) return void this.show(f, at)
    ;(document.activeElement as HTMLElement | null)?.blur()
    let skip = false
    const pause = async (ms: number) => { if (!skip) await this.wait(ms); const gone = run !== this.run; this.hurry = gone ? null : () => { skip = true }; return gone }
    const faster = () => { skip = true; this.hurry?.() }
    this.contentEl.addEventListener('pointerdown', faster)
    try {
      let cup = ready ?? null
      if (!cup) {
        this.tell(`Einmal ${subjectOf(f) || this.called(f)}, kommt sofort.`)
        cafe.addClass('brews')
        if (await pause(700)) return
        cafe.removeClass('brews')
        cup = this.cups([{ f, at }])[0]
      }
      this.tell('Bitte sehr!', this.called(f))
      cafe.addClass('gives')
      cup.addClass('taken')
      if (await pause(900)) return
      // Into the cup.
      const c = cup.querySelector('.coffee')!.getBoundingClientRect(), h = this.contentEl.getBoundingClientRect(), dive = this.contentEl.createDiv('brain-air top').createDiv('dive')
      const x = c.left + c.width / 2 - h.left, y = c.top + c.height / 2 - h.top, far = Math.hypot(Math.max(x, h.width - x), Math.max(y, h.height - y)) / 50
      dive.setCssStyles({ left: `${x - 50}px`, top: `${y - 50}px` })
      dive.animate([{ transform: 'scale(.2)', opacity: 0.4 }, { opacity: 1, offset: 0.25 }, { transform: `scale(${far * 1.06})`, opacity: 1 }], { duration: this.still || skip ? 1 : 430, easing: 'cubic-bezier(.6,0,.75,.4)', fill: 'forwards' })
      if (await pause(430)) return
      this.show(f, at)
      // Out of sight everything is put away, ready for the next order.
      window.setTimeout(() => { dive.parentElement?.remove(); if (run === this.run) this.reset?.() }, 600)
    } finally {
      this.contentEl.removeEventListener('pointerdown', faster)
      this.hurry = null
    }
  }
  /** What the card says instead of the question. */
  private tell(say: string, more = '') {
    // The table keeps its height, or everything on it would jump.
    const counter = this.body.querySelector<HTMLElement>('.brain-counter')
    if (!this.asked && counter) counter.style.minHeight = `${counter.offsetHeight}px`
    this.asked = true
    this.contentEl.addClass('asked')
    this.body.querySelector('.brain-hero h1')?.setText(say)
    this.body.querySelector('.brain-hero > .brain-dim')?.setText(more)
    this.body.querySelector('.brain-answer')?.replaceChildren()
  }
  /** Cups on the table. The more pages, the bigger the cup. */
  private cups(list: { f: TFile; at?: number; text?: string; note?: string }[]) {
    const host = this.body.querySelector<HTMLElement>('.brain-order')!, pages = (f: TFile) => this.plugin.pdf.pages(f)
    host.empty()
    return [...list].sort((a, b) => pages(a.f) - pages(b.f)).map(({ f, at, text, note }, i) => {
      const b = tint(this.app, host.createEl('button', { cls: 'brain-found' }), subjectOf(f))
      b.style.setProperty('--i', String(i))
      drawCup(b, list.length === 1 ? 1 : i)
      if (list.length > 1) b.createSpan({ cls: 'size', text: ['S', 'M', 'L', 'XL'][i] })
      b.createEl('b', { text: this.called(f) })
      b.createDiv({ cls: 'brain-dim', text: [f.extension === INK_EXT ? niceDay(dayOf(f)) : f.extension === 'pdf' ? 'PDF' : 'Notiz', at && `Seite ${at}`].filter(Boolean).join(' · ') })
      if (text) b.createDiv({ cls: 'brain-dim snip', text })
      if (note) b.createSpan({ cls: 'fresh', text: note })
      b.onclick = () => { if (!this.hurry) { host.findAll('.brain-found').forEach((x) => x.toggleClass('left', x !== b)); void this.serve(f, at, b) } }
      return b
    })
  }

  private async zentrale(run: number) {
    const { app, plugin } = this
    this.moment = this.lesson()
    const all = subjects(app), plan = this.slots()
    await plugin.pdf.ready()
    if (run !== this.run) return
    await plugin.keepPlans()
    await planWeek(plugin, mondayOf(new Date()))
    const tasks = await openTasks(app)
    if (run !== this.run) return
    const now = moment(this.now(), all, tasks), b = this.body

    if (!all.length) {
      const s = b.createDiv('brain-start')
      s.createSpan({ text: 'Leg dir zuerst für jedes Fach einen Ordner an. Dann bekommt jedes seine eigene Farbe.' })
      s.createEl('button', { cls: 'brain-btn main', text: 'Fächer anlegen' }).onclick = () => plugin.setup()
    }

    // You sit at the table. Cups are served on it, and the menu lies in front of you.
    const { seat } = plugin.settings, room = drawScene(b, plugin, seat)
    this.sky = room.sky
    const cafe = b.createDiv('brain-cafe'), knobs = cafe.createDiv('brain-knobs')
    const knob = (icon: string, name: string, fn: (e: MouseEvent) => void) => { const k = knobs.createEl('button', { attr: { 'aria-label': name } }); setIcon(k, icon); k.onclick = fn }
    const changed = () => { void plugin.saveSettings(); window.dispatchEvent(new Event('brain-room')) }
    knob('armchair', 'Platz wechseln', () => { const all = Object.keys(SEATS) as Seat[]; plugin.settings.seat = all[(all.indexOf(seat) + 1) % all.length]; changed(); new Notice(SEATS[plugin.settings.seat], 1500) })
    knob('cloud-sun', 'Wetter', (e) => {
      const m = new Menu()
      for (const w of Object.keys(WEATHERS) as Weather[]) m.addItem((i) => i.setTitle(WEATHERS[w][0]).setIcon(WEATHERS[w][1]).setChecked(plugin.settings.weather === w).onClick(() => { plugin.settings.weather = w; changed() }))
      m.showAtMouseEvent(e)
    })
    knob('volume-2', 'Klang', () => new KlangModal(plugin).open())
    const hero = cafe.createDiv('brain-hero')
    hero.createEl('h1', { text: now.say })
    hero.createDiv({ cls: 'brain-dim', text: now.ask })
    const line = lineInput(hero, 'Zum Beispiel: Physik von gestern', 'arrow-up', (v) => void this.answer(v, box))
    const chips = hero.createDiv('brain-chips')
    const chip = (icon: string, text: string, fn: () => unknown, cls = '') => { const c = chips.createEl('button', { cls }); setIcon(c.createSpan(), icon); c.createSpan({ text }); c.onclick = () => void fn() }
    const learn = now.exam && !now.now && daysUntil(now.exam.due!) <= 7
    chip('pencil', now.now && now.subject ? `${now.subject} mitschreiben` : 'Mitschreiben', () => plugin.ink(), learn && !now.subject ? '' : 'main')
    const last = now.subject && lastTime(app, now.subject)
    if (last) chip('history', `Letztes Mal in ${now.subject}`, () => this.serve(last))
    if (learn) chip('graduation-cap', 'Für den Test lernen', () => this.learn(now.exam!), now.subject ? '' : 'main')
    chip('circle-check-big', `Mein Tag: ${tally(plugin.settings.routine).p} %`, () => this.go('tag'))
    const box = hero.createDiv('brain-answer')
    const counter = b.createDiv('brain-counter'), order = counter.createDiv('brain-order')
    this.reset = () => {
      box.empty()
      order.empty()
      line.value = ''
      cafe.removeClass('brews', 'gives')
      hero.find('h1').setText(now.say)
      hero.find('.brain-dim').setText(now.ask)
      counter.style.minHeight = ''
      this.asked = false
      this.contentEl.removeClass('asked')
    }

    const deck = counter.createDiv('brain-deck')
    const add = this.card(deck, 'Hinzufügen', '', () => plugin.add())
    const act = (icon: string, text: string, fn: () => unknown) => {
      const r = add.createDiv('brain-act')
      setIcon(r.createSpan(), icon)
      r.createSpan({ text })
      r.onclick = () => void fn()
    }
    act('file-plus', 'Datei, PDF oder Foto', () => plugin.add())
    act('graduation-cap', 'Test', () => plugin.exam())
    act('list-plus', 'Hausübung', () => new TaskModal(app, plugin, now.now ? now.subject ?? '' : '').open())
    this.lessons(deck, plan, all)
    const due = tasks.filter((t) => t.due && !isExam(t) && daysUntil(t.due) <= 7)
    const d = this.card(deck, 'Zu tun', due.length ? String(due.length) : '', () => void this.go('aufgaben'))
    if (!due.length) d.createDiv({ cls: 'brain-dim', text: 'Nichts fällig.' })
    due.slice(0, 3).forEach((t) => this.taskRow(d, t))
    const exams = tasks.filter((t) => isExam(t) && t.due && daysUntil(t.due) >= 0)
    const x = this.card(deck, exams.length > 1 ? 'Nächste Tests' : 'Nächster Test', '', () => void this.go('lernen'))
    if (!exams.length) x.createDiv({ cls: 'brain-dim', text: 'Keiner eingetragen.' })
    for (const t of exams.slice(0, 3)) {
      const r = x.createDiv('brain-slot')
      r.createEl('b', { text: t.text })
      r.createSpan({ cls: 'brain-dim', text: relDays(daysUntil(t.due!)) })
      r.onclick = () => this.learn(t)
    }
  }
  /** The lessons that are still to come today, otherwise those of the next school day. */
  private lessons(deck: HTMLElement, plan: ReturnType<typeof readPlan>, all: string[]) {
    const d = new Date(), min = d.getHours() * 60 + d.getMinutes()
    let list = slotsOn(this.plugin, d).filter((s) => s.to > min), name = 'Heute'
    for (let i = 1; !list.length && i < 22; i++) {
      const day = addDays(d, i)
      list = slotsOn(this.plugin, day)
      name = i === 1 ? 'Morgen' : day.toLocaleDateString('de-AT', i < 7 ? { weekday: 'long' } : { weekday: 'short', day: 'numeric', month: 'numeric' })
    }
    const c = this.card(deck, list.length ? name : 'Stundenplan', list.length ? `bis ${clock(Math.max(...list.map((s) => s.to)))}` : '', () => void this.go('mitschriften'))
    if (!list.length) return void c.createDiv({ cls: 'brain-dim', text: 'Trag deinen Stundenplan ein: Zahnrad → Brain → Stundenplan.' })
    for (const s of list.slice(0, 3)) {
      const on = name === 'Heute' && s.from <= min, r = c.createDiv(`brain-slot${on ? ' on' : ''}`)
      r.createEl('b', { text: s.subject })
      r.createSpan({ cls: 'brain-dim', text: on ? `bis ${clock(s.to)}` : clock(s.from) })
      const known = all.find((x) => x.toLowerCase() === s.subject.toLowerCase())
      if (known) r.onclick = () => this.offer(known, this.body.querySelector<HTMLElement>('.brain-answer')!)
    }
  }
  private learn(t: Task) { this.exam = examKey(t); return this.go('lernen') }
  private visit(to: Goal) {
    const p = this.plugin
    const own: Partial<Record<Goal, () => unknown>> = { universum: () => p.universe(), tagebuch: () => p.diary(), faecher: () => p.setup(), sortieren: () => p.sort(), sichern: () => p.backup(), hinzufuegen: () => p.add(), test: () => p.exam() }
    if (own[to]) return void own[to]!()
    void this.go(to as Room)
  }

  /** Someone ordered. One clear answer is made at once, otherwise the question is which size. */
  private async answer(v: string, box: HTMLElement) {
    const { app, plugin, run } = this, w = wish(v, subjects(app), this.slots())
    const tasks = w.kind === 'learn' ? await openTasks(app) : []
    if (run !== this.run) return
    if (w.kind === 'go') return this.visit(w.to)
    if (w.kind === 'write') return void plugin.ink(w.subject)
    if (w.kind === 'task') return new TaskModal(app, plugin, '', v).open()
    if (w.kind === 'learn') {
      const t = tasks.find((x) => isExam(x) && x.due && daysUntil(x.due) >= 0 && (!w.subject || examSubject(app, x) === w.subject))
      return void (t ? this.learn(t) : this.offer(w.subject, box, `Kein ${w.subject ? `${w.subject}-` : ''}Test eingetragen. Das hast du dazu:`))
    }
    if (!w.words) {
      const list = notesFor(app, w.subject, w.day)
      const one = w.latest ? lastTime(app, w.subject) : w.day && list.length === 1 ? list[0] : null
      if (one) return void this.serve(one)
      if (w.subject && !w.day) return this.offer(w.subject, box)
      return this.found(box, list.map((f) => ({ f })), w.subject, list.length ? `${w.day ? niceDay(w.day) : 'Zuletzt'}, gern. ${SIZE}` : `Von diesem Tag ist ${w.subject ? `in ${w.subject} ` : ''}nichts da.`, v)
    }
    this.tell('Einen Moment, ich sehe nach.')
    const info = box.createDiv({ cls: 'brain-dim', text: 'Ich suche …' })
    const hits = (await search(app, `${w.subject ?? ''} ${w.words}`, plugin.pdf, (nr, of) => run === this.run && info.setText(`Ich lese deine PDFs zum ersten Mal (${nr} von ${of}) …`)))
      .filter((h) => !w.day || when(h.file) === w.day)
    if (run !== this.run || !box.contains(info)) return
    if (hits[0] && (w.latest || hits.length === 1 || hits[0].score >= hits[1].score * 1.6)) return void this.serve(hits[0].file, hits[0].page)
    this.found(box, hits.map((h, i) => ({ f: h.file, at: h.page, text: h.snippet, note: i ? '' : 'passt am besten' })), w.subject, hits.length ? `Davon haben wir mehrere. ${SIZE}` : `„${w.words}" haben wir leider nicht.`, v)
  }
  private offer(subject: string | null, box: HTMLElement, say = '') {
    // Own lessons first, then the rest.
    const all = notesFor(this.app, subject), ink = (f: TFile) => f.extension === INK_EXT
    const list = [...all.filter(ink), ...all.filter((f) => !ink(f))]
    this.found(box, list.map((f) => ({ f })), subject, say || (list.length > 1 ? `${subject}, gern. ${SIZE}` : list.length ? `Das hast du in ${subject}:` : `In ${subject} ist noch nichts.`), '')
  }
  private found(box: HTMLElement, list: { f: TFile; at?: number; text?: string; note?: string }[], subject: string | null, say: string, asked: string) {
    const { plugin } = this, top = list.slice(0, 4)
    ;(document.activeElement as HTMLElement | null)?.blur()
    this.tell(say, top.length > 1 ? 'Je größer die Tasse, desto mehr Seiten.' : '')
    // Without a search the newest comes first.
    if (top.length > 1 && !top.some((t) => t.note)) top[0] = { ...top[0], note: 'frisch' }
    this.cups(top)
    const row = box.createDiv('brain-chips left')
    row.createEl('button', { text: 'Etwas anderes', cls: 'back' }).onclick = () => this.reset?.()
    if (list.length > top.length || (asked && !list.length)) row.createEl('button', { text: list.length ? `Alle ${list.length} zeigen` : 'In allen Mitschriften suchen' }).onclick = () => { this.query = asked; this.subject = asked ? null : subject; void this.go('mitschriften') }
    if (subject) row.createEl('button', { text: `${subject} mitschreiben` }).onclick = () => void plugin.ink(subject)
    if (asked && getKey(this.app)) row.createEl('button', { text: 'Claude fragen' }).onclick = () => { void this.go('claude'); void plugin.talk.send(asked) }
  }

  // ---------- Mein Tag and Lesen ----------
  private tag(run: number) {
    return drawDay({
      scene: this.tab === 'heute' ? this.scene('tisch') : null, read: () => void this.go('lesen'),
      body: this.body, plugin: this.plugin, tab: this.tab, week: this.week, current: () => run === this.run,
      redraw: () => { if (run === this.run) this.draw(true) },
      go: (tab, week = 0) => { this.tab = tab; this.week = week; this.draw() },
      openTask: (t) => this.openTask(t),
    })
  }
  private async lesen(run: number) {
    const { plugin, reading } = this
    if (reading && this.app.vault.getAbstractFileByPath(reading.path) === reading) {
      this.contentEl.addClass('reads')
      this.reader = new Reader(this.body, plugin, reading, () => { this.reading = null; this.draw() })
      return this.reader.open()
    }
    this.scene('kamin')
    const min = Math.round((plugin.settings.reading.log[iso()] ?? 0) / 60)
    this.title('Lesen', booksOf(plugin).length ? `Heute ${plural(min, 'Minute', 'Minuten')} gelesen. Tipp ein Buch an, du machst dort weiter, wo du warst.` : 'Leg Bücher als PDF ins Regal. Freie Klassiker auf Deutsch gibt es zum Beispiel bei Project Gutenberg.')
    drawShelf(this.body, plugin, () => run === this.run, (f) => { this.reading = f; this.draw() }, () => { if (run === this.run) this.draw() })
  }

  // ---------- Mitschriften ----------
  private async mitschriften(run: number) {
    const { app, plugin } = this
    this.title('Mitschriften', 'Das Neueste zuerst. Die Suche findet Fach, Thema und Datum, zum Beispiel „Physik 23.12.", und in Notizen, PDFs und Goodnotes-Heften jedes Wort.')
    lineInput(this.body, 'Suchen: Fach, Thema, Datum oder Wort', 'search', (v) => {
      const s = plugin.settings
      this.query = v
      s.recent = [v, ...s.recent.filter((x) => x !== v)].slice(0, 6)
      void plugin.saveSettings()
      this.draw()
    }, this.query)
    if (this.query) return this.results(run)
    const all = inkFiles(app)
    const pdfs = filesOf(app).filter((f) => f.extension === 'pdf')
    const names = [...new Set([...subjects(app), ...all.map(subjectOf)])].filter((s) => s && (all.some((f) => subjectOf(f) === s) || pdfs.some((f) => subjectOf(f) === s)))
    if (this.subject && !names.includes(this.subject)) this.subject = null
    const chips = this.body.createDiv('brain-chips left')
    const plus = chips.createEl('button', { cls: 'main', text: 'Mitschreiben' })
    plus.onclick = () => void plugin.ink(this.subject)
    for (const s of [null, ...names]) {
      const b = chips.createEl('button', { text: s ?? 'Alle', cls: s === this.subject ? 'on' : '' })
      b.onclick = () => { this.subject = s; this.draw() }
    }
    const list = all.filter((f) => !this.subject || subjectOf(f) === this.subject)
    const old = this.subject ? pdfs.filter((f) => subjectOf(f) === this.subject).sort((a, b) => a.basename.localeCompare(b.basename)) : []
    if (!list.length && !old.length) this.body.createDiv({ cls: 'brain-empty', text: 'Hier gibt es noch keine Mitschrift.' })
    // Previews are drawn when they come into view: a year of lessons is a lot of paper.
    const io = new IntersectionObserver((es) => {
      for (const e of es) if (e.isIntersecting) {
        io.unobserve(e.target)
        const f = app.vault.getAbstractFileByPath((e.target as HTMLElement).dataset.path!)
        if (f instanceof TFile && run === this.run) void preview(app, f, e.target as HTMLCanvasElement)
      }
    }, { root: this.contentEl, rootMargin: '200px 0px' })
    this.md.register(() => io.disconnect())
    let month = ''
    for (const f of list) {
      const day = dayOf(f)
      if (day.slice(0, 7) !== month) {
        month = day.slice(0, 7)
        this.body.createDiv({ cls: 'brain-label', text: parseIso(day).toLocaleDateString('de-AT', { month: 'long', year: 'numeric' }) })
      }
      const r = this.body.createDiv('brain-lesson')
      const c = r.createEl('canvas')
      c.dataset.path = f.path
      io.observe(c)
      const t = r.createDiv('brain-grow')
      t.createEl('b', { text: topicOf(f) || subjectOf(f) || 'Ohne Fach' })
      t.createDiv({ cls: 'brain-dim', text: [niceDay(day), topicOf(f) && subjectOf(f)].filter(Boolean).join(' · ') })
      const move = r.createEl('button', { cls: 'brain-tool', attr: { 'aria-label': 'In ein anderes Fach' } })
      setIcon(move, 'folder-input')
      move.onclick = (e) => {
        e.stopPropagation()
        new SubjectModal(plugin, 'In welches Fach?', (s) => void file(app, f, s, topicOf(f)).then(() => this.draw(true))).open()
      }
      const bin = r.createEl('button', { cls: 'brain-tool', attr: { 'aria-label': 'Löschen' } })
      setIcon(bin, 'trash-2')
      bin.onclick = (e) => { e.stopPropagation(); void app.fileManager.promptForDeletion(f) }
      r.onclick = () => this.show(f)
    }
    if (old.length) this.body.createDiv({ cls: 'brain-label', text: 'Hefte und PDFs' })
    for (const f of old) {
      const r = this.body.createDiv('brain-lesson')
      setIcon(r.createSpan('pdf'), 'file-text')
      r.createEl('b', { text: f.basename, cls: 'brain-grow' })
      const pen = r.createEl('button', { cls: 'brain-btn', text: 'Darauf schreiben' })
      pen.onclick = (e) => { e.stopPropagation(); void writeOn(plugin, f) }
      r.onclick = () => this.show(f)
    }
  }

  // ---------- Projekte ----------
  private async projekte(run: number) {
    const tasks = await openTasks(this.app)
    const list = await projects(this.app, tasks)
    if (run !== this.run) return
    this.title('Projekt-Labor', 'Alles aus dem Ordner „Projekte" und mit #projekt. Der nächste Schritt ist die erste offene Aufgabe in der Notiz.')
    lineInput(this.body, 'Neues Projekt', 'plus', async (v) => {
      const path = `Projekte/${v.replace(/[\\/:*?"<>|#^[\]]/g, '-').replace(/^\.+/, '')}.md`
      if (this.app.vault.getAbstractFileByPath(path)) return void new Notice('Dieses Projekt gibt es schon.')
      await ensureFolder(this.app, 'Projekte')
      this.show(await this.app.vault.create(path, `---\nstatus: läuft\n---\n\n## Ziel\n\n\n## Nächste Schritte\n\n- [ ] \n\n## Stand\n\n`))
    })
    const grid = this.body.createDiv('brain-grid')
    if (!list.length) this.body.createDiv({ cls: 'brain-empty', text: 'Noch kein Projekt. Schreib oben einen Namen hinein.' })
    for (const p of list) {
      const c = this.card(grid, p.file.basename, relDays(-p.idle), () => this.show(p.file))
      const own = tasks.filter((t) => t.file.path === p.file.path)
      if (!own.length) c.createDiv({ cls: 'brain-dim', text: 'Kein nächster Schritt eingetragen' })
      own.slice(0, 4).forEach((t) => this.taskRow(c, t))
    }
  }

  // ---------- search results ----------
  private async results(run: number) {
    const chips = this.body.createDiv('brain-chips left')
    chips.createEl('button', { cls: 'main', text: 'Suche beenden' }).onclick = () => { this.query = ''; this.draw() }
    for (const r of this.plugin.settings.recent) if (r !== this.query) chips.createEl('button', { text: r }).onclick = () => { this.query = r; this.draw() }
    const info = this.body.createDiv({ cls: 'brain-dim lead', text: 'Suche …' })
    const hits = await search(this.app, this.query, this.plugin.pdf, (nr, of) => run === this.run && info.setText(`Lese PDFs zum ersten Mal (${nr} von ${of}) …`))
    if (run !== this.run) return
    const shown = hits.slice(0, 24)
    const own = new Set(shown.map((h) => h.file.path))
    const pairs = links(this.app).filter(([a, b]) => own.has(a) && own.has(b))
    const scans = this.plugin.pdf.scans().length
    info.setText((hits.length ? `${plural(hits.length, 'Fundstelle', 'Fundstellen')}, ${plural(pairs.length, 'Verbindung', 'Verbindungen')} untereinander.` : `Nichts gefunden zu „${this.query}".`)
      + (scans ? ` Bei ${plural(scans, 'PDF', 'PDFs')} ohne lesbaren Text zählt nur der Name.` : ''))
    if (!hits.length) return
    const split = this.body.createDiv('brain-split')
    this.web(split.createDiv('brain-web').createEl('canvas'), shown, pairs)
    const list = split.createDiv('brain-hits')
    for (const h of hits.slice(0, 60)) {
      const r = list.createDiv('brain-hit')
      const t = r.createDiv('brain-row')
      t.createEl('b', { text: h.file.basename })
      if (h.file.extension !== 'md') t.createSpan({ cls: 'tag', text: h.file.extension.toUpperCase() })
      t.createDiv('brain-grow')
      t.createDiv('meter').createDiv().style.width = `${Math.round((h.score / hits[0].score) * 100)}%`
      r.createDiv({ cls: 'brain-dim', text: h.file.parent?.path === '/' ? 'Vault' : h.file.parent?.path ?? '' })
      if (h.snippet) r.createDiv({ cls: 'snip', text: h.snippet })
      if (h.pages.length) {
        const p = r.createDiv('pages')
        p.createSpan({ cls: 'brain-dim', text: 'Seite' })
        for (const n of h.pages.slice(0, 15)) p.createEl('button', { text: String(n), attr: { 'aria-label': `Seite ${n} öffnen` } }).onclick = (e) => { e.stopPropagation(); this.show(h.file, n) }
        if (h.pages.length > 15) p.createSpan({ cls: 'brain-dim', text: `und ${h.pages.length - 15} weitere` })
      }
      r.onclick = () => this.show(h.file, h.page)
    }
  }
  private web(c: HTMLCanvasElement, hits: Hit[], pairs: [string, string][]) {
    const spots: { x: number; y: number; h: Hit }[] = []
    const draw = () => {
      const { g, w, h } = fitCanvas(c)
      if (!w) return
      g.clearRect(0, 0, w, h)
      spots.length = 0
      hits.forEach((hit, i) => {
        const ring = i < 7 ? 0 : 1
        const n = ring ? hits.length - 7 : Math.min(7, hits.length)
        const a = ((ring ? i - 7 : i) / n) * Math.PI * 2 - Math.PI / 2 + ring * 0.3
        spots.push({ x: w / 2 + Math.cos(a) * w * (ring ? 0.41 : 0.24), y: h / 2 + Math.sin(a) * h * (ring ? 0.43 : 0.25), h: hit })
      })
      const by = new Map(spots.map((s) => [s.h.file.path, s]))
      const ink = getComputedStyle(c), col = (n: string) => ink.getPropertyValue(`--b-${n}`).trim()
      g.strokeStyle = col('line')
      g.setLineDash([3, 4])
      for (const s of spots) { g.beginPath(); g.moveTo(w / 2, h / 2); g.lineTo(s.x, s.y); g.stroke() }
      g.setLineDash([])
      g.strokeStyle = col('lamp')
      for (const [a, b] of pairs) { const p = by.get(a)!, q = by.get(b)!; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(q.x, q.y); g.stroke() }
      g.textAlign = 'center'
      for (const s of spots) {
        g.beginPath()
        g.arc(s.x, s.y, 5 + (6 * s.h.score) / hits[0].score, 0, 7)
        g.fillStyle = col('sheet')
        g.fill()
        g.lineWidth = 2
        g.strokeStyle = s.h.file.extension === 'md' ? col('lamp') : col('dim')
        g.stroke()
        g.fillStyle = col('soft')
        g.font = '13px "Brain Sans", "Avenir Next", sans-serif'
        const n = s.h.file.basename
        g.fillText(n.length > 18 ? `${n.slice(0, 17)}…` : n, Math.max(50, Math.min(w - 50, s.x)), s.y - 15)
      }
      // The topic sits in the middle, in a circle that gets wider for long words.
      g.font = '700 14px "Brain Serif", Georgia, serif'
      let topic = this.query
      while (topic.length > 2 && g.measureText(topic).width > Math.min(150, w * 0.32)) topic = `${topic.slice(0, -2)}…`
      const half = Math.max(34, g.measureText(topic).width / 2 + 14)
      g.beginPath()
      g.roundRect(w / 2 - half, h / 2 - 34, half * 2, 68, 34)
      g.fillStyle = col('raise')
      g.fill()
      g.strokeStyle = col('lamp')
      g.stroke()
      g.fillStyle = col('ink')
      g.fillText(topic, w / 2, h / 2 + 4)
    }
    draw()
    const ro = new ResizeObserver(() => (c.isConnected ? draw() : ro.disconnect()))
    ro.observe(c)
    c.onclick = (e) => {
      const r = c.getBoundingClientRect()
      const s = spots.find((p) => Math.hypot(p.x - e.clientX + r.left, p.y - e.clientY + r.top) < 24)
      if (s) this.show(s.h.file, s.h.page)
    }
  }

  // ---------- Aufgaben ----------
  /** The board: the most urgent tasks as notes on cork. A finished one is crumpled up and lands in the basket. */
  private board(tasks: Task[]) {
    const { paint } = this.scene('pinn'), [[x0, y1], [x1, y0]] = SPOTS.pinn.board, box = paint.createDiv('brain-board')
    box.setCssStyles({ left: `${x0}%`, top: `${y0}%`, width: `${x1 - x0}%`, height: `${y1 - y0}%` })
    const names = subjects(this.app), day = (t: Task) => (t.due ? daysUntil(t.due) : 999)
    for (const t of [...tasks].sort((a, b) => day(a) - day(b)).slice(0, 14)) {
      const n = box.createDiv('note'), h = parseInt(hash(t.text), 36), s = subjectIn(t.text, names), d = day(t)
      n.style.setProperty('--turn', `${(h % 50) / 10 - 2.5}deg`)
      tint(this.app, n, s)
      if (!s) n.addClass('plain')
      n.createEl('a', { text: t.text || 'Ohne Text' }).onclick = () => this.openTask(t)
      n.createDiv({ cls: d < 1 ? 'late' : '', text: t.due ? relDays(d) : '' })
      const b = n.createEl('button', { attr: { 'aria-label': 'Erledigt' } })
      setIcon(b, 'check')
      b.onclick = async () => {
        const { run } = this
        b.disabled = true
        if (await finishTask(this.app, t)) {
          const p = paint.getBoundingClientRect(), r = n.getBoundingClientRect(), [bx, by] = SPOTS.pinn.basket, ball = paint.createEl('img', { cls: 'ball', attr: { src: BALL, alt: '' } })
          const x = r.left - p.left + r.width / 2, y = r.top - p.top + r.height / 2, dx = (bx / 100) * p.width - x, dy = (by / 100) * p.height - y
          ball.setCssStyles({ left: `${x}px`, top: `${y}px` })
          n.addClass('gone')
          ball.animate([{ transform: 'translate(-50%, -50%) scale(1.5)', opacity: 0 }, { transform: 'translate(-50%, -50%) scale(1)', opacity: 1, offset: 0.28 }, { transform: `translate(calc(-50% + ${dx * 0.55}px), calc(-50% + ${Math.min(0, dy) * 0.4 - 46}px)) scale(0.85) rotate(200deg)`, offset: 0.62 }, { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(0.7) rotate(420deg)`, opacity: 1 }], { duration: 850, easing: 'ease-in', fill: 'forwards' })
        } else new Notice('Die Notiz hat sich geändert. Die Liste wird neu geladen.')
        window.setTimeout(() => { if (run === this.run) this.draw(true) }, 1000)
      }
    }
    // Two rows fit. How many notes that is depends on how the iPad is held.
    const fit = () => { const cols = getComputedStyle(box).gridTemplateColumns.split(' ').length; box.findAll('.note').forEach((n, i) => n.toggle(i < cols * 2)) }
    const watch = new ResizeObserver(fit)
    watch.observe(box)
    this.md.register(() => watch.disconnect())
    if (!tasks.length) box.createDiv({ cls: 'note plain free', text: 'Alles erledigt!' })
  }
  private async aufgaben(run: number) {
    const tasks = await openTasks(this.app)
    if (run !== this.run) return
    this.board(tasks)
    this.title('Aufgaben', 'Alle offenen Kästchen aus deinen Notizen.')
    taskForm(this.body, this.plugin, () => this.draw())
    const group = (name: string, list: Task[]) => {
      if (!list.length) return
      const c = this.body.createDiv('brain-card')
      const h = c.createDiv('brain-row')
      h.createEl('h3', { text: name })
      h.createSpan({ cls: 'brain-dim', text: String(list.length) })
      list.forEach((t) => this.taskRow(c, t))
    }
    const d = (t: Task) => (t.due ? daysUntil(t.due) : Infinity)
    group('Tests', tasks.filter((t) => isExam(t) && d(t) >= 0))
    const rest = tasks.filter((t) => !(isExam(t) && d(t) >= 0))
    group('Überfällig', rest.filter((t) => d(t) < 0))
    group('Heute', rest.filter((t) => d(t) === 0))
    group('Nächste 7 Tage', rest.filter((t) => d(t) > 0 && d(t) <= 7))
    group('Später', rest.filter((t) => d(t) > 7 && d(t) < Infinity))
    group('Ohne Datum', rest.filter((t) => !t.due))
    if (!tasks.length) this.body.createDiv({ cls: 'brain-empty', text: 'Nichts offen.' })
  }

  // ---------- Claude ----------
  private async claude() {
    const { talk, settings: s } = this.plugin
    const log = this.body.createDiv('brain-chat')
    const foot = this.body.createDiv('brain-foot')
    if (!s.chat.length) log.createDiv({ cls: 'brain-empty', text: 'Frag Claude etwas zu deinen Notizen, lass dir Lernkarten machen oder Aufgaben eintragen.' })
    const rendered = s.chat.slice(-60).map(async (m) => {
      const r = log.createDiv(`msg ${m.role}`)
      const text = r.createDiv('text')
      for (const d of m.done ?? []) r.createDiv({ cls: 'did', text: d })
      if (m.role === 'assistant') await MarkdownRenderer.render(this.app, m.text, text, '', this.md)
      else text.setText(m.text)
    })
    // Links in rendered text only work inside Markdown views by themselves.
    log.onclick = (e) => {
      const a = (e.target as HTMLElement).closest('a.internal-link')
      if (!a) return
      e.preventDefault()
      const f = this.app.metadataCache.getFirstLinkpathDest((a.getAttribute('data-href') ?? '').split('#')[0], '')
      if (f) this.show(f)
      else new Notice('Diese Notiz gibt es nicht.')
    }
    const chips = foot.createDiv('brain-chips')
    const chip = (text: string, fn: () => void) => { chips.createEl('button', { text }).onclick = fn }
    if (talk.busy) {
      const w = log.createDiv('msg assistant wait')
      w.createDiv('text')
      w.createDiv('did')
      this.follow()
      chip('Stopp', () => talk.stop())
    } else {
      chip('Tagesbriefing', () => void talk.send('Gib mir ein kurzes Briefing: Was steht heute und in den nächsten Tagen an, und womit fange ich am besten an?'))
      chip('Lernplan für den nächsten Test', () => void talk.send('Schau, welcher Test als Nächstes kommt, such meine Notizen dazu und mach mir einen kurzen Lernplan.'))
      if (s.chat.length) chip('Neues Gespräch', async () => { s.chat = []; await this.plugin.saveSettings(); this.draw() })
      lineInput(foot, 'Frag Claude', 'arrow-up', (v) => void talk.send(v), talk.draft)
    }
    await Promise.all(rendered)
  }
  /** Shows the reply while it is being written, a few times per second. */
  private follow() {
    if (this.painting || this.room !== 'claude') return
    this.painting = true
    window.setTimeout(async () => {
      this.painting = false
      const { talk } = this.plugin
      const w = this.contentEl.querySelector('.msg.wait')
      if (!w || !talk.busy) return
      const el = this.contentEl
      const atEnd = el.scrollHeight - el.scrollTop - el.clientHeight < 120
      const fresh = createDiv()
      if (talk.text) await MarkdownRenderer.render(this.app, talk.text, fresh, '', this.md)
      w.querySelector('.text')!.replaceChildren(...Array.from(fresh.childNodes))
      w.querySelector('.did')!.setText(talk.step ? `Claude ${talk.step} …` : talk.text ? '' : 'Claude denkt nach …')
      if (atEnd) el.scrollTop = el.scrollHeight
    }, 150)
  }

  // ---------- Lernen ----------
  private async lernen(run: number) {
    await this.plugin.keepPlans()
    const tasks = await openTasks(this.app), exams = tasks.filter((t) => isExam(t) && t.due && daysUntil(t.due) >= 0)
    const all = await cards(this.app)
    if (run !== this.run) return
    const exam = exams.find((t) => examKey(t) === this.exam)
    if (exam) return this.test(exam, tasks, all)
    this.exam = null
    this.stacks(exams, tasks)
    this.title('Lernen', 'Trag einen Test ein und sag, was drankommt. Brain teilt das Lernen auf die Tage bis dahin auf.')
    this.body.createDiv('brain-chips left').createEl('button', { cls: 'main', text: 'Test eintragen' }).onclick = () => this.plugin.exam()
    if (!exams.length) this.body.createDiv('brain-card').createDiv({ cls: 'brain-dim', text: 'Kein Test eingetragen.' })
    for (const t of exams) {
      const r = this.body.createDiv('brain-lesson')
      const n = r.createDiv('brain-grow')
      n.createEl('b', { text: t.text })
      n.createDiv({ cls: 'brain-dim', text: `${niceDay(t.due!)} · ${relDays(daysUntil(t.due!))}` })
      r.createEl('button', { cls: 'brain-btn', text: 'Lernen' })
      r.onclick = () => { this.exam = examKey(t); this.draw() }
    }
    this.body.createEl('h3', { cls: 'brain-head', text: 'Lernkarten' })
    const near = new Map<string, string>()
    for (const t of exams) { const s = examSubject(this.app, t); if (s && !(near.get(s)! <= t.due!)) near.set(s, t.due!) }
    this.practise(all, false, near)
  }
  /** The library: a pile of books for each of the next tests. It gets lower with every step of the plan that is done. */
  private stacks(exams: Task[], tasks: Task[]) {
    const row = this.scene('bib').view.createDiv('brain-stacks'), k = 0.36
    for (const t of exams.slice(0, 4)) {
      const plan = planPath(this.app, t), left = tasks.filter((x) => x.file.path === plan).length, known = !!this.plugin.settings.content[examKey(t)]
      const n = known ? Math.max(1, Math.min(8, left)) : 8, s = SPOTS.stacks[n - 1], b = row.createEl('button', { attr: { 'data-books': String(n) } })
      tint(this.app, b, examSubject(this.app, t))
      b.createDiv('pile').createEl('img', { attr: { src: STACKS[n - 1], alt: '', draggable: 'false' } }).setCssStyles({ width: `${s.w * k}px`, height: `${s.h * k}px`, marginLeft: `${-s.x * k}px` })
      const tag = b.createDiv('label')
      tag.createEl('b', { text: t.text })
      tag.createDiv({ cls: 'brain-dim', text: `${relDays(daysUntil(t.due!))}${known ? ` · ${left ? `noch ${left}` : 'fertig'}` : ''}` })
      b.onclick = () => { this.exam = examKey(t); this.draw() }
    }
  }
  private test(t: Task, tasks: Task[], all: Card[]) {
    const { app, plugin } = this, subject = examSubject(app, t), content = plugin.settings.content[examKey(t)], pick = () => new ContentModal(plugin, t, () => this.draw()).open(), left = daysUntil(t.due!)
    const back = this.body.createDiv('brain-chips left')
    back.createEl('button', { text: 'Alle Tests' }).onclick = () => { this.exam = null; this.draw() }
    back.createEl('button', { text: '25 Minuten lernen' }).onclick = () => plugin.focus(25)
    this.title(t.text, `${niceDay(t.due!)}, ${relDays(left)}.`)
    const plan = planPath(app, t), todo = tasks.filter((x) => x.file.path === plan)
    const p = this.body.createDiv('brain-card')
    p.createEl('h3', { text: 'Lernplan' })
    if (todo.length) todo.forEach((x) => this.taskRow(p, x))
    else if (app.vault.getAbstractFileByPath(plan) && content) p.createDiv({ cls: 'brain-dim', text: 'Alles erledigt. Stark!' })
    else if (!left) p.createDiv({ cls: 'brain-dim', text: 'Der Test ist heute. Geh nur noch die Lernkarten durch. Viel Erfolg!' })
    else if (!content) p.createDiv({ cls: 'brain-dim', text: 'Sag zuerst, was drankommt. Brain schaut dann, was du bis dahin sonst noch hast, und gibt vollen Tagen weniger.' })
    if (left && !content) p.createEl('button', { cls: 'brain-btn main', text: 'Inhalt wählen' }).onclick = pick

    const k = this.body.createDiv('brain-card')
    const own = all.filter((c) => subject && subjectOf(c.file) === subject)
    k.createEl('h3', { text: 'Lernkarten' })
    k.createDiv({ cls: 'brain-dim', text: own.length ? `${plural(own.length, 'Karte', 'Karten')}${subject ? ` in ${subject}` : ''}.` : 'Noch keine. Claude macht dir welche aus deinen Unterlagen, ohne Zusatzkosten in der Claude-App.' })
    const row = k.createDiv('brain-chips left')
    if (own.length) row.createEl('button', { cls: 'main', text: 'Alle üben' }).onclick = () => {
      this.body.empty()
      this.title(t.text, 'Alle Karten einmal durch, egal ob sie heute fällig sind.')
      this.body.createDiv('brain-chips left').createEl('button', { text: 'Zurück zum Test' }).onclick = () => this.draw()
      this.practise(own, true)
    }
    row.createEl('button', { cls: own.length ? '' : 'main', text: own.length ? 'Mehr mit Claude machen' : 'Mit Claude machen' }).onclick = () => new CardsModal(plugin, t, () => this.draw()).open()

    if (!content) return
    const m = this.body.createDiv('brain-card'), list = chosenFiles(plugin, t)
    m.createEl('h3', { text: 'Das kommt dran' })
    for (const { f, pages } of list) {
      const r = m.createDiv('brain-task')
      r.createEl('a', { text: labelOf(f) }).onclick = () => this.show(f)
      r.createSpan({ cls: 'when', text: pages ? `Seiten ${pages}` : f.extension === 'pdf' ? 'PDF' : f.extension === INK_EXT ? 'Mitschrift' : 'Notiz' })
    }
    if (content.topics) m.createDiv({ text: content.topics })
    m.createEl('button', { cls: 'brain-btn', text: 'Inhalt ändern' }).onclick = pick
  }
  /** `every`: also the cards that aren't due today. */
  /** `near`: the day of the next test for each subject. Those cards come first. */
  private practise(all: Card[], every = false, near = new Map<string, string>()) {
    const st = this.plugin.settings.cards, today = iso()
    if (this.plugin.settings.known.day !== today) this.plugin.settings.known = { day: today, n: 0, more: 0 }
    const { known } = this.plugin.settings
    const due = all.filter((c) => every || !st[c.id] || st[c.id].due <= today)
    const test = (c: Card) => near.get(subjectOf(c.file) ?? '') ?? '9'
    due.sort((a, b) => (every ? 0 : test(a).localeCompare(test(b))) || (hash(a.id + today) < hash(b.id + today) ? -1 : 1))
    const queue = every ? due : due.slice(0, Math.max(0, DAILY + known.more - known.n)), rest = due.length - queue.length
    if (!every) this.body.createDiv({ cls: 'brain-dim lead', text: `Heute ${plural(queue.length, 'Karte', 'Karten')}${near.size ? ', der nächste Test zuerst' : ''}.${rest ? ` ${rest} weitere kommen an den nächsten Tagen.` : ''} Karten sind Zeilen in deinen Notizen: Frage :: Antwort` })
    const stage = this.body.createDiv('brain-flash')
    const gaps = [1, 2, 4, 8, 16, 35]
    const next = () => {
      stage.empty()
      const c: Card | undefined = queue.shift()
      // A redraw that was waiting must not wipe away the end right after it appears.
      if (!c) { const { run } = this; window.setTimeout(() => { if (run === this.run) this.practising = false }, 5000) }
      if (!c) {
        stage.createDiv({ cls: 'brain-empty', text: all.length ? 'Für heute fertig.' : 'Noch keine Karten. Tipp oben auf einen Test, dort macht dir Claude welche.' })
        if (rest) stage.createEl('button', { cls: 'brain-btn', text: `Noch ${Math.min(DAILY, rest)} üben` }).onclick = async () => { known.more = known.n - DAILY + Math.min(DAILY, rest); await this.plugin.saveSettings(); this.practising = false; this.draw() }
        return
      }
      stage.createDiv({ cls: 'brain-dim', text: `${c.file.basename}, noch ${queue.length + 1}` })
      const q = stage.createDiv('face')
      void MarkdownRenderer.render(this.app, c.q, q, c.file.path, this.md)
      const show = stage.createEl('button', { cls: 'brain-btn main', text: 'Antwort zeigen' })
      show.onclick = () => {
        this.practising = true
        show.remove()
        void MarkdownRenderer.render(this.app, c.a, stage.createDiv('face answer'), c.file.path, this.md)
        const row = stage.createDiv('brain-chips')
        const rate = (ok: boolean) => async () => {
          const box = ok ? Math.min((st[c.id]?.box ?? -1) + 1, gaps.length - 1) : -1
          st[c.id] = { box, due: ok ? iso(addDays(new Date(), gaps[box])) : today }
          if (!ok) queue.push(c)
          else if (!every) known.n++
          await this.plugin.saveSettings()
          next()
        }
        row.createEl('button', { text: 'Nochmal' }).onclick = rate(false)
        row.createEl('button', { cls: 'main', text: 'Gewusst' }).onclick = rate(true)
      }
    }
    next()
  }

  // ---------- Fokus ----------
  private async fokus() {
    const f = this.plugin.settings.focus
    this.title('Fokus', `Heute ${f.log[iso()] ?? 0} Minuten gelernt.`)
    const box = this.body.createDiv('brain-focus')
    const time = box.createDiv('time')
    const row = box.createDiv('brain-chips')
    if (!f.end) {
      time.setText('25:00')
      for (const m of [15, 25, 45]) row.createEl('button', { text: `${m} Minuten`, cls: m === 25 ? 'main' : '' }).onclick = () => this.plugin.focus(m)
    } else {
      const show = () => { const s = Math.max(0, Math.ceil((f.end - Date.now()) / 1000)); time.setText(`${pad(Math.floor(s / 60))}:${pad(s % 60)}`); if (!f.end) this.draw() }
      show()
      this.tick = window.setInterval(show, 500)
      row.createEl('button', { text: 'Abbrechen' }).onclick = async () => { f.end = 0; await this.plugin.saveSettings(); this.draw() }
    }
    const week = this.body.createDiv('brain-week')
    const days = Array.from({ length: 7 }, (_, i) => iso(addDays(new Date(), i - 6)))
    const max = Math.max(60, ...days.map((d) => f.log[d] ?? 0))
    for (const d of days) {
      const c = week.createDiv()
      c.createSpan({ text: f.log[d] ? String(f.log[d]) : '' })
      c.createDiv('bar').style.height = `${((f.log[d] ?? 0) / max) * 100}px`
      c.createSpan({ cls: 'brain-dim', text: parseIso(d).toLocaleDateString('de-AT', { weekday: 'short' }).slice(0, 2) })
    }
  }
}
