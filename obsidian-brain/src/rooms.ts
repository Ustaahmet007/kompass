import { Component, ItemView, MarkdownRenderer, Notice, TFile, ViewStateResult, WorkspaceLeaf, debounce, setIcon } from 'obsidian'
import {
  Card, INK_EXT, Task, addDays, addTask, cards, daysUntil, diaryPath, ensureFolder, finishTask, hash, isExam, iso, links, noSwipe, notesOf, openTasks, pad, parseIso, projects, relDays, topFolder,
} from './data'
import { Hit, search } from './search'
import { SubjectModal, dayOf, nextLesson, readPlan, file, inkFiles, niceDay, subjectOf, subjects, topicOf } from './lessons'
import { preview } from './ink'
import { fitCanvas } from './universe'
import type BrainPlugin from './main'

export const VIEW_ROOM = 'brain-room'
export const ROOMS = {
  zentrale: ['Zentrale', 'aperture'],
  mitschriften: ['Mitschriften', 'book-open'],
  projekte: ['Projekt-Labor', 'flask-conical'],
  recherche: ['Recherche', 'scan-search'],
  aufgaben: ['Aufgaben', 'list-checks'],
  claude: ['Claude', 'sparkles'],
  karten: ['Lernkarten', 'layers'],
  fokus: ['Fokus', 'timer'],
} as const
export type Room = keyof typeof ROOMS

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** Rooms that show what is in the notes and so change with them. */
const LIVE: Room[] = ['zentrale', 'mitschriften', 'projekte', 'aufgaben']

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
  navigation = true

  constructor(leaf: WorkspaceLeaf, private plugin: BrainPlugin) { super(leaf) }
  getViewType() { return VIEW_ROOM }
  // Obsidian may ask for these before the fields above are set.
  getDisplayText() { return ROOMS[this.room ?? 'zentrale'][0] }
  getIcon() { return ROOMS[this.room ?? 'zentrale'][1] }
  getState() { return { room: this.room } }
  async setState(state: any, result: ViewStateResult) {
    const room: Room = state?.room in ROOMS ? state.room : this.room
    if (room !== this.room) result.history = true // makes the back button work between rooms
    this.room = room
    await super.setState(state, result)
    this.draw()
  }

  async onOpen() {
    this.contentEl.empty()
    this.contentEl.addClass('brain-app', 'brain-page')
    const changed = debounce(() => {
      if (LIVE.includes(this.room)) this.stale = true
      check()
    }, 1500, true)
    const check = () => {
      if (!this.contentEl.isShown() || !(this.stale || this.day !== iso())) return
      // Don't redraw under someone who is typing; the next check catches up.
      const at = document.activeElement
      if (!(this.contentEl.contains(at) && /^(INPUT|TEXTAREA)$/.test(at!.tagName))) this.draw(true)
    }
    this.registerEvent(this.app.metadataCache.on('resolved', changed))
    this.registerEvent(this.app.vault.on('delete', changed))
    this.registerEvent(this.app.vault.on('rename', changed))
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
    const nav = noSwipe(el.createDiv('brain-nav'))
    for (const r of Object.keys(ROOMS) as Room[]) {
      const b = nav.createEl('button', { cls: r === this.room ? 'on' : '' })
      setIcon(b.createSpan(), ROOMS[r][1])
      b.createSpan({ text: ROOMS[r][0] })
      b.onclick = () => void this.go(r)
      if (r === this.room) window.setTimeout(() => { nav.scrollLeft = b.offsetLeft - (nav.clientWidth - b.offsetWidth) / 2 })
    }
    this.body = el.createDiv(`brain-body room-${this.room}`)
    const run = this.run
    const done = () => { if (run === this.run) el.scrollTop = this.room === 'claude' ? el.scrollHeight : top }
    void this[this.room](run).then(done).catch((e: unknown) => {
      console.error('Brain', e)
      if (run === this.run) this.body.createDiv({ cls: 'brain-empty', text: 'Hier ist etwas schiefgegangen. Schließ den Tab und öffne ihn neu.' })
    })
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
    name.onclick = () => this.show(t.file, t.line)
    if (t.due) row.createSpan({ cls: `when${daysUntil(t.due) < 0 ? ' late' : ''}`, text: relDays(daysUntil(t.due)) })
  }

  // ---------- Zentrale ----------
  private async zentrale(run: number) {
    const { app, plugin } = this
    const files = notesOf(app), ls = links(app)
    const tasks = await openTasks(app)
    const pro = await projects(app, tasks)
    if (run !== this.run) return
    const b = this.body

    if (files.length < 5) {
      const s = b.createDiv('brain-start')
      s.createSpan({ text: 'Dein Vault ist noch fast leer. Leg dir für jedes Fach einen Ordner an, dann füllt sich auch das Universum.' })
      const x = s.createEl('button', { cls: 'brain-btn main', text: 'Fächer anlegen' })
      x.onclick = () => plugin.setup()
    }

    const deck = b.createDiv('brain-deck')
    const left = deck.createDiv('col')
    const mid = deck.createDiv('mid')
    const right = deck.createDiv('col')

    const time = mid.createDiv('time')
    mid.createDiv({ cls: 'brain-dim', text: new Date().toLocaleDateString('de-AT', { weekday: 'long', day: 'numeric', month: 'long' }) })
    mid.createDiv({ cls: 'brain-dim', text: `${plural(files.length, 'Notiz', 'Notizen')}, ${plural(ls.length, 'Verbindung', 'Verbindungen')}` })
    const orb = mid.createDiv('brain-orb')
    const now = () => { const d = new Date(); time.empty(); time.appendText(`${pad(d.getHours())}:${pad(d.getMinutes())}`); time.createEl('sup', { text: pad(d.getSeconds()) }) }
    now()
    this.tick = window.setInterval(now, 1000)

    const p = this.card(left, 'Projekte', `${pro.length} offen`, () => void this.go('projekte'))
    if (!pro.length) p.createDiv({ cls: 'brain-dim', text: 'Notizen im Ordner „Projekte" oder mit #projekt stehen hier.' })
    for (const x of pro.slice(0, 3)) {
      const r = p.createDiv('brain-item')
      r.createEl('b', { text: x.file.basename })
      r.createSpan({ cls: 'brain-dim', text: relDays(-x.idle) })
      r.createDiv({ cls: 'brain-dim', text: x.next ?? 'Kein nächster Schritt eingetragen' })
      r.onclick = () => this.show(x.file)
    }

    const day = this.card(left, 'Heute', 'nächste 14 Tage', () => plugin.diary())
    const strip = day.createDiv('brain-strip')
    for (let i = 0; i < 14; i++) {
      const d = addDays(new Date(), i)
      const has = tasks.filter((t) => t.due === iso(d))
      const c = strip.createDiv(`${i ? '' : 'today '}${has.some(isExam) ? 'exam' : has.length ? 'has' : ''}`)
      c.createSpan({ text: d.toLocaleDateString('de-AT', { weekday: 'short' }).slice(0, 2) })
      c.createEl('b', { text: String(d.getDate()) })
    }
    const exam = tasks.find((t) => isExam(t) && t.due && daysUntil(t.due) >= 0)
    const fact = (k: string, v: string, r: string, fn?: () => void) => {
      const x = day.createDiv('brain-fact')
      x.createSpan({ cls: 'brain-dim', text: k })
      x.createEl('b', { text: v })
      x.createSpan({ text: r })
      if (fn) x.onclick = fn
    }
    fact('Nächster Test', exam?.text ?? 'keiner eingetragen', exam ? relDays(daysUntil(exam.due!)) : '', exam && (() => this.show(exam.file, exam.line)))
    const next = nextLesson(readPlan(plugin.settings.plan))
    if (next) fact('Nächste Stunde', next.subject, `${pad(Math.floor(next.from / 60))}:${pad(next.from % 60)}`)
    const diary = app.vault.getAbstractFileByPath(diaryPath())
    fact('Tagebuch', diary ? 'geschrieben' : 'heute noch leer', '', () => plugin.diary())

    const msgs = this.messages(tasks, pro, !!diary)
    const m = this.card(right, 'Nachrichten', `${msgs.length}`, () => void this.go('claude'))
    if (!msgs.length) m.createDiv({ cls: 'brain-dim', text: 'Alles im grünen Bereich.' })
    for (const x of msgs.slice(0, 2)) {
      const r = m.createDiv(`brain-msg ${x.from === 'Claude' ? 'ki' : ''}`)
      r.createEl('b', { text: x.from })
      r.createDiv({ text: x.text })
      r.onclick = x.go
    }

    const t = this.card(right, 'Aufgaben', `${tasks.length} offen`, () => void this.go('aufgaben'))
    const nums = t.createDiv('brain-nums')
    const due = tasks.filter((x) => x.due).map((x) => daysUntil(x.due!))
    for (const [n, l] of [[due.filter((d) => d < 0).length, 'überfällig'], [due.filter((d) => d === 0).length, 'heute'], [due.filter((d) => d === 1).length, 'morgen'], [due.filter((d) => d >= 0 && d <= 7).length, '7 Tage']] as const) {
      const x = nums.createDiv(n ? 'on' : '')
      x.createEl('b', { text: String(n) })
      x.createSpan({ text: l })
    }
    tasks.slice(0, 3).forEach((x) => this.taskRow(t, x))

    const ask = b.createDiv('brain-ask')
    this.input(ask, 'Was möchtest du tun?', 'arrow-up', (v) => { void this.go('claude'); void plugin.talk.send(v) })
    const chips = b.createDiv('brain-chips')
    const chip = (icon: string, text: string, fn: () => void) => { const c = chips.createEl('button'); setIcon(c.createSpan(), icon); c.createSpan({ text }); c.onclick = fn }
    chip('pencil', 'Mitschreiben', () => plugin.ink())
    if (pro[0]) chip('flask-conical', `Weiter an ${pro[0].file.basename}`, () => this.show(pro[0].file))
    chip('zap', 'Aufgabe festhalten', () => void this.go('aufgaben'))
    chip('orbit', 'Universum', () => plugin.universe())
    this.orb(orb, files, ls)
  }

  private messages(tasks: Task[], pro: { file: TFile; idle: number }[], diary: boolean) {
    const out: { from: string; text: string; go: () => void }[] = []
    const late = tasks.filter((t) => t.due && daysUntil(t.due) < 0).length
    if (late) out.push({ from: 'Brain', text: `${plural(late, 'Aufgabe ist', 'Aufgaben sind')} überfällig.`, go: () => void this.go('aufgaben') })
    const ex = tasks.find((t) => isExam(t) && t.due && daysUntil(t.due) >= 0 && daysUntil(t.due) <= 5)
    if (ex) out.push({ from: 'Brain', text: `${ex.text} ist ${relDays(daysUntil(ex.due!))}. Heute schon gelernt?`, go: () => void this.go('karten') })
    const last = this.plugin.settings.chat[this.plugin.settings.chat.length - 1]
    if (last?.role === 'assistant') out.push({ from: 'Claude', text: last.text.replace(/[#*_`[\]]/g, '').slice(0, 130), go: () => void this.go('claude') })
    const idle = pro.find((p) => p.idle >= 7)
    if (idle) out.push({ from: 'Brain', text: `„${idle.file.basename}" liegt seit ${idle.idle} Tagen. Ein Satz zum Stand reicht, damit es weitergeht.`, go: () => this.show(idle.file) })
    if (!diary) out.push({ from: 'Brain', text: 'Heute noch kein Tagebuch. Ein Satz zu dem, was heute gut war, reicht.', go: () => this.plugin.diary() })
    return out
  }

  /** The globe in the middle. The bright arc shows how much of the day has passed. */
  private orb(host: HTMLElement, files: TFile[], ls: [string, string][]) {
    const c = host.createEl('canvas')
    const list = files.slice().sort((a, b) => b.stat.mtime - a.stat.mtime).slice(0, 220)
    const n = Math.max(list.length, 90) // faint placeholders keep a young vault from looking broken
    const pts = Array.from({ length: n }, (_, i) => {
      const y = 1 - (2 * (i + 0.5)) / n, r = Math.sqrt(1 - y * y), a = i * 2.39996
      return { x: Math.cos(a) * r, y, z: Math.sin(a) * r, real: false, sx: 0, sy: 0, sz: 0, file: undefined as TFile | undefined }
    })
    list.forEach((f, i) => { const p = pts[Math.floor((i * n) / list.length)]; p.real = true; p.file = f })
    const at = new Map(pts.filter((p) => p.file).map((p) => [p.file!.path, p]))
    const es = ls.flatMap(([a, b]) => (at.has(a) && at.has(b) ? [[at.get(a)!, at.get(b)!]] : [])).slice(0, 900)
    const count = new Map<string, number>()
    for (const f of files) count.set(topFolder(f), (count.get(topFolder(f)) ?? 0) + 1)
    const top = [...count].sort((a, b) => b[1] - a[1]).slice(0, 5)
    const font = '"DIN Alternate", "Avenir Next", system-ui, sans-serif'
    let frame = 0
    const draw = (t: number) => {
      this.raf = requestAnimationFrame(draw)
      if (!c.isShown() || frame++ % 2) return // 30 frames per second are plenty here
      const { g, w, h } = fitCanvas(c)
      const R = Math.min(w * 0.29, h * 0.36), X = w / 2, Y = h / 2
      g.clearRect(0, 0, w, h)
      const a = t * 0.00008, ca = Math.cos(a), sa = Math.sin(a)
      for (const p of pts) {
        p.sx = X + (p.x * ca - p.z * sa) * R * 0.94
        p.sz = p.x * sa + p.z * ca
        p.sy = Y - (p.y * 0.95 - p.sz * 0.25) * R * 0.92
      }
      g.lineWidth = 0.6
      g.strokeStyle = 'rgba(120,190,220,.22)'
      g.beginPath()
      for (const [p, q] of es) { g.moveTo(p.sx, p.sy); g.lineTo(q.sx, q.sy) }
      g.stroke()
      for (const p of pts) {
        g.fillStyle = p.real ? `rgba(255,255,255,${0.6 + p.sz * 0.4})` : `rgba(140,190,210,${0.2 + p.sz * 0.12})`
        g.beginPath()
        g.arc(p.sx, p.sy, p.real ? 1.7 + p.sz * 0.9 : 1.1, 0, 7)
        g.fill()
      }
      const ring = (r: number, col: string, lw: number, from = 0, to = Math.PI * 2, dash: number[] = []) => { g.strokeStyle = col; g.lineWidth = lw; g.setLineDash(dash); g.beginPath(); g.arc(X, Y, r, from, to); g.stroke(); g.setLineDash([]) }
      ring(R * 1.06, 'rgba(150,190,215,.25)', 1)
      ring(R * 1.17, 'rgba(150,190,215,.35)', 1, 0, Math.PI * 2, [2, 6])
      const d = new Date(), day = (d.getHours() * 60 + d.getMinutes()) / 1440
      ring(R * 1.06, '#27c9ea', 3, -Math.PI / 2, -Math.PI / 2 + day * Math.PI * 2)
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.font = `11px ${font}`
      g.fillStyle = 'rgba(170,200,215,.75)'
      ;[0, 6, 12, 18].forEach((x, i) => g.fillText(String(x), X + Math.sin((i * Math.PI) / 2) * R * 0.99, Y - Math.cos((i * Math.PI) / 2) * R * 0.99))
      g.font = `600 13px ${font}`
      g.fillStyle = '#dbe8ef'
      top.forEach(([name, k], i) => {
        const an = -Math.PI / 2 + 0.6 + (i * Math.PI * 2) / top.length
        g.textAlign = Math.cos(an) > 0.2 ? 'left' : Math.cos(an) < -0.2 ? 'right' : 'center'
        const label = `${name.length > 13 ? `${name.slice(0, 12)}…` : name} ${k}`, tw = g.measureText(label).width
        const x = X + Math.cos(an) * R * 1.24
        const lx = g.textAlign === 'left' ? Math.min(x, w - tw - 2) : g.textAlign === 'right' ? Math.max(x, tw + 2) : x
        g.fillText(label, lx, Y + Math.sin(an) * R * 1.27)
      })
    }
    this.raf = requestAnimationFrame(draw)
    c.onclick = (e) => {
      const r = c.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top
      const p = pts.filter((q) => q.file && q.sz > -0.3).sort((q, s) => Math.hypot(q.sx - x, q.sy - y) - Math.hypot(s.sx - x, s.sy - y))[0]
      if (p && Math.hypot(p.sx - x, p.sy - y) < 18) this.show(p.file!)
      else this.plugin.universe()
    }
  }

  private input(host: HTMLElement, placeholder: string, icon: string, fn: (v: string) => void, value = '') {
    const f = host.createEl('form', 'brain-input')
    const i = f.createEl('input', { type: 'text', placeholder, value, attr: { 'aria-label': placeholder, enterkeyhint: 'go' } })
    const b = f.createEl('button', { type: 'submit', attr: { 'aria-label': 'Los' } })
    setIcon(b, icon)
    f.onsubmit = (e) => { e.preventDefault(); const v = i.value.trim(); if (v) { i.blur(); fn(v) } }
    return i
  }

  // ---------- Mitschriften ----------
  private async mitschriften(run: number) {
    const { app, plugin } = this
    this.title('Mitschriften', 'Alles, was du geschrieben hast, das Neueste zuerst. Die Suche geht auch durch deine Goodnotes-Hefte. Sie findet Fach, Thema und Datum, zum Beispiel „Physik 23.12.".')
    this.input(this.body, 'Suchen: Fach, Thema, Datum oder Wort', 'search', (v) => { this.query = v; void this.go('recherche') })
    const all = inkFiles(app)
    const pdfs = app.vault.getFiles().filter((f) => f.extension === 'pdf')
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
    if (!list.length) this.body.createDiv({ cls: 'brain-empty', text: 'Hier gibt es noch keine Mitschrift.' })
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
      r.onclick = () => this.show(f)
    }
    const old = this.subject ? pdfs.filter((f) => subjectOf(f) === this.subject).sort((a, b) => a.basename.localeCompare(b.basename)) : []
    if (old.length) this.body.createDiv({ cls: 'brain-label', text: 'Hefte und PDFs' })
    for (const f of old) {
      const r = this.body.createDiv('brain-lesson')
      setIcon(r.createSpan('pdf'), 'file-text')
      r.createEl('b', { text: f.basename, cls: 'brain-grow' })
      r.onclick = () => this.show(f)
    }
  }

  // ---------- Projekte ----------
  private async projekte(run: number) {
    const tasks = await openTasks(this.app)
    const list = await projects(this.app, tasks)
    if (run !== this.run) return
    this.title('Projekt-Labor', 'Alles aus dem Ordner „Projekte" und mit #projekt. Der nächste Schritt ist die erste offene Aufgabe in der Notiz.')
    this.input(this.body, 'Neues Projekt', 'plus', async (v) => {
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

  // ---------- Recherche ----------
  private async recherche(run: number) {
    this.title('Recherche', 'Gib ein Thema ein. Das Brain sucht in Notizen, PDFs und Handschrift aus Goodnotes und zeigt, wie die Fundstellen zusammenhängen. Eigene Mitschriften findet es über Fach, Thema und Datum, ihren Inhalt erst, wenn sie in Text umgewandelt sind.')
    const find = (v: string) => {
      this.query = v
      const s = this.plugin.settings
      s.recent = [v, ...s.recent.filter((x) => x !== v)].slice(0, 6)
      void this.plugin.saveSettings()
      this.draw()
    }
    this.input(this.body, 'Thema', 'search', find, this.query)
    const chips = this.body.createDiv('brain-chips left')
    for (const r of this.plugin.settings.recent) chips.createEl('button', { text: r }).onclick = () => find(r)
    if (!this.query) return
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
      g.strokeStyle = 'rgba(80,160,255,.25)'
      g.setLineDash([3, 4])
      for (const s of spots) { g.beginPath(); g.moveTo(w / 2, h / 2); g.lineTo(s.x, s.y); g.stroke() }
      g.setLineDash([])
      g.strokeStyle = 'rgba(39,201,234,.7)'
      for (const [a, b] of pairs) { const p = by.get(a)!, q = by.get(b)!; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(q.x, q.y); g.stroke() }
      g.textAlign = 'center'
      for (const s of spots) {
        g.beginPath()
        g.arc(s.x, s.y, 5 + (6 * s.h.score) / hits[0].score, 0, 7)
        g.fillStyle = '#0d1524'
        g.fill()
        g.lineWidth = 2
        g.strokeStyle = s.h.file.extension === 'md' ? '#27c9ea' : '#4d7cff'
        g.stroke()
        g.fillStyle = '#d5e3ec'
        g.font = '11px "DIN Alternate", "Avenir Next", system-ui, sans-serif'
        const n = s.h.file.basename
        g.fillText(n.length > 18 ? `${n.slice(0, 17)}…` : n, Math.max(50, Math.min(w - 50, s.x)), s.y - 15)
      }
      // The topic sits in the middle, in a circle that gets wider for long words.
      g.font = '600 12px "DIN Alternate", "Avenir Next", system-ui, sans-serif'
      let topic = this.query
      while (topic.length > 2 && g.measureText(topic).width > Math.min(150, w * 0.32)) topic = `${topic.slice(0, -2)}…`
      const half = Math.max(34, g.measureText(topic).width / 2 + 14)
      g.beginPath()
      g.roundRect(w / 2 - half, h / 2 - 34, half * 2, 68, 34)
      g.fillStyle = '#10243a'
      g.fill()
      g.strokeStyle = '#27c9ea'
      g.stroke()
      g.fillStyle = '#fff'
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
  private async aufgaben(run: number) {
    const tasks = await openTasks(this.app)
    if (run !== this.run) return
    this.title('Aufgaben', 'Alle offenen Kästchen aus deinen Notizen.')
    this.input(this.body, 'Neue Aufgabe', 'plus', async (v) => {
      await addTask(this.app, exam.checked && !/#\p{L}/u.test(v) ? `${v} #test` : v, date.value || null)
      this.draw()
    })
    const more = this.body.createDiv('brain-form')
    const due = more.createEl('label')
    due.appendText('Fällig am')
    const date = due.createEl('input', { type: 'date', cls: 'brain-date' })
    const kind = more.createEl('label')
    const exam = kind.createEl('input', { type: 'checkbox' })
    kind.appendText('Das ist ein Test')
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
      this.input(foot, 'Frag Claude', 'arrow-up', (v) => void talk.send(v), talk.draft)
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

  // ---------- Lernkarten ----------
  private async karten(run: number) {
    const all = await cards(this.app)
    if (run !== this.run) return
    const st = this.plugin.settings.cards, today = iso()
    const due = all.filter((c) => !st[c.id] || st[c.id].due <= today)
    this.title('Lernkarten', `${due.length} von ${all.length} heute fällig. Karten sind Zeilen in deinen Notizen: Frage :: Antwort`)
    const stage = this.body.createDiv('brain-flash')
    const queue = due.sort((a, b) => (hash(a.id + today) < hash(b.id + today) ? -1 : 1))
    const gaps = [1, 2, 4, 8, 16, 35]
    const next = () => {
      stage.empty()
      const c: Card | undefined = queue.shift()
      if (!c) return void stage.createDiv({ cls: 'brain-empty', text: all.length ? 'Für heute fertig.' : 'Noch keine Karten. Claude kann dir welche aus deinen Notizen machen.' })
      stage.createDiv({ cls: 'brain-dim', text: `${c.file.basename}, noch ${queue.length + 1}` })
      const q = stage.createDiv('face')
      void MarkdownRenderer.render(this.app, c.q, q, c.file.path, this.md)
      const show = stage.createEl('button', { cls: 'brain-btn main', text: 'Antwort zeigen' })
      show.onclick = () => {
        show.remove()
        void MarkdownRenderer.render(this.app, c.a, stage.createDiv('face answer'), c.file.path, this.md)
        const row = stage.createDiv('brain-chips')
        const rate = (ok: boolean) => async () => {
          const box = ok ? Math.min((st[c.id]?.box ?? -1) + 1, gaps.length - 1) : -1
          st[c.id] = { box, due: ok ? iso(addDays(new Date(), gaps[box])) : today }
          if (!ok) queue.push(c)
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
      for (const m of [15, 25, 45]) row.createEl('button', { text: `${m} Minuten`, cls: m === 25 ? 'main' : '' }).onclick = async () => {
        f.end = Date.now() + m * 60_000
        f.min = m
        await this.plugin.saveSettings()
        this.draw()
      }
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
