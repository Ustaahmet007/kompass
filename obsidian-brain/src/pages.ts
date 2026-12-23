// All pages of a note at a glance: jump, reorder, copy, add and delete.
import { App, Menu, Modal, setIcon } from 'obsidian'
import type { Page } from './strokes'

export interface Pages {
  list(): Page[]
  set(pages: Page[]): void
  current(): number
  go(n: number): void
  draw(page: Page, c: HTMLCanvasElement, width: number): Promise<void>
  blank(): Page
}

export class PagesModal extends Modal {
  private tiles = new Map<Page, HTMLElement>()
  private io?: IntersectionObserver
  private queue: Promise<void> = Promise.resolve()
  private grid!: HTMLElement
  private moving: HTMLElement | null = null
  constructor(app: App, private host: Pages) { super(app) }
  onOpen() {
    this.modalEl.addClass('brain-sheet', 'brain-pages-sheet')
    this.titleEl.setText('Seiten')
    this.contentEl.addClass('brain-app', 'brain-modal')
    this.contentEl.createDiv({ cls: 'brain-label', text: 'Tippen öffnet die Seite. Zum Umsortieren halten und ziehen.' })
    this.grid = this.contentEl.createDiv('brain-pages')
    this.grid.addEventListener('touchmove', (e) => { if (this.moving && e.cancelable) e.preventDefault() }, { passive: false })
    this.grid.addEventListener('contextmenu', (e) => e.preventDefault())
    // Long PDFs have hundreds of pages, so only what is on screen has a picture.
    this.io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        const tile = e.target as HTMLElement, c = tile.querySelector('canvas')!
        const page = [...this.tiles].find(([, t]) => t === tile)?.[0]
        if (!e.isIntersecting) c.width = c.height = 0
        else if (page) this.queue = this.queue.then(async () => { if (c.isConnected && !c.width) await this.host.draw(page, c, 260) }).catch(() => {})
      }
    }, { root: this.grid, rootMargin: '300px 0px' })
    this.show()
    this.grid.querySelector('.now')?.scrollIntoView({ block: 'center' })
  }
  onClose() {
    this.io?.disconnect()
    for (const c of Array.from(this.grid.querySelectorAll('canvas'))) c.width = c.height = 0
    this.contentEl.empty()
  }
  private show() {
    const list = this.host.list(), at = this.host.current()
    for (const [p, t] of this.tiles) if (!list.includes(p)) { this.io!.unobserve(t); t.remove(); this.tiles.delete(p) }
    list.forEach((p, i) => {
      let t = this.tiles.get(p)
      if (!t) { t = this.tile(p); this.tiles.set(p, t) }
      if (this.grid.children[i] !== t) this.grid.insertBefore(t, this.grid.children[i] ?? null)
      t.toggleClass('now', i === at)
      t.querySelector('.nr')!.setText(String(i + 1))
      t.querySelector('.open')!.setAttribute('aria-label', `Seite ${i + 1} öffnen`)
      t.querySelector('.more')!.setAttribute('aria-label', `Seite ${i + 1}: mehr`)
    })
    let add = this.grid.querySelector<HTMLElement>('.add')
    if (!add) {
      add = this.grid.createEl('button', { cls: 'brain-leaf add', attr: { 'aria-label': 'Neue Seite' } })
      setIcon(add.createSpan(), 'plus')
      add.createSpan({ text: 'Neue Seite' })
      add.onclick = () => this.put(this.host.list().length, this.host.blank())
    }
    this.grid.append(add)
  }
  private apply(list: Page[]) { this.host.set(list); this.show() }
  private put(at: number, page: Page) {
    const list = [...this.host.list()]
    list.splice(at, 0, page)
    this.apply(list)
    this.tiles.get(page)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }
  private tile(page: Page) {
    const t = createDiv('brain-leaf')
    const open = t.createEl('button', 'open')
    const c = open.createEl('canvas')
    c.width = c.height = 0
    c.style.aspectRatio = `1000 / ${page.h}`
    const foot = t.createDiv('foot')
    foot.createSpan('nr')
    const more = foot.createEl('button', 'more')
    setIcon(more, 'more-horizontal')
    more.onclick = (e) => {
      const list = [...this.host.list()], i = list.indexOf(page), m = new Menu()
      const item = (title: string, icon: string, fn: () => void, off = false) => m.addItem((x) => x.setTitle(title).setIcon(icon).setDisabled(off).onClick(fn))
      const swap = (d: number) => () => { list.splice(i, 1); list.splice(i + d, 0, page); this.apply(list) }
      item('Nach vorne', 'arrow-left', swap(-1), !i)
      item('Nach hinten', 'arrow-right', swap(1), i === list.length - 1)
      m.addSeparator()
      item('Leere Seite danach', 'file-plus', () => this.put(i + 1, this.host.blank()))
      item('Kopieren', 'copy', () => this.put(i + 1, { ...page, bg: page.bg && { ...page.bg } }))
      m.addSeparator()
      item('Löschen', 'trash', () => { const rest = list.filter((p) => p !== page); this.apply(rest.length ? rest : [this.host.blank()]) })
      m.showAtMouseEvent(e)
    }
    let moved = false
    open.onclick = () => {
      if (moved) return void (moved = false)
      const i = this.host.list().indexOf(page)
      this.close()
      this.host.go(i)
    }
    open.onpointerdown = (e) => {
      if (e.button > 0 || this.moving) return
      moved = false
      const start = window.setTimeout(() => { this.moving = t; moved = true; t.addClass('moving') }, 280)
      const move = (m: PointerEvent) => {
        if (m.pointerId !== e.pointerId) return
        if (!this.moving) { if (Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) > 9) end(m); return }
        const r = this.grid.getBoundingClientRect()
        if (m.clientY < r.top + 50) this.grid.scrollTop -= 14
        if (m.clientY > r.bottom - 50) this.grid.scrollTop += 14
        const over = document.elementFromPoint(m.clientX, m.clientY)?.closest<HTMLElement>('.brain-leaf:not(.add)')
        if (!over || over === t || over.parentElement !== this.grid) return
        const all = Array.from(this.grid.children)
        this.grid.insertBefore(t, all.indexOf(over) > all.indexOf(t) ? over.nextSibling : over)
      }
      const end = (m: PointerEvent) => {
        if (m.pointerId !== e.pointerId) return
        window.clearTimeout(start)
        document.removeEventListener('pointermove', move)
        document.removeEventListener('pointerup', end)
        document.removeEventListener('pointercancel', end)
        if (!this.moving) return
        this.moving = null
        t.removeClass('moving')
        window.setTimeout(() => { moved = false }, 50) // the click that follows doesn't open the page
        const by = new Map([...this.tiles].map(([p, el]) => [el as Element, p])), old = this.host.list()
        const list = Array.from(this.grid.children).flatMap((el) => by.get(el) ?? [])
        if (list.length === old.length && list.some((p, i) => p !== old[i])) this.apply(list)
      }
      document.addEventListener('pointermove', move)
      document.addEventListener('pointerup', end)
      document.addEventListener('pointercancel', end)
    }
    this.io!.observe(t)
    return t
  }
}
