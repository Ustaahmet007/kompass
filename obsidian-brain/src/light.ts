import { Menu } from 'obsidian'
import type BrainPlugin from './main'

/** Day, dusk or night: with the sun, like the iPad, or always the same. */
export const LIGHTS = { sonne: ['Mit der Sonne', 'sunrise'], ipad: ['Wie das iPad', 'tablet'], tag: ['Immer Tag', 'sun'], abend: ['Immer Abendrot', 'sunset'], nacht: ['Immer Nacht', 'moon'] } as const
export type Mode = keyof typeof LIGHTS
export interface Light { mode: Mode }
export type Phase = 'tag' | 'abend' | 'nacht'
export const lightDefaults = (): Light => ({ mode: 'sonne' })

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
/** The light for this moment. The sky is red around sunrise and sunset. */
function auto(mode: Mode): Phase {
  if (mode === 'ipad') return dark() ? 'nacht' : 'tag'
  if (mode !== 'sonne') return mode
  const t = Date.now(), [up, down] = sun(new Date(), place())
  if (t < up - 25 * MINUTE || t > down + 30 * MINUTE) return 'nacht'
  return t < up + 25 * MINUTE || t > down - 40 * MINUTE ? 'abend' : 'tag'
}

let mode: Mode = 'sonne', fading = 0
/** Puts the right light on everything. Called every half minute, so it only does something when it changes. */
export function applyLight(plugin: BrainPlugin) {
  const { look } = plugin.settings, phase = auto(mode = plugin.settings.light.mode), { classList } = document.body
  const fresh = !classList.contains('brain-tag') && !classList.contains('brain-nacht'), was = light.phase, night = phase !== 'tag'
  // The colours of the room change slowly, unless someone is writing.
  if (!fresh && was !== phase && document.querySelector('.workspace-leaf.mod-active .brain-page')) {
    classList.add('brain-fade')
    window.clearTimeout(fading)
    fading = window.setTimeout(() => classList.remove('brain-fade'), 6000)
  }
  light.phase = phase
  light.night = night
  classList.toggle('brain-nacht', night)
  classList.toggle('brain-abend', phase === 'abend')
  classList.toggle('brain-tag', !night)
  classList.toggle('brain-look', look)
  // Not in the public types, but it is what the switch under Settings, Appearance calls.
  if (look && classList.contains('theme-dark') !== night) (plugin.app as { changeTheme?(t: string): void }).changeTheme?.(night ? 'obsidian' : 'moonstone')
  if (was !== phase || fresh) window.dispatchEvent(new Event('brain-light'))
}
export function setMode(plugin: BrainPlugin, to: Mode) {
  plugin.settings.light = { mode: to }
  applyLight(plugin)
  void plugin.saveSettings()
}

const LAMP = `<svg viewBox="0 0 56 62" aria-hidden="true"><path class="wire" d="M28 0v13"/><path class="cap" d="M24 12h8v5h-8z"/><path class="bulb" d="M20 36a8 8 0 0 0 16 0z"/><path class="shade" d="M22.5 16.500h11c8 2.500 13.500 9.500 14.500 19.500h-40c1-10 6.500-17 14.500-19.500z"/></svg>`

/** The light in the room, and the lamp that asks what the light should follow. */
export function lamp(host: HTMLElement, plugin: BrainPlugin) {
  host.createDiv('brain-air').createDiv('wall').createDiv('sun')
  const b = host.createDiv('brain-air top').createEl('button', { cls: 'brain-lamp', attr: { 'aria-label': 'Licht' } })
  b.append(new DOMParser().parseFromString(LAMP.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" '), 'image/svg+xml').documentElement)
  b.onclick = () => {
    const m = new Menu(), r = b.getBoundingClientRect()
    for (const k of Object.keys(LIGHTS) as Mode[]) m.addItem((i) => i.setTitle(LIGHTS[k][0]).setIcon(LIGHTS[k][1]).setChecked(plugin.settings.light.mode === k).onClick(() => setMode(plugin, k)))
    m.showAtPosition({ x: r.left, y: r.bottom })
  }
}

const mix = (a: number[], b: number[], t: number) => `rgb(${a.map((x, i) => Math.round(x + (b[i] - x) * t)).join()})`
const SKY: [number, number[], number[]][] = [ // how high the sun is, colour above, colour at the horizon
  [-0.35, [22, 30, 48], [48, 56, 78]], [-0.12, [50, 46, 88], [170, 92, 112]], [0, [98, 74, 122], [238, 134, 94]], [0.15, [142, 140, 176], [249, 194, 134]], [0.38, [146, 186, 202], [240, 224, 188]], [1.1, [140, 188, 204], [218, 232, 222]],
]
const HOUR = 36e5
/** What the sky looks like right now, or always the same if someone chose that: `high` is the height of the sun, `k` how far the day is. */
export function heaven(now = new Date()) {
  const [up, down] = sun(now, place()), t = now.getTime(), day = t > up && t < down
  let k = Math.max(0, Math.min(1, (t - up) / (down - up))), high = day ? Math.sin(Math.PI * k) : -Math.min(t < up ? up - t : t - down, 4 * HOUR) / (4 * HOUR)
  if (mode !== 'sonne') [k, high] = light.phase === 'tag' ? [0.4, 0.95] : light.phase === 'abend' ? [0.93, 0.1] : [1, -1]
  let i = 0
  while (i < SKY.length - 2 && SKY[i + 1][0] < high) i++
  const [h0, a0, b0] = SKY[i], [h1, a1, b1] = SKY[i + 1], f = Math.max(0, Math.min(1, (high - h0) / (h1 - h0))), low = Math.max(0, Math.min(1, (high + 0.35) / 0.7))
  return { k, high, day: high > 0, top: mix(a0, a1, f), low: mix(b0, b1, f), far: mix([44, 54, 66], [138, 168, 148], low), near: mix([32, 42, 44], [98, 134, 104], low), stars: Math.max(0, Math.min(1, (-0.06 - high) / 0.14)) }
}
/** The view out of the window at this hour. The plant on the sill grows with what was done today. */
export function porthole(host: HTMLElement) {
  const { k, high, day, top, low, far, near, stars: s } = heaven(), x = day ? 16 + 68 * k : 66, y = day ? 62 - 42 * high : 27, id = `s${Math.random().toString(36).slice(2, 8)}`
  const stars = s > 0.4 ? [[24, 30], [38, 20], [48, 34], [82, 42], [31, 46], [57, 16]].map(([a, b]) => `<circle cx="${a}" cy="${b}" r=".9" fill="#f6ecd2"/>`).join('') : ''
  const body = day ? `<circle cx="${x}" cy="${y}" r="12" fill="#fbe3a4" opacity=".35"/><circle cx="${x}" cy="${y}" r="7" fill="#f7d27c"/>` : `<circle cx="${x}" cy="${y}" r="6.500" fill="#f4ead0"/><circle cx="${x + 3}" cy="${y - 2}" r="5.800" fill="${top}"/>`
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" class="view" aria-hidden="true"><defs><linearGradient id="${id}" x2="0" y2="1"><stop stop-color="${top}"/><stop offset=".72" stop-color="${low}"/></linearGradient><clipPath id="${id}c"><circle cx="50" cy="50" r="50"/></clipPath></defs><g clip-path="url(#${id}c)"><path fill="url(#${id})" d="M0 0h100v100H0z"/>${stars}${body}<path fill="${far}" d="M0 66 20 50l14 9 20-18 19 16 12-7 15 12v40H0z"/><path fill="${near}" d="M0 72c18-9 36-6 52-1s32 3 48-4v35H0z"/><path class="frame" d="M50 0v84M0 44h100"/><path class="sill" d="M0 83h100v17H0z"/><g class="plant"></g><path fill="#b8694a" d="M58 72h20l-2.600 13H60.600z"/><path fill="#cb7d5b" d="M56.500 69.500h23v4h-23z"/></g></svg>`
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
