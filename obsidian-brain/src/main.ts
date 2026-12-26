import { ItemView, Modal, Notice, Platform, Plugin, PluginSettingTab, Setting, TFile, WorkspaceLeaf, debounce, setIcon } from 'obsidian'
import { LIGHTS, applyLight, lightDefaults, setMode, type Light, type Mode } from './light'
import { INK_EXT, chooseFiles, cleanName, diaryPath, ensureFolder, iso } from './data'
import type { Seat, Weather } from './scene'
import { Klang, klangDefaults, player } from './klang'
import { DEFAULT_MODEL, MODELS, Talk, getKey, setKey } from './claude'
import { BackupModal, PdfModal } from './export'
import { TaskModal } from './form'
import { AddModal } from './add'
import { InkSettings, InkView, VIEW_INK, inkDefaults, inkView, newInk, writeOn } from './ink'
import { Content, replan } from './plan'
import { Lesson, SubjectModal, file as fileNote, lessonAt, subjects, topicOf } from './lessons'
import { MAIN, ROOMS, Room, RoomView, VIEW_ROOM } from './rooms'
import { PdfIndex } from './pdf'
import { Reading, readingDefaults } from './book'
import { Routine, routineDefaults, slotsOn } from './week'
import { SortModal } from './sort'
import { SHAPES } from './shapes'
import { UniverseSettings, UniverseView, VIEW_UNIVERSE } from './universe'

const VIEW_SIDE = 'brain-side'

interface Settings {
  model: string
  budget: number
  startup: boolean
  look: boolean
  light: Light
  /** Where in the café someone sits, what the weather is like there, and what it sounds like. */
  seat: Seat
  weather: Weather
  klang: Klang
  usage: { month: string; usd: number }
  universe: UniverseSettings
  ink: InkSettings
  chat: { role: 'user' | 'assistant'; text: string; done?: string[] }[]
  recent: string[]
  cards: Record<string, { box: number; due: string }>
  /** Flashcards known on this day, and how many someone wanted on top. */
  known: { day: string; n: number; more: number }
  focus: { end: number; min: number; log: Record<string, number> }
  /** The PDFs in the order of the last copied list, and the last moves as new and old path. */
  sort: { list: string[]; undo: [string, string][] }
  /** When which subject was written in, newest last. */
  lessons: Lesson[]
  /** The timetable, one lesson per line. */
  plan: string
  /** The timetable that came with the last update. */
  given: string
  /** For each test the notes that don't belong to it. */
  /** What is on each test, by its name and day. */
  content: Record<string, Content>
  routine: Routine
  reading: Reading
  /** The day of the last backup. */
  backup: string
}
const defaults = (): Settings => ({
  model: DEFAULT_MODEL, budget: 5, startup: true, look: true, light: lightDefaults(), seat: 'fenster', weather: 'auto', klang: klangDefaults(), usage: { month: '', usd: 0 },
  universe: { shape: 'universum', bright: 1.2, size: 1, speed: 1, names: true },
  ink: inkDefaults(), chat: [], recent: [], cards: {}, known: { day: '', n: 0, more: 0 }, focus: { end: 0, min: 0, log: {} }, sort: { list: [], undo: [] }, lessons: [], plan: '', given: '', content: {}, routine: routineDefaults(), reading: readingDefaults(), backup: '',
})

/** pack.mjs can put a timetable, fixed dates and holidays here, in a file for one person only. */
const PLAN = '%%PLAN%%', FIXED = '%%FIXED%%', FREE = '%%FREE%%'

/** Everything a version consists of. */
const PARTS = ['main.js', 'styles.css', 'manifest.json']

export default class BrainPlugin extends Plugin {
  /** What is playing, also for the tests. */
  klang = player
  settings!: Settings
  pdf!: PdfIndex
  talk = new Talk(this)
  private moves: [string, string][] = []

  async onload() {
    const d = defaults(), saved = ((await this.loadData()) ?? {}) as Partial<Settings>
    this.settings = { ...d, ...saved, universe: { ...d.universe, ...saved.universe }, focus: { ...d.focus, ...saved.focus }, routine: { ...d.routine, ...saved.routine }, reading: { ...d.reading, ...saved.reading }, light: { ...d.light, ...saved.light } }
    if (!(this.settings.universe.shape in SHAPES)) this.settings.universe.shape = saved.universe?.shape ? 'lichter' : d.universe.shape
    if (!PLAN.startsWith('%%') && this.settings.given !== PLAN) {
      // A newer timetable replaces the older one, but not what someone changed by hand.
      const lines = (t: string) => t.split('\n').map((l) => l.trim()).filter(Boolean), next = lines(PLAN)
      if (lines(this.settings.plan).every((l) => next.includes(l))) this.settings.plan = PLAN
      this.settings.given = PLAN
      await this.saveSettings()
    }
    // Paper that was picked by hand stays, white was only the default.
    if (saved.reading && saved.reading.auto === undefined) this.settings.reading.auto = saved.reading.paper === 'hell'
    const own = this.settings.routine
    if (!saved.routine) {
      if (!FIXED.startsWith('%%')) own.fixed = FIXED
      if (!FREE.startsWith('%%')) own.free = FREE
      if (own.fixed || own.free) await this.saveSettings()
    }
    this.pdf = new PdfIndex(this.app, `${this.home}/pdf-index.json`)

    applyLight(this)
    this.register(() => document.body.removeClass('brain-look', 'brain-tag', 'brain-nacht', 'brain-abend'))
    this.register(() => player.stop())
    const again = () => applyLight(this)
    this.registerInterval(window.setInterval(again, 30000))
    this.registerDomEvent(document, 'visibilitychange', again)
    const system = window.matchMedia('(prefers-color-scheme: dark)')
    system.addEventListener('change', again)
    this.register(() => system.removeEventListener('change', again))

    this.registerView(VIEW_ROOM, (l) => new RoomView(l, this))
    this.registerView(VIEW_UNIVERSE, (l) => new UniverseView(l, this))
    this.registerView(VIEW_INK, (l) => new InkView(l, this))
    this.registerView(VIEW_SIDE, (l) => new SideView(l, this))
    this.registerExtensions([INK_EXT], VIEW_INK)

    this.addRibbonIcon('aperture', 'Brain: Zentrale', () => this.show('zentrale'))
    this.addRibbonIcon('pencil', 'Brain: Mitschreiben', () => this.ink())
    this.addRibbonIcon('orbit', 'Brain: Universum', () => this.universe())
    for (const r of Object.keys(ROOMS) as Room[]) this.addCommand({ id: `raum-${r}`, name: ROOMS[r][0], icon: ROOMS[r][1], callback: () => this.show(r) })
    this.addCommand({ id: 'universum', name: 'Universum', icon: 'orbit', callback: () => this.universe() })
    this.addCommand({ id: 'mitschreiben', name: 'Neue Mitschrift', icon: 'pencil', callback: () => this.ink() })
    this.addCommand({ id: 'tagebuch', name: 'Tagebuch von heute', icon: 'notebook-pen', callback: () => this.diary() })
    this.addCommand({ id: 'faecher', name: 'Fächer anlegen', icon: 'folder-plus', callback: () => this.setup() })
    this.addCommand({ id: 'sortieren', name: 'Hefte sortieren', icon: 'folder-input', callback: () => this.sort() })
    this.addCommand({ id: 'eintragen', name: 'Hausübung oder Test eintragen', icon: 'list-plus', callback: () => new TaskModal(this.app, this, '').open() })
    this.addCommand({ id: 'hinzufuegen', name: 'Datei hinzufügen', icon: 'file-plus', callback: () => this.add() })
    this.addCommand({ id: 'test', name: 'Test eintragen', icon: 'graduation-cap', callback: () => this.exam() })
    this.addCommand({ id: 'sichern', name: 'Alles sichern', icon: 'archive', callback: () => this.backup() })
    this.addSettingTab(new BrainSettings(this))
    this.registerEvent(this.app.workspace.on('file-menu', (m, f) => {
      if (!(f instanceof TFile)) m.addItem((i) => i.setTitle('Neue Mitschrift').setIcon('pencil').onClick(() => newInk(this, f.path)))
      else if (f.extension === 'pdf') m.addItem((i) => i.setTitle('Darauf schreiben').setIcon('pencil').onClick(() => writeOn(this, f)))
      else if (f.extension === INK_EXT) m.addItem((i) => i.setTitle('Als PDF teilen').setIcon('share').onClick(() => new PdfModal(this, [f]).open()))
    }))
    // Obsidian only shows PDFs. This button at the top puts them under the pen.
    const pens = new Map<ItemView, HTMLElement>()
    const equip = () => {
      for (const { view } of this.app.workspace.getLeavesOfType('pdf')) {
        if (!(view instanceof ItemView) || pens.has(view)) continue
        const b = view.addAction('pencil', 'Darauf schreiben', () => {
          const v = view as ItemView & { file?: TFile | null; viewer?: { child?: { pdfViewer?: { pdfViewer?: { currentPageNumber?: number } } } } }
          if (v.file) void writeOn(this, v.file, v.viewer?.child?.pdfViewer?.pdfViewer?.currentPageNumber)
        })
        b.addClass('brain-write')
        b.createSpan({ text: 'Darauf schreiben' })
        pens.set(view, b)
      }
    }
    this.registerEvent(this.app.workspace.on('layout-change', equip))
    this.registerEvent(this.app.workspace.on('active-leaf-change', equip))
    this.app.workspace.onLayoutReady(equip)
    this.register(() => pens.forEach((b) => b.remove()))
    this.registerEvent(this.app.vault.on('rename', (f, old) => {
      if (!(f instanceof TFile)) return
      const known = Object.values(this.settings.content).flatMap((c) => c.files).filter((x) => x.path === old)
      if (known.length) { known.forEach((x) => { x.path = f.path }); void this.saveSettings() }
      const { books } = this.settings.reading
      if (books[old]) { books[f.path] = books[old]; delete books[old]; void this.saveSettings() }
      if (f.extension === 'md' || f.extension === INK_EXT) return
      this.pdf.moved(old, f.path)
      this.moves.push([old, f.path])
      this.passOn()
    }))
    this.registerInterval(window.setInterval(() => this.checkFocus(), 1000))
    // When the plugin is switched on or updated while Obsidian runs, its old tabs need a moment to come back.
    const wait = this.app.workspace.layoutReady ? 500 : 0
    this.app.workspace.onLayoutReady(() => window.setTimeout(() => void this.arrive(), wait))
  }

  private async arrive() {
    const { workspace } = this.app
    // Tabs in the background keep the ghost icon of a missing plugin until they are loaded again.
    for (const type of [VIEW_ROOM, VIEW_UNIVERSE, VIEW_INK, VIEW_SIDE])
      for (const l of workspace.getLeavesOfType(type))
        if ((l.getViewState() as { icon?: string }).icon === 'lucide-ghost') await l.loadIfDeferred?.()
    await this.addSide()
    if (this.settings.startup) await this.show('zentrale')
  }

  /** Puts the Brain menu into the left sidebar, once, and in front of the tabs that are already there. */
  private async addSide() {
    const { workspace } = this.app
    if (workspace.getLeavesOfType(VIEW_SIDE).length) return
    const leaf = workspace.getLeftLeaf(false)
    if (!leaf) return
    await leaf.setViewState({ type: VIEW_SIDE, active: true })
    await workspace.revealLeaf(leaf)
    this.closeSide()
  }
  /** On the iPad the sidebar lies over the page unless it is pinned. */
  closeSide() {
    const side = this.app.workspace.leftSplit as { isPinned?: boolean; collapse(): void }
    if (Platform.isMobile && !side.isPinned) side.collapse()
  }

  private get home() { return this.manifest.dir ?? `${this.app.vault.configDir}/plugins/${this.manifest.id}` }
  /** New versions come as one file, because the iPad hides the folder plugins live in. If the new one doesn't start, the old one comes back. */
  async update(file: File) {
    const { app, home } = this, { id } = this.manifest, { adapter } = app.vault
    const u = await file.text().then((t) => JSON.parse(t) as { id?: string; files?: Record<string, string> } | null).catch(() => null)
    const next = PARTS.map((n) => u?.files?.[n])
    if (u?.id !== id || !next.every((t) => typeof t === 'string')) return void new Notice('Das ist kein Update für Brain.')
    // Not in the public types, but it is how BRAT updates plugins as well.
    const { plugins, setting } = app as unknown as {
      plugins: { manifests: Record<string, { version: string }>; loadManifests(): Promise<void>; disablePlugin(id: string): Promise<void>; enablePlugin(id: string): Promise<boolean> }
      setting: { close(): void }
    }
    const install = async (texts: string[]) => {
      for (const [i, n] of PARTS.entries()) await adapter.write(`${home}/${n}`, texts[i])
      await plugins.loadManifests()
      await plugins.disablePlugin(id)
      return plugins.enablePlugin(id)
    }
    const old = await Promise.all(PARTS.map((n) => adapter.read(`${home}/${n}`)))
    setting.close()
    const works = await install(next)
    if (!works) await install(old)
    new Notice(works ? `Brain ${plugins.manifests[id].version} ist installiert.` : 'Die neue Version startet nicht. Die alte läuft weiter.', 8000)
  }

  saveSettings() { return this.saveData(this.settings) }

  /** Handwritten pages know the PDF or picture behind them by its path, so they have to hear of a move. */
  private passOn = debounce(async () => {
    const { vault, workspace } = this.app, moves = this.moves.splice(0), open = new Set<string>()
    // Open pages may hold strokes that aren't saved yet. They change it themselves.
    for (const { view } of workspace.getLeavesOfType(VIEW_INK)) if (view instanceof InkView && view.file) { open.add(view.file.path); view.moved(moves) }
    const key = (path: string) => `"file":${JSON.stringify(path)}`
    for (const f of vault.getFiles()) {
      if (f.extension !== INK_EXT || open.has(f.path)) continue
      const data = await vault.cachedRead(f)
      if (moves.some(([from]) => data.includes(key(from)))) await vault.process(f, (d) => moves.reduce((s, [from, to]) => s.split(key(from)).join(key(to)), d))
    }
  }, 300, true)

  private checkFocus() {
    const f = this.settings.focus
    if (!f.end || Date.now() < f.end) return
    const day = iso(new Date(f.end))
    f.log[day] = (f.log[day] ?? 0) + f.min
    f.end = 0
    void this.saveSettings()
    new Notice(`${f.min} Minuten geschafft. Mach eine Pause.`, 0)
  }

  async show(room: Room) {
    const { workspace } = this.app
    const recent = workspace.getMostRecentLeaf()
    const leaf = recent?.view instanceof RoomView ? recent : (workspace.getLeavesOfType(VIEW_ROOM)[0] ?? workspace.getLeaf('tab'))
    await leaf.setViewState({ type: VIEW_ROOM, state: { room }, active: true })
    await workspace.revealLeaf(leaf)
  }
  /** Goes to the tab that already shows the file, otherwise opens a new one, so tabs don't pile up. `at` is a line, in PDFs a page. */
  async openFile(f: TFile, at?: number) {
    const { workspace } = this.app
    let leaf: WorkspaceLeaf | undefined
    workspace.iterateRootLeaves((l) => { if (l.getViewState().state?.file === f.path) leaf ??= l })
    leaf ??= workspace.getLeaf('tab')
    await leaf.openFile(f, { active: true, eState: at == null ? undefined : f.extension === 'pdf' ? { subpath: `#page=${at}` } : { line: at } })
    await workspace.revealLeaf(leaf)
  }
  async openInk(note: TFile, page = 1, pdf?: string) {
    await this.openFile(note)
    if (page > 1) window.setTimeout(() => inkView(this.app, note)?.goTo(page, pdf), 100)
  }
  private planned = ''
  /** Once a day the plans take in what was left undone. */
  async keepPlans() {
    if (this.planned === iso()) return
    this.planned = iso()
    await replan(this)
  }
  add() { new AddModal(this).open() }
  exam(subject = '', value = '') { new TaskModal(this.app, this, subject, value, true).open() }
  async universe() {
    const { workspace } = this.app
    const l = workspace.getLeavesOfType(VIEW_UNIVERSE)[0] ?? workspace.getLeaf('tab')
    if (!(l.view instanceof UniverseView)) await l.setViewState({ type: VIEW_UNIVERSE, active: true })
    await workspace.revealLeaf(l)
  }
  /** During a lesson of the timetable it starts right away in that subject, otherwise it takes one tap. */
  async ink(subject?: string | null) {
    const all = subjects(this.app)
    if (!all.length) return void (await newInk(this, ''))
    if (subject) return void (await newInk(this, subject, true))
    const planned = lessonAt(slotsOn(this, new Date()))?.subject.toLowerCase()
    const now = all.find((s) => s.toLowerCase() === planned)
    if (!now) return new SubjectModal(this, 'Welches Fach?', (s) => void newInk(this, s, true)).open()
    const fresh = await newInk(this, now, true)
    const note = new Notice('', 8000)
    note.messageEl.setText(`${now} laut Stundenplan. Tipp hier für ein anderes Fach.`)
    note.messageEl.onclick = () => new SubjectModal(this, 'Welches Fach?', (s) => {
      // A note that was only just started moves along. One from earlier today stays where it is.
      if (fresh) void fileNote(this.app, fresh, s, topicOf(fresh))
      else void newInk(this, s, true)
    }).open()
  }
  async diary() {
    const path = diaryPath()
    let f = this.app.vault.getAbstractFileByPath(path)
    if (!f) {
      await ensureFolder(this.app, 'Tagebuch')
      f = await this.app.vault.create(path, `# ${new Date().toLocaleDateString('de-AT', { weekday: 'long', day: 'numeric', month: 'long' })}\n\nHeute gut: `)
    }
    if (f instanceof TFile) await this.openFile(f)
  }
  setup() { new SetupModal(this).open() }
  sort() { new SortModal(this).open() }
  backup() { new BackupModal(this).open() }
  async focus(min: number) {
    const f = this.settings.focus
    f.end = Date.now() + min * 60_000
    f.min = min
    await this.saveSettings()
    await this.show('fokus')
  }
  /** What isn't needed every day. */
  more(): [string, string, () => unknown][] {
    return [
      ['orbit', 'Universum 3D', () => this.universe()],
      ...(Object.keys(ROOMS) as Room[]).filter((r) => !MAIN.includes(r) && (r !== 'claude' || getKey(this.app))).map((r): [string, string, () => unknown] => [ROOMS[r][1], ROOMS[r][0], () => this.show(r)]),
      ['notebook-pen', 'Tagebuch', () => this.diary()],
      ['folder-input', 'Hefte sortieren', () => this.sort()],
      ['folder-plus', 'Fächer anlegen', () => this.setup()],
      ['archive', 'Alles sichern', () => this.backup()],
    ]
  }
}

class SideView extends ItemView {
  constructor(leaf: WorkspaceLeaf, private plugin: BrainPlugin) { super(leaf) }
  getViewType() { return VIEW_SIDE }
  getDisplayText() { return 'Brain' }
  getIcon() { return 'brain' }
  async onOpen() {
    const el = this.contentEl, p = this.plugin
    el.empty()
    el.addClass('brain-app', 'brain-side')
    const item = (icon: string, text: string, fn: () => unknown) => {
      const b = el.createEl('button')
      setIcon(b.createSpan(), icon)
      b.createSpan({ text })
      b.onclick = () => {
        void fn()
        p.closeSide()
      }
    }
    item('pencil', 'Mitschreiben', () => p.ink())
    item('file-plus', 'Datei hinzufügen', () => p.add())
    item('graduation-cap', 'Test eintragen', () => p.exam())
    item('brain-circuit', 'Kopf leeren', () => p.show('tag'))
    item('list-plus', 'Hausübung eintragen', () => new TaskModal(p.app, p, '').open())
    el.createDiv({ cls: 'brain-label', text: 'Räume' })
    for (const r of MAIN) item(ROOMS[r][1], ROOMS[r][0], () => p.show(r))
    el.createDiv({ cls: 'brain-label', text: 'Mehr' })
    for (const [icon, text, fn] of p.more()) item(icon, text, fn)
  }
}

class SetupModal extends Modal {
  constructor(private plugin: BrainPlugin) { super(plugin.app) }
  onOpen() {
    const p = this.plugin
    this.titleEl.setText('Fächer anlegen')
    this.contentEl.createEl('p', { text: 'Ein Fach pro Zeile. Jedes bekommt einen Ordner mit einer Übersichtsnotiz. Was es schon gibt, bleibt unverändert.' })
    const t = this.contentEl.createEl('textarea', { cls: 'brain-setup' })
    t.value = 'Deutsch\nEnglisch\nMathe\nPhysik\nDIC\nFSST\nHWE\nKSN\nMTRS\nLabor\nWerkstätte\nGeografie\nGeschichte'
    new Setting(this.contentEl).setName('Brains Farben für ganz Obsidian').setDesc('Hell am Tag, dunkel in der Nacht.')
      .addToggle((x) => x.setValue(p.settings.look).onChange((v) => { p.settings.look = v }))
    new Setting(this.contentEl).addButton((b) => b.setButtonText('Anlegen').setCta().onClick(async () => {
      b.setDisabled(true)
      applyLight(p)
      await p.saveSettings()
      const { vault } = p.app
      let n = 0
      for (const raw of t.value.split('\n')) {
        const name = cleanName(raw)
        if (!name) continue
        await ensureFolder(p.app, name)
        const path = `${name}/${name}.md`
        if (vault.getAbstractFileByPath(path)) continue
        await vault.create(path, `# ${name}\n\n## Themen\n\n\n## Lernkarten\n\n`)
        n++
      }
      this.close()
      new Notice(n === 1 ? 'Ein Fach angelegt.' : `${n} Fächer angelegt.`)
    }))
  }
  onClose() { this.contentEl.empty() }
}

class BrainSettings extends PluginSettingTab {
  constructor(private brain: BrainPlugin) { super(brain.app, brain) }
  display() {
    const { containerEl: el, brain: p } = this
    const s = p.settings
    el.empty()
    new Setting(el).setName('Stundenplan').setDesc('Eine Stunde pro Zeile, das Fach heißt wie sein Ordner. Zum Beispiel: Mo 08:00-08:50 Mathe')
      .addTextArea((t) => { t.inputEl.addClass('brain-plan'); t.setValue(s.plan).onChange(async (v) => { s.plan = v; await p.saveSettings() }) })
    new Setting(el).setName('Licht').setDesc('Mit der Sonne: Der Ort kommt aus der Zeitzone des iPads. Die Lampe oben rechts schaltet jederzeit um.')
      .addDropdown((d) => { for (const k of Object.keys(LIGHTS) as Mode[]) d.addOption(k, LIGHTS[k][0]); d.setValue(s.light.mode).onChange((v) => setMode(p, v as Mode)) })
    new Setting(el).setName('Brains Farben für ganz Obsidian').setDesc('Sonst sehen nur Brains eigene Seiten so aus.')
      .addToggle((t) => t.setValue(s.look).onChange(async (v) => { s.look = v; applyLight(p); await p.saveSettings() }))
    new Setting(el).setName('Zentrale beim Start öffnen').addToggle((t) => t.setValue(s.startup).onChange(async (v) => { s.startup = v; await p.saveSettings() }))
    new Setting(el).setName('Update einspielen').setDesc(`Du hast Brain ${p.manifest.version}. Neue Versionen kommen als Datei „Brain-Update". Notizen und Einstellungen bleiben.`)
      .addButton((b) => b.setButtonText('Datei wählen').onClick(() => chooseFiles(el, '.json,application/json', ([f]) => void p.update(f), false)))
    new Setting(el).setName('Claude in Brain').setDesc('Kostet extra und ist aus. Erst mit einem Schlüssel taucht Claude unter „Mehr" auf.').setHeading()
    new Setting(el).setName('Claude-API-Schlüssel')
      .setDesc('Von platform.claude.com. Bleibt nur auf diesem Gerät. Wird nach Verbrauch abgerechnet, getrennt vom Claude-Abo.')
      .addText((t) => { t.inputEl.type = 'password'; t.setPlaceholder('sk-ant-…').setValue(getKey(this.app)).onChange((v) => setKey(this.app, v.trim())) })
    new Setting(el).setName('Modell').addDropdown((d) => {
      for (const [id, m] of Object.entries(MODELS)) d.addOption(id, m.label)
      d.setValue(s.model).onChange(async (v) => { s.model = v; await p.saveSettings() })
    })
    const used = s.usage.month === iso().slice(0, 7) ? s.usage.usd : 0
    new Setting(el).setName('Monatslimit in Dollar').setDesc(`Diesen Monat ungefähr ${used.toFixed(2)} $ verbraucht. Beim Limit stoppt Claude.`)
      .addText((t) => t.setValue(String(s.budget)).onChange(async (v) => { const n = Number(v.replace(',', '.')); if (n >= 0 && v.trim()) { s.budget = n; await p.saveSettings() } }))
  }
}
