// "Hinzufügen": something new from the iPad, into the right subject and there into the right notebook.
import { Modal, Notice, TFile, setIcon } from 'obsidian'
import { INK_EXT, chooseFiles, cleanName, ensureFolder, freePath, iso } from './data'
import { clock, notesFor, when } from './ask'
import { addTo, inkFrom, noteOn } from './ink'
import { lessonAt, nameFor, niceDay, subjectTiles, subjects, tint, topicOf } from './lessons'
import { slotsOn } from './week'
import type BrainPlugin from './main'

const isImage = (f: File) => f.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|heic|heif)$/i.test(f.name)
const isPdf = (f: File) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name)

async function store(plugin: BrainPlugin, dir: string, f: File) {
  const { app } = plugin, m = /^(.*?)\.([^.]+)$/.exec(f.name), ext = (m?.[2] ?? (isPdf(f) ? 'pdf' : f.type.split('/')[1] ?? 'bin')).toLowerCase()
  await ensureFolder(app, dir)
  return app.vault.createBinary(freePath(app, dir, cleanName(m?.[1] ?? f.name), ext), await f.arrayBuffer())
}
/** As files of their own. Photos become one handwritten note, as you can write on it and it shows up everywhere. */
export async function importFiles(plugin: BrainPlugin, subject: string, files: File[]): Promise<TFile[]> {
  const out: TFile[] = [], photos: TFile[] = []
  for (const f of files) {
    try {
      if (isImage(f)) photos.push(await store(plugin, `${subject ? `${subject}/` : ''}Anhänge`, f))
      else out.push(await store(plugin, subject, f))
    } catch (e) {
      console.error('Brain', e)
      new Notice(`„${f.name}" konnte nicht gespeichert werden.`)
    }
  }
  if (photos.length) {
    const path = freePath(plugin.app, subject, nameFor(iso(), subject, 'Foto'), INK_EXT)
    const note = await inkFrom(plugin, path, photos)
    if (note) out.push(note)
  }
  return out
}

export class AddModal extends Modal {
  constructor(private plugin: BrainPlugin) { super(plugin.app) }
  onOpen() {
    this.contentEl.addClass('brain-app', 'brain-modal')
    this.modalEl.addClass('brain-sheet')
    this.subject()
  }
  onClose() { this.contentEl.empty() }

  private subject() {
    const { app, plugin } = this, el = this.contentEl, all = subjects(app)
    el.empty()
    if (!all.length) return this.place('')
    const slot = lessonAt(slotsOn(plugin, new Date())), now = all.find((s) => s.toLowerCase() === slot?.subject.toLowerCase())
    this.titleEl.setText(now ? `Ist das für ${now}?` : 'Für welches Fach?')
    subjectTiles(el, plugin, now ? { subject: now, title: `Ja, für ${now}`, why: `laut Stundenplan bis ${clock(slot!.to)}` } : null, 'Nein, für ein anderes Fach', (s) => this.place(s))
  }

  private place(subject: string) {
    const { app } = this, el = this.contentEl
    el.empty()
    this.titleEl.setText(subject ? `Wohin in ${subject}?` : 'Was möchtest du hinzufügen?')
    if (subjects(app).length) {
      const back = el.createEl('button', 'brain-back')
      setIcon(back.createSpan(), 'chevron-left')
      back.createSpan({ text: 'Anderes Fach' })
      back.onclick = () => this.subject()
    }
    const list = tint(app, el.createDiv('brain-places'), subject)
    const row = (icon: string, name: string, sub: string, fn: () => void, cls = '') => {
      const b = list.createEl('button', `brain-place ${cls}`)
      setIcon(b.createSpan('brain-badge'), icon)
      const t = b.createDiv('text')
      t.createEl('b', { text: name })
      t.createEl('small', { text: sub })
      setIcon(b.createSpan('go'), cls ? 'plus' : 'chevron-right')
      b.onclick = fn
    }
    row('file-plus', 'Als eigene Datei', 'PDF, Foto oder andere Datei', () => chooseFiles(el, '', (files) => void this.own(subject, files)), 'new')
    if (!subject) return
    const ink = notesFor(app, subject).filter((f) => f.extension === INK_EXT), names = new Set(ink.map((f) => topicOf(f)))
    // A PDF that was already written on is there as a note, under the same name.
    const pdfs = notesFor(app, subject).filter((f) => f.extension === 'pdf' && !f.path.includes('/Anhänge/') && !names.has(f.basename) && !names.has(f.basename.replace(`${subject} `, '')))
    const label = (f: TFile) => (f.extension === 'pdf' ? f.basename : topicOf(f) || 'Mitschrift')
    /** Lesson notes first, then homework, then the rest. */
    const kind = (f: TFile) => { const n = f.extension === 'pdf' ? f.basename : topicOf(f); return /mitschrift/i.test(n) ? 0 : /haus(ü|ue)bung|(^|\s)hü(\s|$)/i.test(n) ? 1 : 2 }
    const books = [...pdfs, ...ink].sort((a, b) => kind(a) - kind(b) || when(b).localeCompare(when(a)))
    if (books.length) list.createDiv({ cls: 'brain-label', text: 'Oder hinten anhängen an' })
    for (const f of books) row(['notebook-pen', 'house', f.extension === 'pdf' ? 'file-text' : 'pencil'][kind(f)], label(f), f.extension === 'pdf' ? 'PDF, das Original bleibt gleich' : `Mitschrift vom ${niceDay(when(f))}`,
      () => chooseFiles(el, 'application/pdf,image/*', (files) => void this.append(subject, f, files)))
  }
  private async own(subject: string, files: File[]) {
    this.close()
    const got = await importFiles(this.plugin, subject, files)
    if (!got.length) return
    new Notice(`Hinzugefügt${subject ? ` in ${subject}` : ''}: ${got.map((f) => (f.extension === INK_EXT ? topicOf(f) || f.basename : f.basename)).join(', ')}`)
    if (['pdf', 'md', INK_EXT].includes(got[0].extension)) await this.plugin.openFile(got[0])
    else new Notice('Diese Art von Datei kann Brain nicht zeigen. Du findest sie im Dateiexplorer.', 8000)
  }
  private async append(subject: string, to: TFile, files: File[]) {
    this.close()
    const { plugin } = this, usable = files.filter((f) => isPdf(f) || isImage(f))
    if (usable.length < files.length) new Notice('Anhängen lassen sich nur PDFs und Bilder.')
    if (!usable.length) return
    try {
      const note = to.extension === 'pdf' ? await noteOn(plugin, to) : to
      if (!note) return
      const saved: TFile[] = []
      for (const f of usable) saved.push(await store(plugin, `${subject}/Anhänge`, f))
      const at = await addTo(plugin, note, saved)
      new Notice(`Angehängt an ${topicOf(note) || note.basename}, ab Seite ${at}.`)
      await plugin.openInk(note, at)
    } catch (e) {
      console.error('Brain', e)
      new Notice('Das Hinzufügen hat nicht geklappt. Das Heft ist unverändert.')
    }
  }
}
