// The start page is a café, seen from a seat at the table by the window. The pictures are painted from a 3D scene, see art/.
import abend from './cafe/abend.webp'
import nacht from './cafe/nacht.webp'
import tag from './cafe/tag.webp'
import cup0 from './cafe/cup0.webp'
import cup1 from './cafe/cup1.webp'
import cup2 from './cafe/cup2.webp'
import cup3 from './cafe/cup3.webp'
import CUPS from './cafe/cups.json'
import { heaven } from './light'

const between = (x: number, a: number, b: number) => Math.max(0, Math.min(1, (x - a) / (b - a)))
const steam = (host: HTMLElement) => { const s = host.createDiv('steam'); s.createDiv(); s.createDiv(); s.createDiv(); return s }

/** The room around you. Three paintings lie on top of each other, and the height of the sun decides how much of each you see. */
export function drawCafe(host: HTMLElement) {
  const room = host.createDiv('brain-view').createDiv('paint')
  const [day, dusk, night] = [tag, abend, nacht].map((src) => room.createEl('img', { attr: { src, alt: '', draggable: 'false' } }))
  steam(room)
  const sky = () => {
    const { high } = heaven(), red = between(high, 0.5, 0.1), dark = between(high, 0.02, -0.16)
    dusk.style.opacity = String(red)
    night.style.opacity = String(dark)
    // What lies hidden doesn't have to be drawn.
    day.toggleClass('off', red === 1)
    dusk.toggleClass('off', red === 0 || dark === 1)
    night.toggleClass('off', dark === 0)
  }
  sky()
  return sky
}

/** An espresso, a cappuccino, a mug or a really big one. */
export function drawCup(host: HTMLElement, size: number) {
  const { w, h, x, top } = CUPS[size], k = 0.45, el = host.createDiv('cup')
  el.setCssStyles({ width: `${w * k}px`, height: `${h * k}px`, marginLeft: `${-x * k}px` })
  el.createEl('img', { attr: { src: [cup0, cup1, cup2, cup3][size], alt: '', draggable: 'false' } })
  const mouth = el.createDiv('coffee')
  mouth.setCssStyles({ left: `${x * k}px`, top: `${top * k}px` })
  steam(mouth)
}
