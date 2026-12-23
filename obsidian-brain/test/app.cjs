// Starts the real Obsidian (downloaded once) in its own mobile mode, at iPad size, with an empty throwaway vault or the packed one.
const { chromium } = require('playwright')
const { execFileSync, spawn } = require('child_process')
const fs = require('fs'), net = require('net'), os = require('os'), path = require('path')

const VERSION = '1.15.1'
const root = path.join(__dirname, '..')
const cache = process.env.OBSIDIAN_CACHE ?? path.join(os.homedir(), '.cache/obsidian-test')
const bin = path.join(cache, VERSION, 'squashfs-root/obsidian')
exports.pause = (ms) => new Promise((r) => setTimeout(r, ms))

exports.download = () => {
  if (fs.existsSync(bin)) return
  const dir = path.join(cache, VERSION), file = path.join(dir, 'app')
  fs.mkdirSync(dir, { recursive: true })
  console.log(`Lade Obsidian ${VERSION} …`)
  execFileSync('curl', ['-fsSL', '-o', file, `https://github.com/obsidianmd/obsidian-releases/releases/download/v${VERSION}/Obsidian-${VERSION}.AppImage`])
  fs.chmodSync(file, 0o755)
  execFileSync(file, ['--appimage-extract'], { cwd: dir, stdio: 'ignore' })
  fs.rmSync(file)
}

const freePort = () => new Promise((r) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)) }) })
// Also after a crash or Ctrl+C no copy of Obsidian may stay behind.
const running = new Map()
const stop = (proc) => { const dir = running.get(proc); running.delete(proc); try { process.kill(-proc.pid) } catch { /* already gone */ } return dir }
process.on('exit', () => running.forEach((_, proc) => stop(proc)))
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => process.exit(1))

exports.start = async (name, zip) => {
  const port = await freePort()
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `brain-${name}-`)), vault = path.join(dir, 'Brain')
  const plugin = path.join(vault, '.obsidian/plugins/brain-zentrale')
  if (zip) execFileSync('unzip', ['-q', zip, '-d', dir])
  else fs.mkdirSync(vault)
  fs.mkdirSync(path.join(dir, 'obsidian'))
  fs.writeFileSync(path.join(dir, 'obsidian/obsidian.json'), JSON.stringify({ vaults: { a: { path: vault, ts: 1, open: true } }, updateDisabled: true }))
  const proc = spawn('xvfb-run', ['-a', '-s', '-screen 0 1600x1300x24', bin, '--no-sandbox', '--disable-gpu', `--remote-debugging-port=${port}`], {
    env: { ...process.env, LC_ALL: 'C.UTF-8', XDG_CONFIG_HOME: dir, HOME: dir }, stdio: 'ignore', detached: true,
  })
  running.set(proc, dir)
  const close = async () => { stop(proc); await exports.pause(300); fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }) }
  try {
    let br, pg
    for (let i = 0; i < 80 && !pg; i++) {
      br ??= await chromium.connectOverCDP(`http://127.0.0.1:${port}`).catch(() => undefined)
      pg = br?.contexts()[0]?.pages().find((p) => p.url().startsWith('app://'))
      if (!pg) await exports.pause(250)
    }
    pg.setDefaultTimeout(8000)
    const ready = () => pg.waitForFunction(() => window.app?.workspace?.layoutReady, null, { timeout: 20000 })
    await ready()
    await pg.evaluate(() => { localStorage.setItem('language', 'de'); localStorage.setItem('EmulateMobile', '1'); window.resizeTo(1180, 820); location.reload() })
    await exports.pause(1500)
    await ready()
    const errors = []
    pg.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
    pg.on('pageerror', (e) => errors.push(e.stack || e.message))
    if (zip) await pg.click('.modal button:has-text("Dem Ersteller vertrauen und Erweiterungen aktivieren")')
    else {
      // Only now, as a plugin that is there on the first start makes Obsidian ask whether the vault can be trusted.
      fs.mkdirSync(plugin, { recursive: true })
      for (const f of ['main.js', 'manifest.json', 'styles.css']) fs.copyFileSync(path.join(root, f), path.join(plugin, f))
      await pg.evaluate(async () => { await app.plugins.setEnable(true); await app.plugins.loadManifests(); await app.plugins.enablePluginAndSave('brain-zentrale') })
    }
    await pg.waitForSelector('.brain-nav')
    await pg.evaluate(() => { window.brain = app.plugins.plugins['brain-zentrale'] })
    const cdp = await pg.context().newCDPSession(pg)
    fs.mkdirSync(path.join(__dirname, 'out'), { recursive: true })
    return {
      pg, errors, close, pause: exports.pause,
      ok: (t) => console.log(`ok  ${name}: ${t}`),
      shot: (n) => pg.screenshot({ path: path.join(__dirname, 'out', `${n}.png`) }),
      cmd: async (id) => { await pg.evaluate((id) => app.commands.executeCommandById(`brain-zentrale:${id}`), id); await exports.pause(500) },
      touch: (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) }),
      /** With `hold` the pencil rests at the end for so long, and then goes on to `then`. */
      pen: async (pts, pointerType = 'pen', hold = 0, then = []) => {
        const ev = (type, [x, y], i) => cdp.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, pointerType, force: 0.25 + 0.5 * Math.abs(Math.sin(i / 8)) })
        await ev('mousePressed', pts[0], 0)
        for (let i = 1; i < pts.length; i++) await ev('mouseMoved', pts[i], i)
        if (hold) await exports.pause(hold)
        for (const p of then) await ev('mouseMoved', p, 1)
        await ev('mouseReleased', then.at(-1) ?? pts.at(-1), 0)
      },
    }
  } catch (e) {
    await close()
    throw e
  }
}

const iso = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
exports.iso = iso
/** A PDF like Goodnotes exports it: the handwriting it recognised is in there as text, mistakes included. */
exports.notebook = (...pages) => {
  const objs = ['<</Type/Catalog/Pages 2 0 R>>', `<</Type/Pages/Count ${pages.length}/Kids[${pages.map((_, i) => `${5 + i * 2} 0 R`).join(' ')}]>>`,
    '<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>', '<</Producer(iOS Version 27 Quartz PDFContext)>>']
  for (const t of pages) {
    const s = `BT /F 16 Tf 40 780 Td (${t}) Tj ET`
    objs.push(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Resources<</Font<</F 3 0 R>>>>/Contents ${objs.length + 2} 0 R>>`, `<</Length ${s.length}>>stream\n${s}\nendstream`)
  }
  let pdf = '%PDF-1.4\n'
  const at = objs.map((o, i) => { const p = pdf.length; pdf += `${i + 1} 0 obj${o}endobj\n`; return p })
  const x = pdf.length
  pdf += `xref\n0 ${at.length + 1}\n0000000000 65535 f \n${at.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')}trailer<</Size ${at.length + 1}/Root 1 0 R/Info 4 0 R>>\nstartxref\n${x}\n%%EOF`
  return Buffer.from(pdf, 'latin1').toString('base64')
}
/** Puts a file into the vault. */
exports.put = (pg, path, b64) => pg.evaluate(async ([path, b64]) => {
  const dir = path.split('/')[0]
  if (!app.vault.getAbstractFileByPath(dir)) await app.vault.createFolder(dir)
  await app.vault.createBinary(path, Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer)
}, [path, b64])
/** A small school vault with a printed PDF, a handwritten one without any text, and a picture. */
exports.fill = async (pg) => {
  const br = await chromium.launch(), p = await br.newPage()
  await p.setContent('<h1>Schwingungen</h1><p>Die Resonanzkatastrophe tritt bei der Eigenfrequenz auf.</p><p style="page-break-before:always">Seite 2</p>')
  const pdf = (await p.pdf({ format: 'A4' })).toString('base64')
  await p.setContent(Array.from({ length: 8 }, (_, i) => `<svg width="600" height="800" style="page-break-after:always"><path d="M40 ${200 + i * 30}${' q20 -80 40 0 t40 0'.repeat(6)}" stroke="#123" stroke-width="5" fill="none"/></svg>`).join(''))
  const ink = (await p.pdf({ format: 'A4', pageRanges: '1-8' })).toString('base64')
  await p.setContent('<body style="font:40px sans-serif">T = 1/f')
  const png = (await p.screenshot()).toString('base64')
  await br.close()
  await pg.evaluate(async ({ pdf, ink, png, d }) => {
    const v = app.vault, bin = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer
    const T = { Deutsch: ['Erörterung', 'Faust', 'Textanalyse'], Englisch: ['Conditionals', 'Essay'], Mathe: ['Integrale', 'Komplexe Zahlen', 'Matrizen', 'Statistik'], Physik: ['Schwingungen', 'Resonanz', 'Wellen', 'Optik', 'Dämpfung'], FSST: ['Pointer', 'Interrupts', 'Timer', 'Rekursion'], HWE: ['Verstärker', 'Filter', 'Transistor'], KSN: ['Subnetting', 'Routing', 'VLAN'], Geschichte: ['Kalter Krieg', 'Industrialisierung'] }
    for (const [f, names] of Object.entries(T)) {
      if (!v.getAbstractFileByPath(f)) await v.createFolder(f)
      for (const [i, x] of names.entries()) await v.create(`${f}/${x}.md`, `# ${x}\n\nMitschrift zu ${x}. Siehe [[${names[(i + 1) % names.length]}]].\n${x === 'Schwingungen' ? '\nWichtig: [[Resonanz]]\n\nWas ist T? :: Periodendauer $T = \\frac{1}{f}$\nWas ist f? :: Frequenz\n' : ''}`)
    }
    await v.createFolder('Projekte')
    await v.create('Projekte/Wetterstation.md', '---\nstatus: läuft\n---\n\n- [ ] Sensor anschließen\n- [x] Bauteile bestellen\n')
    await v.create('Projekte/Portfolio.md', '---\nstatus: fertig\n---\n- [ ] alt\n')
    await v.create('Aufgaben.md', `# Aufgaben\n\n- [ ] Physik Test #test 📅 ${d[3]}\n- [ ] Protokoll abgeben 📅 ${d.late}\n- [ ] [[Essay|Vokabeln]] lernen 📅 ${d[0]}\n- [ ] Funktion f(g(x)) üben 📅 ${d[6]}\n`)
    await v.createBinary('Physik/Skript.pdf', bin(pdf))
    await v.createBinary('Physik/Heft.pdf', bin(ink))
    await v.createBinary('Physik/Tafelbild.png', bin(png))
  }, { pdf, ink, png, d: { 0: iso(0), 3: iso(3), 6: iso(6), late: iso(-2) } })
  await exports.pause(400)
}
