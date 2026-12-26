// The sounds of the café. Nothing is played from a file: rain, fire, cups and voices are made here, so they work offline.
import { Modal, setIcon } from 'obsidian'
import type BrainPlugin from './main'

export const SOUNDS = { regen: ['Regen', 'cloud-rain'], feuer: ['Kaminfeuer', 'flame'], tassen: ['Tassen', 'coffee'], stimmen: ['Stimmen', 'users'] } as const
type Sound = keyof typeof SOUNDS
/** How loud each sound is, from 0 to 100, and after how many minutes it ends. 0 means never. */
export interface Klang { vol: Record<Sound, number>; min: number }
export const klangDefaults = (): Klang => ({ vol: { regen: 60, feuer: 45, tassen: 20, stimmen: 0 }, min: 25 })

const some = (a: number, b: number) => a + Math.random() * (b - a)

class Player {
  private ctx: AudioContext | null = null
  private out!: GainNode
  private gains = {} as Record<Sound, GainNode>
  private hiss!: AudioBuffer
  private timer = 0
  private next = {} as Record<string, number>
  private voices: GainNode[] = []
  end = 0
  /** For tests: what is really coming out. */
  meter: AnalyserNode | null = null
  onchange: (() => void) | null = null
  get on() { return !!this.ctx }

  start(k: Klang) {
    if (this.ctx) return
    const c = this.ctx = new AudioContext()
    void c.resume()
    this.end = k.min ? Date.now() + k.min * 6e4 : 0
    this.out = c.createGain()
    this.out.gain.setValueAtTime(0, c.currentTime)
    this.out.gain.linearRampToValueAtTime(0.9, c.currentTime + 1.5)
    this.meter = c.createAnalyser()
    this.out.connect(this.meter).connect(c.destination)
    for (const s of Object.keys(SOUNDS) as Sound[]) { const g = this.gains[s] = c.createGain(); g.gain.value = (k.vol[s] / 100) ** 1.6; g.connect(this.out) }
    // Five seconds of noise whose end runs into its beginning, white in the first channel, deep like a rumble in the second.
    const n = 5 * c.sampleRate, over = c.sampleRate >> 1, b = this.hiss = c.createBuffer(2, n, c.sampleRate)
    for (const ch of [0, 1]) {
      const raw = new Float32Array(n + over), d = b.getChannelData(ch)
      let last = 0
      for (let i = 0; i < raw.length; i++) { const w = Math.random() * 2 - 1; raw[i] = ch ? (last = (last + 0.02 * w) / 1.02) * 3.5 : w }
      for (let i = 0; i < n; i++) d[i] = i < over ? raw[i] * Math.sqrt(i / over) + raw[n + i] * Math.sqrt(1 - i / over) : raw[i]
    }
    // Rain: a soft hiss, a duller patter below it, and single drops.
    this.noise(0, [['highpass', 900, 0.5], ['lowpass', 6500, 0.4]], 0.05, this.gains.regen)
    this.noise(0, [['bandpass', 480, 0.6]], 0.07, this.gains.regen)
    // Fire: the draught in the chimney. The crackling comes on top.
    this.noise(1, [['lowpass', 260, 0.4]], 0.5, this.gains.feuer)
    // Voices from the other tables, too far away to understand: noise in the pitch of vowels that rises and falls like syllables.
    this.voices = [310, 420, 560, 690].map((f) => { const g = c.createGain(); g.gain.value = 0; g.connect(this.gains.stimmen); this.noise(0, [['bandpass', f, 5], ['lowpass', 1100, 0.5]], 0.9, g); return g })
    this.next = {}
    this.timer = window.setInterval(() => this.tick(), 200)
    this.tick()
    this.onchange?.()
  }
  private noise(channel: number, filters: [BiquadFilterType, number, number][], level: number, to: AudioNode) {
    const c = this.ctx!, s = c.createBufferSource(), pick = c.createChannelSplitter(2), g = c.createGain()
    s.buffer = this.hiss
    s.loop = true
    s.playbackRate.value = some(0.94, 1.06)
    s.connect(pick)
    let at: AudioNode = g
    g.gain.value = level
    pick.connect(g, channel)
    for (const [type, f, q] of filters) { const x = c.createBiquadFilter(); x.type = type; x.frequency.value = f; x.Q.value = q; at.connect(x); at = x }
    at.connect(to)
    s.start(0, some(0, 4))
  }
  /** A short burst of noise: a drop on the window sill, or a spark. */
  private burst(t: number, f: number, q: number, loud: number, len: number, to: AudioNode) {
    const c = this.ctx!, s = c.createBufferSource(), x = c.createBiquadFilter(), g = c.createGain()
    s.buffer = this.hiss
    x.type = 'bandpass'
    x.frequency.value = f
    x.Q.value = q
    g.gain.setValueAtTime(loud, t)
    g.gain.exponentialRampToValueAtTime(0.0001, t + len)
    s.connect(x).connect(g).connect(to)
    s.start(t, some(0, 4), len + 0.02)
  }
  /** Porcelain: a few high tones that don't quite fit together and fade at once. */
  private clink(t: number, loud: number) {
    const c = this.ctx!, base = some(1900, 2700)
    for (const [m, a, l] of [[1, 1, 0.24], [1.52, 0.6, 0.17], [2.41, 0.4, 0.1], [3.3, 0.2, 0.06]]) {
      const o = c.createOscillator(), g = c.createGain()
      o.frequency.value = base * m
      g.gain.setValueAtTime(0.0001, t)
      g.gain.exponentialRampToValueAtTime(loud * a, t + 0.003)
      g.gain.exponentialRampToValueAtTime(0.0001, t + l)
      o.connect(g).connect(this.gains.tassen)
      o.start(t)
      o.stop(t + l + 0.02)
    }
    this.burst(t, 3200, 1, loud * 0.8, 0.02, this.gains.tassen)
  }
  /** Plans the next half second. */
  private tick() {
    const c = this.ctx
    if (!c) return
    if (this.end && Date.now() >= this.end) return this.stop()
    // Coming back from another app the iPad has paused it.
    if (c.state !== 'running' && document.visibilityState === 'visible') void c.resume()
    const due = (what: string, wait: () => number, fn: (t: number) => void) => {
      let t = Math.max(this.next[what] ?? c.currentTime + wait(), c.currentTime)
      for (let i = 0; t < c.currentTime + 0.5 && i < 40; i++) { fn(t); t += wait() }
      this.next[what] = t
    }
    due('drop', () => some(0.03, 0.22), (t) => this.burst(t, some(1200, 3800), 6, some(0.03, 0.16), some(0.015, 0.05), this.gains.regen))
    due('spark', () => (Math.random() < 0.6 ? some(0.02, 0.14) : some(0.3, 1.3)), (t) => this.burst(t, some(900, 4200), 2, some(0.05, 0.5) ** 1.5, some(0.006, 0.03), this.gains.feuer))
    due('pop', () => some(2.5, 9), (t) => this.burst(t, some(350, 800), 1.5, some(0.5, 0.9), some(0.04, 0.09), this.gains.feuer))
    due('cup', () => some(2.5, 9), (t) => { this.clink(t, some(0.05, 0.16)); if (Math.random() < 0.45) this.clink(t + some(0.09, 0.3), some(0.03, 0.1)) })
    this.voices.forEach((g, i) => due(`voice${i}`, () => (Math.random() < 0.12 ? some(0.7, 2.6) : some(0.11, 0.26)), (t) => {
      g.gain.setTargetAtTime(some(0.12, 0.5), t, 0.03)
      g.gain.setTargetAtTime(0.015, t + some(0.07, 0.14), 0.05)
    }))
  }
  volume(s: Sound, v: number) { if (this.ctx) this.gains[s].gain.setTargetAtTime((v / 100) ** 1.6, this.ctx.currentTime, 0.08) }
  /** Someone chose another length while it plays. */
  until(min: number) { this.end = min ? Date.now() + min * 6e4 : 0 }
  stop() {
    const c = this.ctx
    if (!c) return
    this.ctx = this.meter = null
    window.clearInterval(this.timer)
    this.out.gain.setTargetAtTime(0, c.currentTime, 0.25)
    window.setTimeout(() => void c.close(), 1300)
    this.onchange?.()
  }
}
export const player = new Player()

export class KlangModal extends Modal {
  constructor(private plugin: BrainPlugin) { super(plugin.app) }
  onOpen() {
    const { contentEl: el, plugin } = this, k = plugin.settings.klang
    this.titleEl.setText('Klang im Café')
    el.addClass('brain-app', 'brain-modal', 'brain-klang')
    el.createDiv({ cls: 'brain-dim', text: 'Läuft auch ohne Internet und während du schreibst.' })
    for (const s of Object.keys(SOUNDS) as Sound[]) {
      const r = el.createEl('label')
      setIcon(r.createSpan(), SOUNDS[s][1])
      r.createSpan({ text: SOUNDS[s][0] })
      const i = r.createEl('input', { type: 'range', attr: { min: '0', max: '100', step: '5', 'aria-label': SOUNDS[s][0] } })
      i.value = String(k.vol[s])
      i.oninput = () => { k.vol[s] = Number(i.value); player.volume(s, k.vol[s]) }
      i.onchange = () => void plugin.saveSettings()
    }
    el.createDiv({ cls: 'brain-label', text: 'Hört auf nach' })
    const chips = el.createDiv('brain-chips left'), go = el.createEl('button', { cls: 'brain-btn main wide' })
    const show = () => {
      chips.empty()
      for (const m of [25, 50, 0]) chips.createEl('button', { cls: k.min === m ? 'main' : '', text: m ? `${m} Minuten` : 'gar nicht' }).onclick = () => { k.min = m; player.until(m); void plugin.saveSettings(); show() }
      go.setText(player.on ? 'Ausschalten' : 'Einschalten')
    }
    go.onclick = () => { if (player.on) player.stop(); else player.start(k); show() }
    player.onchange = show
    show()
  }
  onClose() { player.onchange = null; this.contentEl.empty() }
}
