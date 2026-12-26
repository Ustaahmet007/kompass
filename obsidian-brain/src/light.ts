import { Menu } from 'obsidian'
import { KlangModal } from './klang'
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
    m.addSeparator()
    m.addItem((i) => i.setTitle('Klang im Café').setIcon('volume-2').onClick(() => new KlangModal(plugin).open()))
    m.showAtPosition({ x: r.left, y: r.bottom })
  }
}

const HOUR = 36e5
/** Where the sun is right now, or always the same if someone chose that: `high` is its height, `k` how far the day is. */
export function heaven(now = new Date()) {
  const [up, down] = sun(now, place()), t = now.getTime(), day = t > up && t < down
  let k = Math.max(0, Math.min(1, (t - up) / (down - up))), high = day ? Math.sin(Math.PI * k) : -Math.min(t < up ? up - t : t - down, 4 * HOUR) / (4 * HOUR)
  if (mode !== 'sonne') [k, high] = light.phase === 'tag' ? [0.4, 0.95] : light.phase === 'abend' ? [0.93, 0.1] : [1, -1]
  return { k, high }
}
