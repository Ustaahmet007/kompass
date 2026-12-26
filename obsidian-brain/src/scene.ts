// The painted rooms: the café with three seats, the desk, the fireside, the library and the board. The pictures come from a 3D scene, see art/.
import tag from './cafe/tag.webp'
import abend from './cafe/abend.webp'
import nacht from './cafe/nacht.webp'
import terrasseT from './cafe/terrasse-tag.webp'
import terrasseA from './cafe/terrasse-abend.webp'
import terrasseN from './cafe/terrasse-nacht.webp'
import obenT from './cafe/oben-tag.webp'
import obenA from './cafe/oben-abend.webp'
import obenN from './cafe/oben-nacht.webp'
import kaminT from './cafe/kamin-tag.webp'
import kaminA from './cafe/kamin-abend.webp'
import kaminN from './cafe/kamin-nacht.webp'
import tischT from './cafe/tisch-tag.webp'
import tischA from './cafe/tisch-abend.webp'
import tischN from './cafe/tisch-nacht.webp'
import bibT from './cafe/bib-tag.webp'
import bibA from './cafe/bib-abend.webp'
import bibN from './cafe/bib-nacht.webp'
import pinnT from './cafe/pinn-tag.webp'
import pinnN from './cafe/pinn-nacht.webp'
import deskTp1 from './cafe/tisch-tag-p1.webp'
import deskTp2 from './cafe/tisch-tag-p2.webp'
import deskTp3 from './cafe/tisch-tag-p3.webp'
import deskTp4 from './cafe/tisch-tag-p4.webp'
import deskTw from './cafe/tisch-tag-w.webp'
import deskAp1 from './cafe/tisch-abend-p1.webp'
import deskAp2 from './cafe/tisch-abend-p2.webp'
import deskAp3 from './cafe/tisch-abend-p3.webp'
import deskAp4 from './cafe/tisch-abend-p4.webp'
import deskAw from './cafe/tisch-abend-w.webp'
import deskNp1 from './cafe/tisch-nacht-p1.webp'
import deskNp2 from './cafe/tisch-nacht-p2.webp'
import deskNp3 from './cafe/tisch-nacht-p3.webp'
import deskNp4 from './cafe/tisch-nacht-p4.webp'
import deskNw from './cafe/tisch-nacht-w.webp'
import stack1 from './cafe/stack1.webp'
import stack2 from './cafe/stack2.webp'
import stack3 from './cafe/stack3.webp'
import stack4 from './cafe/stack4.webp'
import stack5 from './cafe/stack5.webp'
import stack6 from './cafe/stack6.webp'
import stack7 from './cafe/stack7.webp'
import stack8 from './cafe/stack8.webp'
import ball from './cafe/ball.webp'
import spots from './cafe/spots.json'
import { heaven } from './light'
import { hash, iso } from './data'
import type BrainPlugin from './main'

/** A painting by day, at sunset and at night. A room without a window needs no sunset. */
const PICS = {
  fenster: [tag, abend, nacht],
  terrasse: [terrasseT, terrasseA, terrasseN],
  oben: [obenT, obenA, obenN],
  kamin: [kaminT, kaminA, kaminN],
  tisch: [tischT, tischA, tischN],
  bib: [bibT, bibA, bibN],
  pinn: [pinnT, null, pinnN],
}
/** The plant on the desk in four sizes, and the full glass of water. */
const DESK = [
  [deskTp1, deskTp2, deskTp3, deskTp4, deskTw],
  [deskAp1, deskAp2, deskAp3, deskAp4, deskAw],
  [deskNp1, deskNp2, deskNp3, deskNp4, deskNw],
]
export const STACKS = [stack1, stack2, stack3, stack4, stack5, stack6, stack7, stack8]
export const BALL = ball
export const SPOTS = spots
export type Place = keyof typeof PICS

/** Where someone sits in the café. */
export const SEATS = { fenster: 'Am Fenster', terrasse: 'Auf der Terrasse', oben: 'Oben auf der Galerie' } as const
export type Seat = keyof typeof SEATS

export const WEATHERS = { auto: ['Zur Jahreszeit', 'calendar'], klar: ['Klar', 'sun'], regen: ['Regen', 'cloud-rain'], schnee: ['Schnee', 'snowflake'], nebel: ['Nebel', 'cloud-fog'] } as const
export type Weather = keyof typeof WEATHERS
/** A number from 0 to 99 for a day. Mixed well, because otherwise it would rain for weeks: days in a row have almost the same name. */
function dice(day: string) {
  let h = parseInt(hash(day), 36)
  for (const m of [0x45d9f3b, 0x119de1f3]) h = Math.imul(h ^ (h >>> 16), m)
  return ((h ^ (h >>> 16)) >>> 0) % 100
}
/** Brain works offline and doesn't know the real weather, so the day of the year decides: the same all day, and what fits the season. */
export function weather(want: Weather, now = new Date()): Exclude<Weather, 'auto'> {
  if (want !== 'auto') return want
  const m = now.getMonth(), n = dice(iso(now)), [snow, rain, fog] = m === 11 || m < 2 ? [35, 15, 15] : m > 4 && m < 8 ? [0, 18, 0] : [0, 32, m > 8 ? 18 : 6]
  if (n < snow) return 'schnee'
  if (n < snow + rain) return 'regen'
  return n < snow + rain + fog && now.getHours() < 11 ? 'nebel' : 'klar'
}

const between = (x: number, a: number, b: number) => Math.max(0, Math.min(1, (x - a) / (b - a)))
const pct = (n: number) => `${n}%`
export const steam = (host: HTMLElement) => { const s = host.createDiv('steam'); s.createDiv(); s.createDiv(); s.createDiv(); return s }

/** One piece of rain or snow that repeats without a seam. */
const tiles: Record<string, string> = {}
function tile(kind: 'regen' | 'schnee', near: boolean) {
  return tiles[kind + near] ??= (() => {
    const c = createEl('canvas'), g = c.getContext('2d')!, S = 300
    c.width = c.height = S
    for (let i = 0; i < (kind === 'regen' ? (near ? 22 : 46) : near ? 14 : 34); i++) {
      const x = Math.random() * S, y = Math.random() * S, a = 0.35 + Math.random() * 0.45
      for (const dy of [0, -S]) {
        if (kind === 'regen') {
          const l = near ? 34 : 20
          g.strokeStyle = `rgba(232, 240, 246, ${a * 0.8})`
          g.lineWidth = near ? 1.6 : 1
          g.beginPath()
          g.moveTo(x, y + dy)
          g.lineTo(x - l * 0.08, y + dy + l)
          g.stroke()
        } else for (const dx of [0, -S]) {
          g.fillStyle = `rgba(250, 252, 255, ${a + 0.15})`
          g.beginPath()
          g.arc(x + dx + 4, y + dy + 4, (near ? 2.6 : 1.5) * (0.7 + a), 0, 7)
          g.fill()
        }
      }
    }
    return `url(${c.toDataURL()})`
  })()
}

export interface Scene {
  view: HTMLElement; paint: HTMLElement
  /** Blends the paintings into the light of this hour. */
  sky: () => void
  /** How far the plant on the desk has grown and how full the glass is, both from 0 to 1. */
  grow: (k: number) => void
  drink: (k: number) => void
}
/** A painted room. Three paintings lie on top of each other, and the height of the sun decides how much of each you see. */
export function drawScene(host: HTMLElement, plugin: BrainPlugin, place: Place, first = false): Scene {
  const view = createDiv({ cls: `brain-view ${place}` }), paint = view.createDiv('paint'), spot = spots[place] as { panes?: number[][][]; cup?: number[]; fire?: number[] }
  if (first) host.prepend(view)
  else host.append(view)
  let size = 0, full = 0
  const lights = PICS[place].map((src, at) => {
    if (!src) return null
    const el = paint.createDiv('light'), img = (cls: string, box?: number[]) => {
      const x = el.createEl('img', { cls, attr: { alt: '', draggable: 'false' } })
      if (box) x.setCssStyles({ left: pct(box[0]), top: pct(box[1]), width: pct(box[2]), height: pct(box[3]) })
      return x
    }
    const base = img('base'), plant = place === 'tisch' ? img('plant', spots.tisch.parts.p) : null, water = place === 'tisch' ? img('drink', spots.tisch.parts.w) : null
    let on = false
    const parts = () => {
      if (!plant || !water || !on) return
      if (size) plant.src = DESK[at][size - 1]
      plant.toggle(size > 0)
      water.src ||= DESK[at][4]
      const [, y, , h] = spots.tisch.parts.w, [low, high] = spots.tisch.water.map((p: number[]) => ((p[1] - y) / h) * 100)
      water.style.clipPath = `inset(${full ? low + (high - low) * full - 1.5 : 100}% 0 0 0)`
    }
    return {
      parts,
      // A painting nobody has needed yet isn't loaded, and one that is covered isn't drawn.
      show: (much: number, covered: boolean) => {
        const seen = much > 0 && !covered
        el.style.opacity = String(much)
        el.toggleClass('off', !seen)
        if (seen && !on) { on = true; base.src = src; parts() }
      },
    }
  })
  const [day, dusk, night] = lights
  const sky = () => {
    const { high } = heaven(), red = between(high, 0.5, 0.1), dark = dusk ? between(high, 0.02, -0.16) : between(high, 0.35, 0)
    day!.show(1, red === 1 && !!dusk || dark === 1)
    dusk?.show(red, dark === 1)
    night!.show(dark, false)
  }
  sky()

  const now = weather(plugin.settings.weather)
  if (spot.panes && now !== 'klar') {
    const out = paint.createDiv(`outside ${now}`), at = (p: number[]) => `${p[0]}% ${p[1]}%`, start = at(spot.panes[0][0])
    out.style.clipPath = `polygon(${spot.panes.map((p) => [...p, p[0]].map(at).join(',') + ',' + start).join(',')})`
    if (now !== 'nebel') for (const near of [false, true]) out.createDiv(`fall${near ? ' near' : ''}`).style.backgroundImage = tile(now, near)
  }
  if (spot.cup) steam(paint).setCssStyles({ left: pct(spot.cup[0]), top: pct(spot.cup[1]) })
  if (spot.fire) for (const s of ['', ' two']) paint.createDiv(`fire${s}`).setCssStyles({ left: pct(spot.fire[0]), top: pct(spot.fire[1]) })
  return {
    view, paint, sky,
    grow: (k) => { size = Math.min(4, Math.floor(k * 4 + 0.001)); lights.forEach((l) => l?.parts()) },
    drink: (k) => { full = Math.max(0, Math.min(1, k)); lights.forEach((l) => l?.parts()) },
  }
}
/** Something in the painting that can be tapped, around these points. */
export function touchable(paint: HTMLElement, points: number[][], name: string, fn: () => void) {
  const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]), b = paint.createEl('button', { cls: 'spot', attr: { 'aria-label': name } })
  b.setCssStyles({ left: pct(Math.min(...xs)), top: pct(Math.min(...ys)), width: pct(Math.max(...xs) - Math.min(...xs)), height: pct(Math.max(...ys) - Math.min(...ys)) })
  b.onclick = fn
  return b
}
