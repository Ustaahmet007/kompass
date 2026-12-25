import { App, Modal, Notice, setIcon } from 'obsidian'
import { addDays, addTask, daysUntil, iso, parseIso, relDays } from './data'
import { badge, readPlan, subjects, tint } from './lessons'
import { entered } from './plan'
import { subjectIn, understand } from './when'
import type BrainPlugin from './main'

export function lineInput(host: HTMLElement, placeholder: string, icon: string, fn: (v: string) => void, value = '') {
  const f = host.createEl('form', 'brain-input')
  const i = f.createEl('input', { type: 'text', placeholder, value, attr: { 'aria-label': placeholder, enterkeyhint: 'go' } })
  const b = f.createEl('button', { type: 'submit', attr: { 'aria-label': 'Los' } })
  setIcon(b, icon)
  f.onsubmit = (e) => { e.preventDefault(); const v = i.value.trim(); if (v) { i.blur(); fn(v) } }
  return i
}

/** One line for homework and tests. Below it stands what Brain understood, before anything is saved. */
export function taskForm(host: HTMLElement, plugin: BrainPlugin, saved: () => void) {
  const { app } = plugin, all = subjects(app), plan = readPlan(plugin.settings.plan)
  const read = (v: string) => understand(v, all, plan)
  const line = lineInput(host, 'HÜ Mathe Nr. 5 bis morgen', 'plus', async (v) => {
    const s = read(v), due = date.value || null
    await addTask(app, exam.checked && !/#\p{L}/u.test(s.text) ? `${s.text} #test` : s.text, due)
    new Notice(`Eingetragen: ${s.text}${due ? `, ${relDays(daysUntil(due))}` : ''}`)
    saved()
    await entered(plugin, exam.checked, due, s.text)
  })
  const more = host.createDiv('brain-form')
  const l = more.createEl('label')
  l.appendText('Fällig am')
  const date = l.createEl('input', { type: 'date', cls: 'brain-date' })
  const kind = more.createEl('label')
  const exam = kind.createEl('input', { type: 'checkbox' })
  kind.appendText('Das ist ein Test')
  const hint = more.createDiv('brain-said')
  // What someone chose by hand stays.
  let dated = false, chosen = false
  const show = () => {
    const s = read(line.value)
    if (!dated) date.value = line.value.trim() ? s.due ?? '' : ''
    if (!chosen) exam.checked = !!line.value.trim() && s.exam
    hint.setText(line.value.trim() ? [s.subject, date.value && `${parseIso(date.value).toLocaleDateString('de-AT', { weekday: 'long', day: 'numeric', month: 'long' })} (${relDays(daysUntil(date.value))})`].filter(Boolean).join(' · ') : '')
  }
  line.oninput = show
  date.onchange = () => { dated = !!date.value; show() }
  exam.onchange = () => { chosen = true }
  show()
  return line
}

/** The same in a window of its own, with everything big enough to tap. */
export class TaskModal extends Modal {
  constructor(app: App, private plugin: BrainPlugin, private subject: string, private value = '', private test = false, /** The day it is meant for, if it was added there. */ private day: string | null = null) { super(app) }
  onOpen() {
    const { app, plugin, subject, contentEl: el } = this, all = subjects(app), plan = readPlan(plugin.settings.plan)
    this.modalEl.addClass('brain-sheet')
    el.addClass('brain-app', 'brain-modal')
    let picked = false, test: boolean | null = this.test || null, due: string | null = this.day
    const read = () => { const v = line.value; return understand(subject && !subjectIn(v, all) ? `${subject}: ${v}` : v, all, plan) }
    const line = lineInput(el, '', 'arrow-up', () => void save(), this.value)

    const kinds = el.createDiv('brain-switch')
    const kind = (icon: string, text: string, on: boolean) => {
      const b = kinds.createEl('button')
      setIcon(b.createSpan(), icon)
      b.createSpan({ text })
      b.onclick = () => { test = on; show() }
      return b
    }
    const homework = kind('list-checks', 'Aufgabe', false), exam = kind('graduation-cap', 'Test', true)

    const days = el.createDiv('brain-chips left')
    const date = createEl('input', { type: 'date', cls: 'brain-date', attr: { 'aria-label': 'Datum' } })
    date.onchange = () => { due = date.value || null; picked = !!due; show() }
    const card = el.createDiv('brain-said banner'), row = el.createDiv('brain-row end')
    row.createEl('button', { cls: 'brain-btn', text: 'Abbrechen' }).onclick = () => this.close()
    const go = row.createEl('button', { cls: 'brain-btn main' })
    go.onclick = () => void save()

    const state = () => { const s = read(), typed = !!line.value.trim(); return { ...s, typed, exam: test ?? (typed && s.exam), due: picked || !typed ? due : s.due ?? due } }
    const show = () => {
      const s = state(), about = s.subject ?? (subject || null)
      this.titleEl.setText(s.exam ? 'Testtermin' : 'Neue Aufgabe')
      line.placeholder = s.exam ? (subject ? 'Test am Freitag' : 'Physik Test am Freitag') : subject ? 'Nr. 5 bis morgen' : this.day ? 'HÜ Mathe Nr. 5 oder Oma anrufen' : 'HÜ Mathe Nr. 5 bis morgen'
      homework.toggleClass('on', !s.exam)
      exam.toggleClass('on', s.exam)
      date.value = s.due ?? ''
      days.empty()
      const lesson = about ? understand(`${about} nächste Stunde`, all, plan).due : null
      const day = (text: string, d: string) => { const b = days.createEl('button', { text, cls: d === s.due ? 'on' : '' }); b.onclick = () => { due = d; picked = true; show() } }
      const quick = new Map<string, string>([[iso(), 'Heute'], [iso(addDays(new Date(), 7)), 'In einer Woche'], [iso(addDays(new Date(), 1)), 'Morgen']])
      if (lesson) quick.set(lesson, `Nächste Stunde (${parseIso(lesson).toLocaleDateString('de-AT', { weekday: 'short' })})`)
      for (const [d, text] of [...quick].sort()) day(text, d)
      days.append(date)
      card.empty()
      card.toggleClass('empty', !s.typed)
      tint(app, card, about)
      badge(card, about ?? '', s.exam ? 'graduation-cap' : 'list-checks')
      const t = card.createDiv('text')
      t.createEl('b', { text: s.typed ? s.text : 'Schreib einfach, was ansteht.' })
      t.createEl('small', { text: !s.typed ? 'Fach und Datum erkennt Brain von selbst.' : [about, s.due ? parseIso(s.due).toLocaleDateString('de-AT', { weekday: 'long', day: 'numeric', month: 'long' }) : 'noch ohne Datum'].filter(Boolean).join(' · ') })
      if (s.due) card.createSpan({ cls: 'left', text: relDays(daysUntil(s.due)) })
      go.setText(s.exam ? 'Weiter zum Inhalt' : 'Eintragen')
      go.disabled = !s.typed || (s.exam && !s.due)
    }
    let busy = false
    const save = async () => {
      const s = state()
      if (busy || !s.typed) return
      if (s.exam && !s.due) return void new Notice('Wann ist der Test? Wähl noch den Tag aus.')
      busy = true
      // Added to a day, it stays on that day.
      if (this.day && !s.exam && s.due === this.day) plugin.settings.routine.tasks[`Aufgaben.md|${s.text}`] = this.day
      await addTask(app, s.exam && !/#\p{L}/u.test(s.text) ? `${s.text} #test` : s.text, s.due)
      new Notice(`Eingetragen: ${s.text}${s.due ? `, ${relDays(daysUntil(s.due))}` : ''}`)
      this.close()
      await entered(plugin, s.exam, s.due, s.text)
    }
    line.oninput = show
    show()
    // What was typed already only needs a look and a tap.
    if (!this.value) window.setTimeout(() => line.focus(), 50)
  }
  onClose() { this.contentEl.empty() }
}
