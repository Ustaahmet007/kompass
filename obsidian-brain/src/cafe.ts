// The four cups an order can come in.
import cup0 from './cafe/cup0.webp'
import cup1 from './cafe/cup1.webp'
import cup2 from './cafe/cup2.webp'
import cup3 from './cafe/cup3.webp'
import CUPS from './cafe/cups.json'
import { steam } from './scene'

/** An espresso, a cappuccino, a mug or a really big one. */
export function drawCup(host: HTMLElement, size: number) {
  const { w, h, x, top } = CUPS[size], k = 0.45, el = host.createDiv('cup')
  el.setCssStyles({ width: `${w * k}px`, height: `${h * k}px`, marginLeft: `${-x * k}px` })
  el.createEl('img', { attr: { src: [cup0, cup1, cup2, cup3][size], alt: '', draggable: 'false' } })
  const mouth = el.createDiv('coffee')
  mouth.setCssStyles({ left: `${x * k}px`, top: `${top * k}px` })
  steam(mouth)
}
