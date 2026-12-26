// The start page is a café: someone says what they need, the barista makes it and hands over a cup, and in the cup is the note.
import { heaven } from './light'

const parse = (s: string) => document.importNode(new DOMParser().parseFromString(s.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" '), 'image/svg+xml').documentElement, true)
const line = (cls: string, d: string) => `<path class="${cls}" d="${d}"/>`
/** An arm: sleeve down to the elbow, then skin, then the hand. */
const arm = (cls: string, [ax, ay]: number[], [bx, by]: number[], [cx, cy]: number[]) => {
  const mx = bx + (cx - bx) * 0.22, my = by + (cy - by) * 0.22
  return `<g class="arm ${cls}">${line('fore', `M${bx} ${by}L${cx} ${cy}`)}<circle class="skin" cx="${cx}" cy="${cy}" r="14"/>${line('sleeve', `M${ax} ${ay}Q${(ax + bx) / 2 + (bx - ax) * 0.3} ${(ay + by) / 2} ${bx} ${by}L${mx} ${my}`)}</g>`
}
const STARS = [[64, 96], [92, 74], [128, 108], [156, 70], [196, 92], [222, 128], [72, 150], [178, 138], [110, 140]]

const SCENE = `<svg viewBox="0 0 520 470" preserveAspectRatio="xMidYMax meet" aria-hidden="true">
<defs><linearGradient id="cafe-air" x2="0" y2="1"><stop class="top"/><stop class="low" offset=".8"/></linearGradient><radialGradient id="cafe-glow"><stop stop-color="#ffd48a"/><stop offset="1" stop-color="#ffd48a" stop-opacity="0"/></radialGradient><clipPath id="cafe-pane"><path d="M42 292V130a98 98 0 0 1 196 0v162z"/></clipPath></defs>
<g clip-path="url(#cafe-pane)"><path fill="url(#cafe-air)" d="M30 20h220v280H30z"/><g class="stars">${STARS.map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${i % 3 ? 1.5 : 2.2}"/>`).join('')}</g>
<g class="sun"><circle r="46" opacity=".22"/><circle r="30" opacity=".3"/><circle r="19"/></g><g class="moon"><circle r="15"/><circle class="bite" cx="7" cy="-5" r="13"/></g>
<path class="far" d="M30 236l40-34 28 20 44-46 40 40 26-16 46 36v64H30z"/><path class="near" d="M30 262c40-26 84-16 118-4s66 6 106-10v60H30z"/>
<g class="town"><path d="M66 292v-34l16-13 16 13v34zM98 292v-24h26v24zM170 292v-30l14-12 14 12v30z"/><path class="lit" d="M77 264h9v10h-9zM107 274h8v9h-8zM180 268h8v10h-8z"/></g></g>
<path class="frame" d="M42 292V130a98 98 0 0 1 196 0v162zM140 32v260M42 130h196M42 212h196"/><path class="wood" d="M30 290h220v12H30z"/>
<g class="hang" transform="translate(42 0)"><path class="cord" d="M424 0v58"/><circle class="shine" cx="424" cy="104" r="120" fill="url(#cafe-glow)"/><path class="bulb" d="M412 92a12 12 0 0 0 24 0z"/><path class="shade" d="M416 56h16c16 4 28 18 30 37h-76c2-19 14-33 30-37z"/></g>
<g class="machine"><path class="steel" d="M22 352a14 14 0 0 1 14-14h150a14 14 0 0 1 14 14v34H22z"/><path class="green" d="M22 372h178v18H22z"/><path class="steel" d="M22 386h38v84H22zM22 456h178v14H22z"/><path class="deep" d="M60 390h140v66H60z"/>
<path class="dark" d="M104 390h44v13h-44zM118 403h16v9h-16z"/><path class="dark grip" d="M146 394h40a5 5 0 0 1 0 10h-40z"/><circle class="gauge" cx="42" cy="362" r="0"/><circle class="gauge" cx="52" cy="357" r="8"/><path class="needle" d="M52 357l4-5"/><circle class="lamp" cx="176" cy="357" r="4"/>
<path class="pour" d="M126 412v26"/><path class="cupw" d="M108 430h36v10a16 16 0 0 1-16 16h-4a16 16 0 0 1-16-16z"/>
<g class="pile"><path class="cupw" d="M44 320h34l-4 18H48zM84 320h34l-4 18H88zM124 320h34l-4 18h-26zM64 302h34l-4 18H68zM104 302h34l-4 18h-26z"/></g>
<g class="steam">${[112, 126, 140].map((x) => line('puff', `M${x} 426c-8-10 8-16 0-28s8-16 0-26`)).join('')}</g></g>
<g class="her"><g class="body"><path class="hair" d="M284 214c-12-66 16-98 50-98s62 30 50 98c-2 22-14 34-14 34h-74s-10-14-12-34z"/>
<path class="skin" d="M316 232h36v42c0 14-36 14-36 0z"/><path class="shade-skin" d="M316 246c12 12 26 12 36 2v14c-12 8-26 6-36-6z"/>
<path class="shirt" d="M262 470c0-60-6-120 8-160 6-22 28-34 48-40 8 14 24 14 32 0 20 6 42 18 48 40 14 40 8 100 8 160z"/><path class="collar" d="M316 268l-8 12 22 18 4-10zM352 268l8 12-22 18-4-10z"/>
<path class="apron" d="M292 336h84l14 134H278z"/><path class="strap" d="M296 338l12-62M372 338l-12-62"/><path class="pocket" d="M310 414h48v30a8 8 0 0 1-8 8h-32a8 8 0 0 1-8-8z"/><path class="heart" d="M334 384c-10-8-14-13-10-18 4-4 8-2 10 2 2-4 6-6 10-2 4 5 0 10-10 18z"/></g>
<g class="head"><circle class="hair" cx="352" cy="106" r="25"/><path class="hairline" d="M336 100c8-12 24-14 34-2M338 112c10 8 22 6 30-4"/><path class="pencil" d="M326 118l56-24"/>
<circle class="skin" cx="291" cy="196" r="9"/><circle class="skin" cx="377" cy="196" r="9"/><circle class="gold" cx="290" cy="209" r="3.200"/><circle class="gold" cx="378" cy="209" r="3.200"/>
<path class="skin" d="M292 180c0-34 18-52 42-52s42 18 42 52c0 38-20 64-42 64s-42-26-42-64z"/>
<path class="hair" d="M288 190c-6-44 14-72 46-72s52 26 46 72c-6-22-16-34-28-42-14 12-38 16-50 16-8 6-12 14-14 26z"/>
<path class="brow" d="M306 180q9-6 17-2M345 178q9-4 17 2"/><g class="eyes"><ellipse cx="315" cy="195" rx="4.200" ry="5.200"/><ellipse cx="353" cy="195" rx="4.200" ry="5.200"/><circle class="glint" cx="316.500" cy="193" r="1.400"/><circle class="glint" cx="354.500" cy="193" r="1.400"/></g>
<path class="nose" d="M334 200q4 8-1 10"/><ellipse class="blush" cx="305" cy="212" rx="8" ry="5"/><ellipse class="blush" cx="363" cy="212" rx="8" ry="5"/><path class="mouth calm" d="M322 221q12 9 24 0"/><path class="mouth happy" d="M320 219q14 4 28 0q-3 14-14 14t-14-14z"/></g>
${arm('rest left', [277, 316], [246, 392], [304, 438])}${arm('rest right', [391, 316], [424, 392], [364, 440])}${arm('work left', [277, 316], [238, 362], [186, 399])}${arm('give right', [391, 316], [436, 372], [492, 418])}</g>
</svg>`

/** The view behind the counter. `sky` puts the sun where it is right now. */
export function drawCafe(host: HTMLElement) {
  const el = parse(SCENE)
  host.append(el)
  const q = (s: string) => el.querySelector<SVGElement>(s)!
  const sky = () => {
    const h = heaven()
    q('.top').setAttribute('stop-color', h.top)
    q('.low').setAttribute('stop-color', h.low)
    q('.bite').setAttribute('fill', h.top)
    q('.far').setAttribute('fill', h.far)
    q('.near').setAttribute('fill', h.near)
    q('.stars').style.opacity = String(h.stars)
    q('.lit').style.opacity = h.high < 0.12 ? '1' : '0'
    // It sinks behind the hills and doesn't just vanish.
    q('.sun').setAttribute('transform', `translate(${62 + 156 * h.k} ${238 - 158 * Math.max(-0.4, h.high)})`)
    q('.sun').style.opacity = h.high > -0.4 ? '1' : '0'
    q('.moon').setAttribute('transform', 'translate(188 92)')
    q('.moon').style.opacity = String(h.stars)
  }
  sky()
  return sky
}

/** A cup in one of four sizes with the letter on it. */
export function drawCup(host: HTMLElement, size: number, letter: string) {
  const w = 58 + size * 13, h = 52 + size * 21, t = w * 0.13, r = w / 2
  host.append(parse(`<svg viewBox="-8 -34 ${w + 38} ${h + 42}" width="${w + 38}" height="${h + 42}" class="cup" aria-hidden="true"><path class="steam" d="M${r - 9} -6c-7-8 7-12 0-22M${r + 9} -6c-7-8 7-12 0-22"/><path class="ear" d="M${w - t * 0.4} ${h * 0.24}h8a13 13 0 0 1 0 ${Math.min(40, h * 0.42)}h-${9 + t * 0.3}"/><path class="china" d="M0 4h${w}l-${t} ${h - 14}a12 12 0 0 1-12 10h-${w - 2 * t - 24}a12 12 0 0 1-12-10z"/><path class="band" d="M${t * 0.36} ${h * 0.36}h${w - t * 0.72}l-${t * 0.36} ${h * 0.34}h-${w - t * 1.44}z"/><ellipse class="rim" cx="${r}" cy="4" rx="${r}" ry="7"/><ellipse class="coffee" cx="${r}" cy="5" rx="${r - 5}" ry="4.500"/><text x="${r}" y="${h * 0.53}" text-anchor="middle" dominant-baseline="central">${letter}</text></svg>`))
}
