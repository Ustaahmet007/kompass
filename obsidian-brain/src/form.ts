import { App, Modal, Notice, setIcon } from 'obsidian'
import { addTask, daysUntil, parseIso, relDays } from './data'
import { readPlan, subjects } from './lessons'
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
export function taskForm(host: HTMLElement, plugin: BrainPlugin, saved: () => void, subject = '', value = '', test = false) {
  const { app } = plugin, all = subjects(app), plan = readPlan(plugin.settings.plan)
  const read = (v: string) => understand(subject && !subjectIn(v, all) ? `${subject}: ${v}` : v, all, plan)
  const line = lineInput(host, test ? 'Physik Test am Freitag' : subject ? 'Nr. 5 bis morgen' : 'HÜ Mathe Nr. 5 bis morgen', 'plus', async (v) => {
    const s = read(v), due = date.value || null
    if (test && !due) return void new Notice('Wann ist der Test? Wähl noch den Tag aus.')
    await addTask(app, exam.checked && !/#\p{L}/u.test(s.text) ? `${s.text} #test` : s.text, due)
    new Notice(`Eingetragen: ${s.text}${due ? `, ${relDays(daysUntil(due))}` : ''}`)
    saved()
    await entered(plugin, exam.checked, due, s.text)
  }, value)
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
    if (!chosen) exam.checked = test || (!!line.value.trim() && s.exam)
    hint.setText(line.value.trim() ? [s.subject, date.value && `${parseIso(date.value).toLocaleDateString('de-AT', { weekday: 'long', day: 'numeric', month: 'long' })} (${relDays(daysUntil(date.value))})`].filter(Boolean).join(' · ') : '')
  }
  line.oninput = show
  date.onchange = () => { dated = !!date.value; show() }
  exam.onchange = () => { chosen = true }
  show()
  return line
}

export class TaskModal extends Modal {
  constructor(app: App, private plugin: BrainPlugin, private subject: string, private value = '', private test = false) { super(app) }
  onOpen() {
    this.titleEl.setText(this.test ? 'Testtermin' : this.subject ? `Hausübung oder Test in ${this.subject}` : 'Hausübung oder Test')
    this.contentEl.addClass('brain-app', 'brain-modal')
    const i = taskForm(this.contentEl, this.plugin, () => this.close(), this.subject, this.value, this.test)
    // What was typed already only needs a look and a tap.
    if (!this.value) window.setTimeout(() => i.focus(), 50)
  }
  onClose() { this.contentEl.empty() }
}
