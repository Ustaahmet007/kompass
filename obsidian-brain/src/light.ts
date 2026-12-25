import { Menu } from 'obsidian'
import type BrainPlugin from './main'

/** Day, dusk or night: with the sun, like the iPad, or always the same. */
export const LIGHTS = { sonne: ['Mit der Sonne', 'sunrise'], ipad: ['Wie das iPad', 'tablet'], tag: ['Immer Tag', 'sun'], abend: ['Immer Abendrot', 'sunset'], nacht: ['Immer Nacht', 'moon'] } as const
export type Mode = keyof typeof LIGHTS
/** `hand`: someone switched the lamp. That counts until the light would have changed by itself. */
export interface Light { mode: Mode; hand: { phase: Phase; auto: Phase } | null }
export type Phase = 'tag' | 'abend' | 'nacht'
/** What a tap on the lamp leads to. */
const NEXT: Record<Phase, Phase> = { tag: 'abend', abend: 'nacht', nacht: 'tag' }
export const lightDefaults = (): Light => ({ mode: 'sonne', hand: null })

/** What is drawn on a canvas asks here. */
export const light: { night: boolean; phase: Phase } = { night: true, phase: 'nacht' }

/** Roughly where someone is, taken from the time zone. The iPad changes it on a journey, and nobody has to be asked for the place. */
const PLACES: Record<string, [number, number]> = {
  Vienna: [47.6, 13.5], Berlin: [51, 10.5], Zurich: [47, 8.3], Vaduz: [47.1, 9.5], Istanbul: [39, 33], Belgrade: [44.3, 20.8], Budapest: [47.2, 19.4], Sofia: [42.7, 25.2], Bucharest: [45.8, 25],
  Zagreb: [45.5, 16], Ljubljana: [46.1, 14.8], Sarajevo: [44, 18], Skopje: [41.6, 21.7], Tirane: [41.1, 20], Athens: [39, 22], Rome: [42.8, 12.6], Paris: [46.7, 2.5], Madrid: [40, -3.7], London: [52.5, -1.5],
  Amsterdam: [52.2, 5.3], Brussels: [50.6, 4.6], Prague: [49.8, 15.5], Warsaw: [52, 19.4], Bratislava: [48.7, 19.5],
}
export function place(zone = Intl.DateTimeFormat().resolvedOptions().timeZone, offset = -new Date().getTimezoneOffset()): [number, number] {
  return PLACES[zone?.split('/').pop() ?? ''] ?? [42, offset / 4]
}
/** Sunrise and sunset of a day, accurate to a few minutes. */
export function sun(d: Date, [lat, lon]: [number, number]): [number, number] {
  const day = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()), n = (day - Date.UTC(d.getFullYear(), 0, 0)) / 864e5, rad = Math.PI / 180
  const b = (2 * Math.PI * (n - 81)) / 364, eq = 9.87 * Math.sin(2 * b) - 7.53 * Math.cos(b) - 1.5 * Math.sin(b)
  const tilt = -23.44 * Math.cos(((2 * Math.PI) / 365) * (n + 10)) * rad
  const half = Math.acos(Math.max(-1, Math.min(1, (Math.cos(90.833 * rad) - Math.sin(lat * rad) * Math.sin(tilt)) / (Math.cos(lat * rad) * Math.cos(tilt))))) / rad
  const noon = 720 - 4 * lon - eq
  return [day + (noon - 4 * half) * 6e4, day + (noon + 4 * half) * 6e4]
}
const dark = () => window.matchMedia('(prefers-color-scheme: dark)').matches
const MINUTE = 6e4
/** What it would be if nobody had touched the lamp. The sky is red around sunrise and sunset. */
function auto(mode: Mode): Phase {
  if (mode === 'ipad') return dark() ? 'nacht' : 'tag'
  if (mode !== 'sonne') return mode
  const t = Date.now(), [up, down] = sun(new Date(), place())
  if (t < up - 25 * MINUTE || t > down + 30 * MINUTE) return 'nacht'
  return t < up + 25 * MINUTE || t > down - 40 * MINUTE ? 'abend' : 'tag'
}

/** Puts the right light on everything. Called every minute, so it only does something when it changes. */
export function applyLight(plugin: BrainPlugin, watched = false) {
  const { light: l, look } = plugin.settings, a = auto(l.mode)
  // Older versions only knew day and night.
  if (l.hand && !l.hand.phase) l.hand = null
  if (l.hand && l.hand.auto !== a) {
    // Dusk alone doesn't end what someone chose, the day or night after it does.
    if (a === 'abend' && l.mode === 'sonne') l.hand.auto = a; else l.hand = null
    void plugin.saveSettings()
  }
  const phase = l.hand?.phase ?? a, { classList } = document.body, fresh = !classList.contains('brain-tag') && !classList.contains('brain-nacht'), was = light.phase
  const put = () => {
    const night = phase !== 'tag'
    light.phase = phase
    light.night = night
    classList.toggle('brain-nacht', night)
    classList.toggle('brain-abend', phase === 'abend')
    classList.toggle('brain-tag', !night)
    classList.toggle('brain-look', plugin.settings.look)
    // Not in the public types, but it is what the switch under Settings, Appearance calls.
    if (look && classList.contains('theme-dark') !== night) (plugin.app as { changeTheme?(t: string): void }).changeTheme?.(night ? 'obsidian' : 'moonstone')
    if (was !== phase || fresh) window.dispatchEvent(new Event('brain-light'))
  }
  if (fresh || was === phase) return void (playing || put())
  // By itself it only plays where nobody is in the middle of something.
  if (watched || document.querySelector('.workspace-leaf.mod-active .brain-page.home')) sky(was, phase, put); else put()
}

/** Above and at the horizon, and how high the sun or the moon is, from 0 to 1. */
const HEAVEN: Record<Phase, { sky: string; sun: number; moon: number }> = {
  tag: { sky: 'linear-gradient(#a9cbd0, #dfe8d6 70%, #f4ecd2)', sun: 0.82, moon: -0.3 },
  abend: { sky: 'linear-gradient(#3f3158, #86486c 38%, #d9745a 70%, #f6b76a)', sun: 0.2, moon: -0.3 },
  nacht: { sky: 'linear-gradient(#10161a, #1b2430 55%, #2b3440)', sun: -0.3, moon: 0.72 },
}
let playing = false
/** The sun goes down or comes up over the whole screen, and the room behind it has the new light. */
function sky(from: Phase, to: Phase, put: () => void) {
  if (playing) return
  if (document.hidden || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return put()
  playing = true
  const el = document.body.createDiv('brain-dusk'), a = HEAVEN[from], b = HEAVEN[to]
  const glide = (e: HTMLElement, frames: Keyframe[], duration: number, delay = 0) => e.animate(frames, { duration, delay, easing: 'cubic-bezier(.45,.05,.35,1)', fill: 'both' })
  el.createDiv('air').style.background = a.sky
  const next = el.createDiv('air')
  next.style.background = b.sky
  glide(next, [{ opacity: 0 }, { opacity: 1 }], 1300, 250)
  const high = (x: number) => ({ transform: `translateY(${(1 - x) * 100}vh)` })
  for (const k of ['sun', 'moon'] as const) if (a[k] > 0 || b[k] > 0) glide(el.createDiv(`way ${k}`), [high(a[k]), high(b[k])], 1700, 100)
  el.createDiv('land')
  glide(el, [{ opacity: 0 }, { opacity: 1 }], 380)
  window.setTimeout(put, 1250)
  window.setTimeout(() => { glide(el, [{ opacity: 1 }, { opacity: 0 }], 900) }, 1750)
  window.setTimeout(() => { playing = false; el.remove() }, 2680)
}
export function setMode(plugin: BrainPlugin, mode: Mode) {
  if (playing) return
  plugin.settings.light = { mode, hand: null }
  applyLight(plugin, true)
  void plugin.saveSettings()
}

const LAMP = `<svg viewBox="0 0 56 62" aria-hidden="true"><path class="wire" d="M28 0v13"/><path class="cap" d="M24 12h8v5h-8z"/><path class="bulb" d="M20 36a8 8 0 0 0 16 0z"/><path class="shade" d="M22.5 16.500h11c8 2.500 13.500 9.500 14.500 19.500h-40c1-10 6.500-17 14.500-19.500z"/><g class="pull"><path class="wire" d="M42 36v13"/><circle cx="42" cy="51.500" r="2.800"/></g></svg>`

/** The light in the room, and the lamp that switches it. A long press asks what it should follow. */
export function lamp(host: HTMLElement, plugin: BrainPlugin) {
  host.createDiv('brain-air').createDiv('wall').createDiv('sun')
  const b = host.createDiv('brain-air top').createEl('button', { cls: 'brain-lamp', attr: { 'aria-label': 'Licht: Tag, Abendrot oder Nacht' } })
  b.append(new DOMParser().parseFromString(LAMP.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" '), 'image/svg+xml').documentElement)
  let timer = 0, long = false
  const ask = () => {
    const m = new Menu(), r = b.getBoundingClientRect()
    for (const k of Object.keys(LIGHTS) as Mode[]) m.addItem((i) => i.setTitle(LIGHTS[k][0]).setIcon(LIGHTS[k][1]).setChecked(plugin.settings.light.mode === k).onClick(() => setMode(plugin, k)))
    m.showAtPosition({ x: r.left, y: r.bottom })
  }
  // The menu waits for the finger to lift. Letting go would close it again.
  b.onpointerdown = () => { long = false; timer = window.setTimeout(() => { long = true; b.addClass('held') }, 420) }
  b.onpointerup = () => { window.clearTimeout(timer); b.removeClass('held'); if (long) window.setTimeout(ask, 60) }
  b.onpointerleave = b.onpointercancel = () => { window.clearTimeout(timer); b.removeClass('held') }
  b.oncontextmenu = (e) => { e.preventDefault() }
  b.onclick = () => {
    if (long || playing) return
    const l = plugin.settings.light, phase = NEXT[light.phase], a = auto(l.mode)
    l.hand = phase === a ? null : { phase, auto: a }
    applyLight(plugin, true)
    void plugin.saveSettings()
  }
}

const mix = (a: number[], b: number[], t: number) => `rgb(${a.map((x, i) => Math.round(x + (b[i] - x) * t)).join()})`
const SKY: [number, number[], number[]][] = [ // how high the sun is, colour above, colour at the horizon
  [-0.35, [24, 34, 46], [52, 62, 72]], [-0.05, [74, 84, 112], [226, 158, 122]], [0.15, [148, 178, 190], [246, 214, 164]], [0.5, [146, 190, 200], [222, 232, 216]], [1.1, [140, 188, 204], [214, 230, 222]],
]
/** The view out of the window at this hour. The plant on the sill grows with what was done today. */
export function porthole(host: HTMLElement, now = new Date()) {
  const [up, down] = sun(now, place()), t = now.getTime(), day = t > up && t < down, k = (t - up) / (down - up)
  const high = day ? Math.sin(Math.PI * k) : -Math.min(up - t > 0 ? up - t : t - down, 4 * 36e5) / (4 * 36e5)
  let i = 0
  while (i < SKY.length - 2 && SKY[i + 1][0] < high) i++
  const [h0, a0, b0] = SKY[i], [h1, a1, b1] = SKY[i + 1], f = Math.max(0, Math.min(1, (high - h0) / (h1 - h0)))
  const x = day ? 16 + 68 * k : 66, y = day ? 62 - 42 * high : 27, id = `s${Math.random().toString(36).slice(2, 8)}`, low = Math.max(0, Math.min(1, (high + 0.35) / 0.7))
  const stars = high < -0.15 ? [[24, 30], [38, 20], [48, 34], [82, 42], [31, 46], [57, 16]].map(([a, b]) => `<circle cx="${a}" cy="${b}" r=".9" fill="#f6ecd2"/>`).join('') : ''
  const body = day ? `<circle cx="${x}" cy="${y}" r="12" fill="#fbe3a4" opacity=".35"/><circle cx="${x}" cy="${y}" r="7" fill="#f7d27c"/>` : `<circle cx="${x}" cy="${y}" r="6.500" fill="#f4ead0"/><circle cx="${x + 3}" cy="${y - 2}" r="5.800" fill="${mix(a0, a1, f)}"/>`
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" class="view" aria-hidden="true"><defs><linearGradient id="${id}" x2="0" y2="1"><stop stop-color="${mix(a0, a1, f)}"/><stop offset=".72" stop-color="${mix(b0, b1, f)}"/></linearGradient><clipPath id="${id}c"><circle cx="50" cy="50" r="50"/></clipPath></defs><g clip-path="url(#${id}c)"><path fill="url(#${id})" d="M0 0h100v100H0z"/>${stars}${body}<path fill="${mix([44, 58, 62], [138, 168, 148], low)}" d="M0 66 20 50l14 9 20-18 19 16 12-7 15 12v40H0z"/><path fill="${mix([32, 44, 42], [98, 134, 104], low)}" d="M0 72c18-9 36-6 52-1s32 3 48-4v35H0z"/><path class="frame" d="M50 0v84M0 44h100"/><path class="sill" d="M0 83h100v17H0z"/><g class="plant"></g><path fill="#b8694a" d="M58 72h20l-2.600 13H60.600z"/><path fill="#cb7d5b" d="M56.500 69.500h23v4h-23z"/></g></svg>`
  const el = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement
  host.prepend(el)
  const plant = el.querySelector('.plant')!
  return (p: number) => {
    const tall = 9 + p * 0.27, n = 2 + Math.floor(p / 17), leaves: string[] = []
    for (let j = 0; j < n; j++) {
      const at = 70 - tall * ((j + 1.2) / (n + 0.4)), s = j % 2 ? 1 : -1, len = 9.5 - j * 0.55
      leaves.push(`<path fill="${j % 3 ? '#4f7f58' : '#669867'}" d="M68 ${at}q${s * len * 0.4} ${-len * 0.75} ${s * len} ${-len * 0.35}q${-s * len * 0.35} ${len * 0.6} ${-s * len} ${len * 0.35}z"/>`)
    }
    const top = 70 - tall, bloom = p >= 100 ? [0, 72, 144, 216, 288].map((a) => `<ellipse cx="68" cy="${top - 3.6}" rx="2.300" ry="3.600" fill="#f0c4b0" transform="rotate(${a} 68 ${top})"/>`).join('') + `<circle cx="68" cy="${top}" r="2" fill="#e2a03f"/>` : ''
    const doc = new DOMParser().parseFromString(`<svg xmlns="http://www.w3.org/2000/svg"><path d="M68 71V${top}" stroke="#46704e" stroke-width="1.600" fill="none"/>${leaves.join('')}${bloom}</svg>`, 'image/svg+xml')
    plant.replaceChildren(...Array.from(doc.documentElement.childNodes))
  }
}
