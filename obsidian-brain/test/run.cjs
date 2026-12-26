// Tests the built plugin inside the real Obsidian. The parts run side by side, each in its own copy.
const assert = require('assert'), fs = require('fs'), path = require('path')
const { download, start, fill, iso, notebook, put } = require('./app.cjs')
const { server } = require('./claude-server.cjs')
const dist = path.join(__dirname, '../dist')

const parts = {
  async raeume({ pg, ok, shot, cmd, pause }) {
    const nav = async (n) => { await pg.click(`.brain-nav button:has-text("${n}")`); await pause(400) }
    const text = () => pg.textContent('.workspace-leaf.mod-active .brain-body')
    const note = (p) => pg.evaluate((p) => app.vault.adapter.read(p), p)

    // Day one: empty vault, light mode.
    const side = await pg.evaluate(() => ({ tab: app.workspace.leftSplit.children[app.workspace.leftSplit.currentTab].view.getViewType(), closed: app.workspace.leftSplit.collapsed }))
    assert.deepEqual(side, { tab: 'brain-side', closed: true })
    await pg.click('.brain-start button')
    await pg.click('.modal button.mod-cta')
    await pg.waitForFunction(() => app.vault.getAbstractFileByPath('Physik/Physik.md') && document.body.hasClass('brain-look') && document.body.hasClass('theme-dark') === document.body.hasClass('brain-nacht'))
    ok('Einrichten legt Fächer an und färbt Obsidian mit')
    await fill(pg)
    await nav('Aufgaben')
    await nav('Zentrale')
    await pause(600)
    await shot('zentrale')
    const z = await text()
    for (const x of ['Physik Test', 'in 3 Tagen', 'Protokoll abgeben', 'vor 2 Tagen', 'Vokabeln lernen']) assert(z.includes(x), x)
    ok('Zentrale zeigt Test, Fälliges und Überfälliges')
    for (const [w, h] of [[1366, 1024], [1210, 834], [1080, 810], [1180, 820]]) {
      await pg.evaluate(([w, h]) => window.resizeTo(w, h), [w, h])
      await pause(500)
      const over = await pg.evaluate(() => { const e = document.querySelector('.workspace-leaf.mod-active .brain-page'); return e.scrollHeight - e.clientHeight })
      assert(over <= 1, `Zentrale ist bei ${w}×${h} um ${over} Punkte zu hoch`)
    }
    ok('Zentrale passt quer auf iPad, iPad Air und iPad Pro ohne Scrollen')

    await nav('Aufgaben')
    assert.equal(await pg.textContent('.workspace-leaf.mod-active .view-header-title'), 'Aufgaben')
    const t = await text()
    assert(t.includes('Vokabeln lernen') && t.includes('Funktion f(g(x)) üben') && !t.includes('[['))
    await pg.fill('.brain-input input', 'Schularbeit')
    await pg.check('.brain-form input[type=checkbox]')
    await pg.fill('.brain-date', iso(9))
    await pg.press('.brain-input input', 'Enter')
    await pg.click('.modal button:has-text("Später")') // what is on it can wait
    await pg.waitForSelector('.brain-task:has-text("Schularbeit")')
    await pg.click('.brain-task:has-text("Vokabeln") .brain-box')
    await pause(900)
    const list = await note('Aufgaben.md')
    assert(list.includes(`- [ ] Schularbeit #test 📅 ${iso(9)}`) && list.includes('- [x] [[Essay|Vokabeln]]') && list.includes('- [ ] Protokoll'))
    await shot('aufgaben')
    ok('Aufgabe als Test eintragen und abhaken, direkt in der Notiz')
    await pg.click('.brain-nav button:has-text("Mehr")')
    assert.equal(await pg.locator('.menu-item:has-text("Claude")').count(), 0) // only with a key
    await pg.click('.menu-item:has-text("Projekt-Labor")')
    await pg.waitForSelector('.brain-grid .brain-card:has-text("Wetterstation")')
    assert((await text()).includes('Wetterstation') && !(await text()).includes('Portfolio'))

    // A PDF is remembered right after reading it, as iPadOS may close the app at any time.
    await pg.evaluate(() => brain.pdf.get(app.vault.getAbstractFileByPath('Physik/Skript.pdf')))
    assert.equal(JSON.parse(await note('.obsidian/plugins/brain-zentrale/pdf-index.json'))['Physik/Skript.pdf'].pages, 2)
    await nav('Mitschriften')
    await pg.fill('.brain-input input', 'resonanz')
    await pg.press('.brain-input input', 'Enter')
    await pg.waitForSelector('.brain-hit')
    const hits = await pg.textContent('.brain-hits')
    assert(hits.includes('Resonanzkatastrophe') && !hits.includes('[['))
    assert((await text()).includes('Bei 1 PDF ohne lesbaren Text zählt nur der Name.'))
    await pause(300)
    await shot('recherche')
    ok('Recherche findet Text in einem echten PDF')

    // Handwriting is found although Goodnotes got letters wrong, on the right page. Printed PDFs are taken literally.
    await put(pg, 'Physik/Versuch.pdf', notebook('Versuch: Auslenkang klein halten', 'Pendal: Die Masse spielt keine Rolle', 'Hier ist nur eine Skizze', 'Pendel am Faden, Lange messen'))
    const find = async (q) => {
      await pg.evaluate(() => document.querySelectorAll('.brain-body .lead').forEach((e) => e.remove()))
      await pg.fill('.brain-input input', q)
      await pg.press('.brain-input input', 'Enter')
      await pg.waitForFunction(() => [...document.querySelectorAll('.workspace-leaf.mod-active .lead')].some((e) => /^(\d+ Fundstelle|Nichts gefunden zu)/.test(e.textContent)))
      return pg.evaluate(() => [...document.querySelectorAll('.brain-hit')].map((h) => [h.querySelector('b').textContent, ...[...h.querySelectorAll('.pages button')].map((b) => +b.textContent)]))
    }
    for (const [q, want] of [['Pendel', [['Versuch', 2, 4]]], ['auslenkung', [['Versuch', 1]]], ['Länge Pendel', [['Versuch', 4]]], ['Eigenfrequenz', [['Skript', 1]]], ['Eigenfreqenz', []], ['Trigonometrie', []]])
      assert.deepEqual(await find(q), want, q)
    const page = () => pg.waitForFunction(() => app.workspace.getMostRecentLeaf().view.viewer?.child?.pdfViewer?.pdfViewer?.currentPageNumber).then((h) => h.jsonValue())
    await find('Pendel')
    await shot('recherche-handschrift')
    await pg.click('.brain-hit')
    await pause(1200)
    assert.equal(await page(), 4)
    await cmd('raum-mitschriften')
    await pg.click('.brain-hit .pages button:has-text("2")')
    await pause(900)
    assert.deepEqual([await page(), await pg.evaluate(() => app.workspace.getLeavesOfType('pdf').length)], [2, 1])
    await cmd('raum-mitschriften')
    ok('Recherche findet Handschrift aus Goodnotes trotz Lesefehlern und öffnet die richtige Seite')

    await nav('Lernen')
    await pg.click('text=Antwort zeigen')
    await pg.click('text=Gewusst')
    assert.equal(await pg.evaluate(() => Object.values(brain.settings.cards)[0].due), iso(1))
    await cmd('raum-fokus')
    await pg.click('text=25 Minuten')
    await pg.evaluate(() => { brain.settings.focus.end = Date.now() - 1 })
    await pg.waitForFunction(() => document.querySelector('.workspace-leaf.mod-active .brain-body').textContent.includes('Heute 25 Minuten'))
    ok('Lernkarte kommt morgen wieder, Fokuszeit wird gezählt')
    await pg.click('.workspace-leaf.mod-active .view-header-nav-buttons > :first-child')
    await pause(400)
    assert.equal(await pg.textContent('.brain-nav .on'), 'Lernen')
    ok('Zurück führt in den vorigen Raum')
    await pg.evaluate(() => { app.setting.open(); app.setting.openTabById('brain-zentrale') })
    const field = (name) => pg.locator(`.setting-item:has-text("${name}")`)
    await field('Claude-API-Schlüssel').locator('input').fill(' sk-ant-geheim ')
    await field('Monatslimit').locator('input').fill('2,5')
    await field('Brains Farben').locator('.checkbox-container').click()
    await pause(400)
    await shot('einstellungen')
    assert.deepEqual(await pg.evaluate(() => [app.secretStorage.getSecret('brain-claude-key'), brain.settings.budget, document.body.hasClass('brain-look')]), ['sk-ant-geheim', 2.5, false])
    assert(!(await note('.obsidian/plugins/brain-zentrale/data.json')).includes('geheim'))
    await field('Brains Farben').locator('.checkbox-container').click()
    await pg.evaluate(() => app.setting.close())
    ok('Einstellungen werden übernommen')
    // The day changes while the page is open.
    await cmd('raum-aufgaben')
    await pg.evaluate(() => { const v = app.workspace.getLeavesOfType('brain-room')[0].view; v.day = '2000-01-01'; app.workspace.trigger('layout-change') })
    await pause(300)
    assert.equal(await pg.evaluate(() => app.workspace.getLeavesOfType('brain-room')[0].view.day), iso(0))
    // Updating the plugin keeps the tabs and does not add new ones.
    const tabs = () => pg.evaluate(() => { const o = []; app.workspace.iterateAllLeaves((l) => { const s = l.getViewState(); if (s.type.startsWith('brain')) o.push(`${s.type} ${s.icon}`) }); return o.sort() })
    await pg.evaluate(async () => { await brain.universe(); await brain.show('zentrale') })
    const before = await tabs()
    await pg.evaluate(async () => { await app.plugins.disablePlugin('brain-zentrale'); await app.plugins.enablePlugin('brain-zentrale'); window.brain = app.plugins.plugins['brain-zentrale'] })
    await pause(1500)
    assert.deepEqual(await tabs(), before)
    ok('ein Update lässt die offenen Tabs in Ruhe')
    for (const [w, h, n] of [[820, 1180, 'hochformat'], [640, 900, 'geteilt']]) {
      await pg.evaluate(([w, h]) => window.resizeTo(w, h), [w, h])
      await pause(700)
      await shot(n)
      assert(await pg.evaluate(() => { const e = document.querySelector('.workspace-leaf.mod-active .brain-page'); return e.scrollWidth <= e.clientWidth }), n)
    }
    ok('Hochformat und geteilter Bildschirm passen')
  },

  async paket({ pg, ok, shot, cmd, pause, pen, errors }) {
    // start() has unpacked Brain.zip and only tapped on "trust", as on the iPad.
    assert.deepEqual(await pg.evaluate(() => [app.vault.getName(), app.workspace.activeLeaf.view.getViewType(), app.vault.getFiles().map((f) => f.path)]), ['Brain', 'brain-room', ['Lies mich.md']])
    await shot('paket')
    await pg.click('.brain-start button')
    await pg.click('.modal button.mod-cta')
    await pg.waitForSelector('.notice:has-text("Fächer angelegt")')
    ok('Brain.zip ist ein fertiger Vault, nach dem Vertrauen ist die Zentrale offen')

    const { version } = require('../package.json')
    const update = JSON.parse(fs.readFileSync(path.join(dist, `Brain-Update-${version}.json`), 'utf8'))
    const load = async (u) => {
      await pg.evaluate(() => { document.querySelectorAll('.notice').forEach((n) => n.remove()); app.setting.open(); app.setting.openTabById('brain-zentrale') })
      const [chooser] = await Promise.all([pg.waitForEvent('filechooser'), pg.click('.setting-item:has-text("Update einspielen") button')])
      await chooser.setFiles({ name: 'Brain-Update.json', mimeType: 'application/json', buffer: Buffer.from(typeof u === 'string' ? u : JSON.stringify(u)) })
      await pg.waitForSelector('.notice')
      return pg.evaluate(() => [...document.querySelectorAll('.notice')].map((n) => n.innerText).join('\n'))
    }
    const files = () => pg.evaluate(() => Promise.all(['main.js', 'styles.css', 'manifest.json'].map((n) => app.vault.adapter.read(`.obsidian/plugins/brain-zentrale/${n}`))))
    const first = await files()
    for (const wrong of ['Hallo', 'null', '{}', { id: 'dataview', files: update.files }, { id: update.id, files: { 'main.js': 'x' } }]) assert.equal(await load(wrong), 'Das ist kein Update für Brain.')
    assert.deepEqual(await files(), first)

    // A stroke from a second ago isn't saved yet when the plugin is replaced.
    await pg.evaluate(async () => { app.setting.close(); brain.settings.budget = 7; await brain.saveSettings() })
    await cmd('mitschreiben')
    await pg.click('.brain-pick button:has-text("Physik")')
    await pg.waitForSelector('.brain-ink-page canvas.base')
    await pg.waitForSelector('.brain-pick', { state: 'detached' })
    await pause(300)
    const page = await pg.evaluate(() => app.workspace.activeLeaf.view.file.path)
    const b = await pg.locator('.brain-ink-page').first().boundingBox()
    await pen([[200, 200], [240, 220], [300, 240]].map(([x, y]) => [b.x + x, b.y + y]))
    const strokes = () => pg.evaluate(async (p) => JSON.parse(await app.vault.adapter.read(p) || '{"pages":[{"s":[]}]}').pages[0].s.length, page)
    assert.equal(await strokes(), 0)
    const neu = { ...update.files, 'main.js': `${update.files['main.js']}\nwindow.neueVersion = true`, 'manifest.json': update.files['manifest.json'].replace(`"${version}"`, '"9.9.9"') }
    assert.equal(await load({ id: update.id, files: neu }), 'Brain 9.9.9 ist installiert.')
    assert.deepEqual(await pg.evaluate(() => [window.neueVersion, app.plugins.plugins['brain-zentrale'].manifest.version, app.plugins.plugins['brain-zentrale'].settings.budget]), [true, '9.9.9', 7])
    assert.equal(await strokes(), 1)
    await pause(1500)
    assert.equal(await pg.locator('.brain-nav').count(), 1)
    ok('Update aus einer Datei, Einstellungen und der letzte Strich bleiben')

    assert.deepEqual(errors.splice(0), [])
    await load({ id: update.id, files: { ...neu, 'main.js': 'throw new Error("kaputt")' } })
    await pg.waitForSelector('.notice:has-text("Die neue Version startet nicht. Die alte läuft weiter.")')
    assert(errors.splice(0).every((e) => e.includes('kaputt')))
    assert((await files())[0].endsWith('window.neueVersion = true'))
    await cmd('sortieren')
    await pg.waitForSelector('.modal:has-text("Hefte sortieren")')
    ok('nach einem kaputten Update läuft die alte Version weiter')
  },

  async stunden({ pg, ok, shot, cmd, pause, pen }) {
    const paths = () => pg.evaluate(() => app.vault.getFiles().filter((f) => f.extension === 'mitschrift').map((f) => f.path).sort())
    const day = iso(0)
    // Notes from before there were subjects.
    await cmd('mitschreiben')
    await pg.waitForSelector('.brain-ink-page canvas.base')
    assert.deepEqual(await paths(), [`${day} Mitschrift.mitschrift`])
    await pg.evaluate(async () => {
      for (const s of ['Mathe', 'Physik', 'Deutsch']) { await app.vault.createFolder(s); await app.vault.create(`${s}/${s}.md`, `# ${s}`) }
      await app.vault.create('Mitschrift 22.12..mitschrift', '')
    })
    await put(pg, 'Physik/Phy Heft.pdf', notebook('Pendel und Feder'))
    const pick = () => pg.evaluate(() => [...document.querySelectorAll('.brain-pick .tile b, .brain-pick .none')].map((b) => b.textContent))
    await cmd('mitschreiben')
    assert.deepEqual((await pick()).sort(), ['Deutsch', 'Mathe', 'Ohne Fach', 'Physik'])
    await pg.click('.brain-pick button:has-text("Physik")')
    await pause(500)
    assert((await paths()).includes(`Physik/${day} Physik.mitschrift`))
    // The topic goes into the name, and what was written stays.
    const b = await pg.locator('.workspace-leaf.mod-active .brain-ink-page').first().boundingBox()
    await pen([[200, 200], [300, 240], [420, 200]].map(([x, y]) => [b.x + x, b.y + y]))
    await pg.fill('.workspace-leaf.mod-active .brain-ink-topic', 'Optik: Spiegel')
    await pg.press('.workspace-leaf.mod-active .brain-ink-topic', 'Enter')
    await pause(500)
    const optik = `Physik/${day} Physik Optik- Spiegel.mitschrift`
    assert((await paths()).includes(optik))
    await pause(2300)
    assert.equal(await pg.evaluate(async (p) => JSON.parse(await app.vault.adapter.read(p)).pages[0].s.length, optik), 1)
    // Next time the subject of this hour is on top, and the lesson of today goes on.
    await cmd('mitschreiben')
    assert.equal((await pick())[0], 'Physik')
    assert(await pg.isVisible('.brain-pick .sure'))
    await shot('fach-waehlen')
    await pg.click('.brain-pick .sure')
    await pause(400)
    assert.equal(await pg.evaluate(() => app.workspace.getActiveFile().path), optik)
    assert.equal((await paths()).length, 3)
    ok('ein Tipp auf das Fach, und die Mitschrift liegt richtig')

    await cmd('raum-mitschriften')
    await pause(700)
    const rows = () => pg.evaluate(() => [...document.querySelectorAll('.brain-lesson')].map((r) => r.querySelector('b').textContent))
    assert.equal((await rows()).length, 3)
    assert(await pg.evaluate(() => { const c = [...document.querySelectorAll('.brain-lesson')].find((r) => r.textContent.includes('Spiegel')).querySelector('canvas'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 120) n++; return n > 20 }), 'Vorschau ist leer')
    await shot('mitschriften')
    await pg.locator('.brain-lesson', { hasText: '22.' }).or(pg.locator('.brain-lesson', { hasText: 'Ohne Fach' })).last().locator('[aria-label="In ein anderes Fach"]').click()
    await pg.click('.brain-pick button:has-text("Mathe")')
    await pause(600)
    assert.equal((await paths()).filter((p) => p.startsWith('Mathe/')).length, 1)
    await pg.click('.brain-chips button:has-text("Physik")')
    await pause(400)
    assert.deepEqual(await rows(), ['Optik- Spiegel', 'Phy Heft'])
    ok('Mitschriften zeigt alles nach Fach, mit Vorschau, und räumt alte ein')

    const d = new Date()
    for (const q of [`${d.getDate()}.${d.getMonth() + 1}.`, 'spiegel', 'Physik Optik', d.toLocaleDateString('de-DE', { month: 'long' })]) {
      await cmd('raum-mitschriften')
      await pg.fill('.brain-input input', q)
      await pg.press('.brain-input input', 'Enter')
      await pg.waitForSelector('.brain-hit:has-text("Spiegel")')
    }
    ok('alte Mitschriften über Datum, Monat, Fach und Thema finden')

    // With a timetable it doesn't ask during a lesson. The clock of the page is set to a day of our choice.
    const clock = (t) => pg.evaluate((t) => { window.RealDate ??= Date; window.Date = class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(t) } } }, t)
    await pg.evaluate(() => { brain.settings.plan = 'Mi 08:05-08:55 Mathe\nUnsinn\nMi 09:00-10:50 deutsch\nMittwoch 10.50 – 11.40 Sport\nDo 9:00-9:50 Physik' })
    const starts = async (t) => {
      await pg.evaluate(() => document.querySelectorAll('.notice').forEach((n) => n.remove()))
      await clock(t)
      await cmd('mitschreiben')
      const asked = await pg.evaluate(() => !!document.querySelector('.brain-pick'))
      if (asked) { await pg.keyboard.press('Escape'); await pg.waitForSelector('.brain-pick', { state: 'detached' }) }
      return asked ? 'fragt' : pg.evaluate(() => app.workspace.getActiveFile().path)
    }
    for (const [t, want] of [['2026-12-02T08:30', 'Mathe/2026-12-02 Mathe'], ['2026-12-02T08:54', 'Mathe/2026-12-02 Mathe'], ['2026-12-02T08:57', 'Deutsch/2026-12-02 Deutsch'], ['2026-12-02T10:49', 'Deutsch/2026-12-02 Deutsch'], ['2026-12-02T11:00', 'fragt'], ['2026-12-02T07:30', 'fragt'], ['2026-12-03T08:52', 'Physik/2026-12-03 Physik'], ['2026-12-05T09:00', 'fragt']])
      assert.equal((await starts(t)).replace('.mitschrift', ''), want, t)
    // The lesson was swapped: one tap, and the note just started is in the other subject.
    await starts('2026-12-09T09:10')
    await pg.click('.notice:has-text("Deutsch laut Stundenplan")')
    await pg.click('.brain-pick button:has-text("Mathe")')
    await pause(500)
    const now = await paths()
    assert(now.includes('Mathe/2026-12-09 Mathe.mitschrift') && !now.some((p) => p.startsWith('Deutsch/2026-12-09')))
    await pg.evaluate(() => { window.Date = RealDate })
    ok('mit Stundenplan startet die Mitschrift ohne Nachfrage im richtigen Fach')
  },

  async fragen({ pg, ok, shot, cmd, pause, touch }) {
    await pg.evaluate(async () => { for (const s of ['Mathe', 'Physik', 'Deutsch', 'HWE']) { await app.vault.createFolder(s); await app.vault.create(`${s}/${s}.md`, `# ${s}`) } })
    await fill(pg)
    const gestern = iso(-1), blatt = JSON.stringify({ v: 1, paper: 'liniert', dark: false, pages: [{ h: 1414, s: [] }] })
    await pg.evaluate(async ([d, e, b]) => { await app.vault.create(`Physik/${d} Physik Wellen.mitschrift`, b); await app.vault.create(`HWE/${e} HWE Filter.mitschrift`, b) }, [gestern, iso(-6), blatt])
    await put(pg, 'Physik/Versuch.pdf', notebook('Versuch: Auslenkang', 'Pendal: Masse'))
    const file = () => pg.evaluate(() => app.workspace.getActiveFile()?.path)
    const home = async () => { await pg.evaluate(() => { app.workspace.getLeavesOfType('pdf').concat(app.workspace.getLeavesOfType('brain-ink'), app.workspace.getLeavesOfType('markdown')).forEach((l) => l.detach()) }); await cmd('raum-zentrale'); await pg.waitForFunction(() => document.querySelector('.brain-page.home:not(.asked) .brain-hero')) }
    const say = async (q) => { await pg.fill('.brain-hero input', q); await pg.press('.brain-hero input', 'Enter') }
    const opens = async (q, want) => { await home(); await say(q); await pg.waitForFunction((w) => app.workspace.getActiveFile()?.path === w, want).catch(async () => assert.fail(`${q}: ${await file()} statt ${want}`)) }
    await opens('Physik von gestern', `Physik/${gestern} Physik Wellen.mitschrift`)
    await opens('letzte Stunde HWE', `HWE/${iso(-6)} HWE Filter.mitschrift`)
    await put(pg, 'Mathe/Datenblatt.pdf', notebook('x')); await put(pg, 'Mathe/Am Mitschrift.pdf', notebook('y'))
    await opens('letzte Stunde Mathe', 'Mathe/Am Mitschrift.pdf')
    await opens('ich brauche mein Heft über Pendel', 'Physik/Versuch.pdf')
    await pg.waitForFunction(() => app.workspace.getMostRecentLeaf().view.viewer?.child?.pdfViewer?.pdfViewer?.currentPageNumber === 2)
    ok('sagen, was man braucht: die richtige Datei geht auf, auch auf der richtigen Seite')

    // She makes it first, then the cup stands on the counter. A tap is for people in a hurry.
    const h1 = () => pg.textContent('.brain-hero h1'), tall = () => pg.evaluate(() => document.querySelector('.brain-counter').getBoundingClientRect().top)
    await home()
    const frage = await h1(), top = await tall()
    await say('letzte Stunde HWE')
    await pg.waitForSelector('.brain-cafe.brews')
    assert.equal(await h1(), 'Einmal HWE, kommt sofort.')
    assert(Math.abs(await tall() - top) < 1, 'the counter does not jump')
    await shot('cafe-macht')
    await pg.waitForSelector('.brain-cafe.gives')
    assert.deepEqual([await h1(), await pg.textContent('.brain-found b'), await pg.$$eval('.brain-found', (x) => x.length)], ['Bitte sehr!', 'Filter', 1])
    await pg.waitForFunction(() => app.workspace.getActiveFile()?.path.startsWith('HWE/'))
    await pause(800)
    await pg.evaluate(() => { app.workspace.setActiveLeaf(app.workspace.getLeavesOfType('brain-room')[0], { focus: true }) })
    await pause(200)
    assert.deepEqual([await h1(), await pg.$$eval('.brain-found, .dive, .gives, .brews', (x) => x.length), await pg.isVisible('.brain-deck')], [frage, 0, true])
    await home()
    await say('letzte Stunde HWE')
    await pause(150)
    const t = Date.now()
    await touch('touchStart', [[590, 300]])
    await touch('touchEnd', [])
    await pg.waitForFunction(() => app.workspace.getActiveFile()?.path.startsWith('HWE/'))
    assert(Date.now() - t < 900, String(Date.now() - t))
    // Going away while she is busy cancels the order.
    await home()
    await say('letzte Stunde HWE')
    await pause(300)
    await cmd('raum-aufgaben')
    await pause(2600)
    assert(await pg.isVisible('.room-aufgaben') && !(await file())?.startsWith('HWE/'))
    await home()
    await say('letzte Stunde HWE')
    await pg.waitForFunction(() => app.workspace.getActiveFile()?.path.startsWith('HWE/'))
    ok('im Café bestellen: die Tasse kommt an den Tisch, ein Tipp kürzt ab')

    await home()
    await say('Physik')
    await pause(1500)
    await shot('frage-fach')
    assert.equal(await h1(), 'Physik, gern. Welche Größe?')
    assert.equal(await pg.textContent('.brain-found:has(.fresh) b'), 'Wellen', 'the newest is fresh')
    // Four sizes, and more pages never come in a smaller cup.
    const cups = await pg.evaluate(() => [...document.querySelectorAll('.brain-found')].map((b) => [b.querySelector('.size').textContent, b.querySelector('.cup').getBoundingClientRect().height, b.querySelector('b').textContent, b.querySelector('b').scrollWidth - b.querySelector('b').clientWidth]))
    assert.deepEqual(cups.map((c) => c[0]), ['S', 'M', 'L', 'XL'])
    assert(cups.every((c, i) => !i || c[1] > cups[i - 1][1]) && cups.every((c) => c[3] <= 0) && cups.some((c) => c[2] === 'Versuch'), JSON.stringify(cups))
    const pages = await pg.evaluate((n) => n.map((x) => brain.pdf.pages(app.vault.getFiles().find((f) => f.path.startsWith('Physik/') && f.basename.endsWith(x)))), cups.map((c) => c[2]))
    assert.deepEqual(pages, [...pages].sort((a, b) => a - b))
    await pg.click('.brain-found:has-text("Wellen")')
    await pg.waitForFunction(() => app.workspace.getActiveFile()?.path.includes('Wellen'))
    await home()
    await say('Quantencomputer')
    await pg.waitForSelector('.brain-hero h1:has-text("haben wir leider nicht")')
    await pg.click('.brain-answer .back')
    assert(await pg.isVisible('.brain-deck'))
    await say('meine Aufgaben')
    await pg.waitForSelector('.brain-nav .on:has-text("Aufgaben")')
    await home()
    await say('Physik Test')
    await pg.waitForSelector('.room-lernen h1:has-text("Physik Test")')
    await home()
    await say('HÜ Mathe Nr. 5 bis morgen')
    await pg.waitForSelector('.modal .brain-said:has-text("Mathe")')
    assert.equal(await pg.inputValue('.modal .brain-date'), iso(1))
    await pg.click('.modal .brain-input button')
    await pg.waitForSelector('.brain-deck .brain-task:has-text("HÜ Mathe Nr. 5")', { timeout: 1500 })
    ok('Fach zeigt die neuesten, Räume, Tests und Hausübungen gehen auch, neue Aufgaben stehen sofort da')

    // What it asks depends on the time.
    const clock = (t) => pg.evaluate((t) => { window.RealDate ??= Date; window.Date = class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(t) } } }, t)
    await pg.evaluate(() => { brain.settings.plan = 'Mi 08:00-08:50 HWE\nMi 09:00-09:50 Physik' })
    for (const [t, want, main] of [['2026-12-02T08:20', 'Du hast gerade HWE.', 'HWE mitschreiben'], ['2026-12-02T08:52', 'Gleich hast du Physik.', 'Physik mitschreiben'], ['2026-12-02T06:30', 'Um 08:00 hast du HWE.', 'Mitschreiben']]) {
      await clock(t)
      await pg.evaluate(() => app.workspace.trigger('layout-change'))
      await pause(500)
      assert.deepEqual(await pg.evaluate(() => [document.querySelector('.brain-hero h1').textContent, document.querySelector('.brain-hero .main').textContent]), [want, main], t)
    }
    await clock('2026-12-02T08:20')
    await pg.evaluate(() => app.workspace.trigger('layout-change'))
    await pause(300)
    await shot('frage-stunde')
    await pg.click('.brain-hero .main')
    await pause(600)
    assert.equal(await file(), 'HWE/2026-12-02 HWE.mitschrift')
    await pg.evaluate(() => { window.Date = RealDate })
    ok('in der Stunde fragt Brain nach diesem Fach und legt die Mitschrift dort an')
  },

  async lasso({ pg, ok, shot, cmd, pause, pen }) {
    await fill(pg)
    await cmd('mitschreiben')
    await pg.waitForSelector('.brain-ink-page canvas.base')
    await pause(300)
    const v = `app.workspace.getLeavesOfType('brain-ink')[0].view`
    const b = await pg.locator('.brain-ink-page').first().boundingBox()
    const at = (pts) => pts.map(([x, y]) => [b.x + x, b.y + y])
    const line = (x, y) => pen(at([[x, y], [x + 40, y], [x + 80, y]]))
    await line(150, 150); await line(150, 180); await line(150, 400)
    const s = () => pg.evaluate(`${v}.doc.pages[0].s.map((s) => [Math.round(s.p[0]), Math.round(s.p[1]), Math.round(s.p.at(-3)), s.w])`)
    const k = 1000 / b.width, first = await s(), near = (a, b, d = 4) => Math.abs(a - b) <= d
    const tool = (n) => pg.click(`.brain-ink-bar [aria-label="${n}"]`), act = (n) => pg.click(`.brain-act:has-text("${n}")`)
    await tool('Lasso')
    const around = at([[120, 130], [260, 125], [270, 200], [250, 210], [120, 205], [118, 140]])
    await pen(around)
    await pg.waitForSelector('.brain-ink-frame')
    await shot('lasso')
    // Move: two strokes go along, the third stays.
    await pen(at([[190, 165], [230, 200], [290, 265]]))
    let now = await s()
    assert.equal(now.length, 3)
    assert.deepEqual(now[0], first[2])
    assert(near(now[1][0], first[0][0] + 100 * k) && near(now[1][1], first[0][1] + 100 * k), JSON.stringify([first, now]))
    await tool('Rückgängig')
    assert.deepEqual(await s(), first)
    ok('einkreisen und verschieben, und wieder zurück')
    // Resize at the corner.
    await pen(around)
    const c = await pg.locator('.brain-ink-frame div').boundingBox(), x = c.x + c.width / 2, y = c.y + c.height / 2
    await pen([[x, y], [x + 40, y + 15], [x + 80, y + 30]])
    now = await s()
    assert(near(now[1][0], first[0][0]) && now[1][2] - now[1][0] > (first[0][2] - first[0][0]) * 1.6 && now[1][3] > first[0][3], JSON.stringify([first, now]))
    await tool('Rückgängig')
    // Copy, delete, and put it into another note.
    await pen(around)
    await act('Kopieren')
    await act('Löschen')
    assert.equal((await s()).length, 1)
    await act('Einfügen')
    assert.equal((await s()).length, 3)
    await pause(2300)
    assert.equal(await pg.evaluate(`app.vault.adapter.read(${v}.file.path).then((t) => JSON.parse(t).pages[0].s.length)`), 3)
    // A tap takes one stroke. A negative pointer id, as the iPad gives, works as well.
    await pg.evaluate(() => { const g = Object.getOwnPropertyDescriptor(PointerEvent.prototype, 'pointerId').get; Object.defineProperty(PointerEvent.prototype, 'pointerId', { get() { return -1000 - g.call(this) } }); Element.prototype.setPointerCapture = () => {} })
    await pen(at([[190, 400], [190, 400]]))
    await act('Ausschneiden')
    assert.equal((await s()).length, 2)
    await tool('Stift')
    await line(300, 500)
    assert.equal((await s()).length, 3)
    ok('größer ziehen, kopieren, löschen, einfügen, ein Tipp nimmt einen Strich')
  },

  async werkzeug({ pg, ok, shot, cmd, pause, pen, touch }) {
    await fill(pg)
    await cmd('mitschreiben')
    await pg.waitForSelector('.brain-ink-page canvas.base')
    await pg.evaluate(() => { window.resizeTo(1180, 1240); app.workspace.getLeavesOfType('brain-ink')[0].view.setZoom(0.62, 0, 0) })
    await pause(700)
    const v = `app.workspace.getLeavesOfType('brain-ink')[0].view`, js = (x) => pg.evaluate(x)
    const tool = (n) => pg.click(`.brain-ink-bar [aria-label="${n}"]`)
    const b = await pg.locator('.brain-ink-page').first().boundingBox(), k = b.width / 1000
    // From here on everything is in units of the page.
    const at = (pts) => pts.map(([x, y]) => [b.x + x * k, b.y + y * k])
    const s = () => js(`${v}.doc.pages[0].s.map((s) => ({ t: s.t, c: s.c, w: s.w, p: s.p }))`)
    const box = (p) => { const x = p.filter((_, i) => i % 3 === 0), y = p.filter((_, i) => i % 3 === 1); return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)] }
    const near = (a, b, d) => assert(a.every((x, i) => Math.abs(x - b[i]) <= d), `${a} statt ${b}`)
    const path = (...c) => c.slice(1).flatMap(([x, y], i) => Array.from({ length: 15 }, (_, n) => [c[i][0] + ((x - c[i][0]) * n) / 15 + Math.sin(n) * 2, c[i][1] + ((y - c[i][1]) * n) / 15 + Math.cos(n) * 2])).concat([c.at(-1)])

    // ---------- the precise eraser ----------
    await pen(at([[100, 200], [500, 200], [900, 200]]))
    await tool('Radierer')
    await pen(at([[400, 150], [400, 250]]))
    let l = await s()
    assert.equal(l.length, 2)
    near([...box(l[0].p), ...box(l[1].p)], [100, 200, 384, 200, 416, 200, 900, 200], 4)
    await pg.click('[aria-label="Radierer groß"]')
    await pen(at([[700, 150], [700, 250]]))
    l = await s()
    assert.equal(l.length, 3)
    near([box(l[1].p)[2], box(l[2].p)[0]], [670, 730], 4)
    await pause(200)
    assert(await js(`(() => { const c = document.querySelector('canvas.base'), z = c.width / 1000, d = (x) => c.getContext('2d').getImageData(x * z, 200 * z, 1, 1).data[0]; return d(300) < 90 && d(700) > 200 && d(400) > 200 })()`))
    await tool('Rückgängig')
    await tool('Rückgängig')
    assert.equal((await s()).length, 1)
    await tool('Rückgängig')
    assert.equal((await s()).length, 0)
    ok('der genaue Radierer nimmt nur weg, was er berührt')

    // ---------- shapes ----------
    await tool('Stift')
    const draw = async (pts, then) => { await pen(at(pts), 'pen', 750, then && at(then)); await pause(120); return (await s()).at(-1).p }
    const round = Array.from({ length: 60 }, (_, i) => [300 + Math.cos(i / 9.4) * (100 + 6 * Math.sin(i)), 400 + Math.sin(i / 9.4) * (104 - 5 * Math.cos(i))])
    let p = await draw(path([100, 100], [500, 112]))
    assert.equal(p.length, 6)
    near([p[1], p[4]], [p[1], p[1]], 0)
    p = await draw(round)
    const [cx, cy, r] = [(box(p)[0] + box(p)[2]) / 2, (box(p)[1] + box(p)[3]) / 2, (box(p)[2] - box(p)[0]) / 2]
    assert(p.every((x, i) => i % 3 || Math.abs(Math.hypot(x - cx, p[i + 1] - cy) - r) < 0.5))
    near([cx, cy, r], [300, 400, 102], 8)
    p = await draw(path([600, 300], [900, 308], [894, 500], [604, 494], [598, 306]))
    assert.equal(p.length / 3, 8)
    near(box(p), [601, 304, 897, 497], 8)
    assert(p.every((x, i) => i % 3 === 2 || box(p).some((e) => Math.abs(e - x) < 0.2)))
    p = await draw(path([300, 600], [450, 850], [150, 846], [296, 604]))
    assert.equal(new Set(p.map((x, i) => (i % 3 ? '' : `${x} ${p[i + 1]}`)).filter(Boolean)).size, 3)
    // Without lifting the pencil, the shape can still be pulled larger.
    p = await draw(round.map(([x, y]) => [x + 400, y + 350]), [[850, 750], [900, 750]])
    assert(box(p)[2] - box(p)[0] > 370, String(box(p)))
    // A short rest is enough, going on at once is not.
    await pen(at(path([100, 60], [400, 64])), 'pen', 400)
    assert.equal((await s()).at(-1).p.length, 6)
    await tool('Rückgängig')
    // Letters and quick strokes stay as they were written.
    const n = (await s()).length
    p = await draw(round.map(([x, y]) => [100 + (x - 300) / 6, 950 + (y - 400) / 6]))
    assert(p.length > 90)
    await pen(at(path([500, 950], [800, 958])))
    assert((await s()).at(-1).p.length > 20 && (await s()).length === n + 2)
    await tool('Rückgängig')
    await tool('Rückgängig')
    await shot('formen-stift')
    ok('Linie, Kreis, Rechteck und Dreieck rasten beim Halten ein, Buchstaben nicht')

    // ---------- pens ----------
    await tool('Neuer Stift')
    await pg.fill('.brain-ink-panel input[type=color]', '#ff00aa')
    await pg.fill('.brain-ink-panel input[type=range]', '9')
    await shot('stift-farbe')
    const under = await pg.evaluate(() => [document.querySelector('.brain-ink-bar').getBoundingClientRect().bottom, document.querySelector('.brain-ink-panel').getBoundingClientRect().top])
    assert(under[1] >= under[0] - 2, 'das Farbfeld verdeckt die Leiste')
    await pg.click('.brain-ink-panel button:has-text("Fertig")')
    await pen(at([[500, 950], [700, 950]]))
    l = (await s()).at(-1)
    assert.deepEqual([l.c, l.w], ['#ff00aa', 9])
    await tool('Stift 2')
    await pen(at([[500, 980], [700, 980]]))
    assert.deepEqual([(await s()).at(-1).c, (await s()).at(-1).w], ['#1f6feb', 4])
    await pause(800)
    assert.equal(await js(`app.vault.adapter.read('.obsidian/plugins/brain-zentrale/data.json').then((t) => JSON.parse(t).ink.pen.length)`), 6)
    await tool('Stift 6')
    await tool('Farbe und Stärke ändern')
    await pg.click('.brain-ink-panel button:has-text("Stift entfernen")')
    assert.equal(await pg.locator('.brain-pen').count(), 5)
    ok('eigene Stifte mit Farbe und Stärke bleiben gespeichert')

    // ---------- typed text ----------
    await tool('Text')
    const click = async (x, y) => { const [[a, c]] = at([[x, y]]); await pg.mouse.click(a, c) }
    const x = () => js(`${v}.doc.pages[0].x ?? []`)
    await click(100, 1050)
    await pg.keyboard.type('Ohmsches Gesetz: Spannung ist Widerstand mal Strom, und zwar überall')
    const field = await pg.locator('.brain-ink-text').boundingBox()
    const g = await pg.locator('.brain-ink-text .size').boundingBox()
    await pen([[g.x + 17, g.y + 17], [g.x - 60 * k + 17, g.y + 17]], 'mouse')
    await shot('text')
    await click(600, 1300)
    assert.equal(await pg.locator('.brain-ink-text').count(), 0)
    let t = await x()
    assert.equal(t.length, 1)
    near([t[0].x, t[0].w], [100, 400], 3)
    await pause(200)
    const ink = `(() => { const c = document.querySelector('canvas.base'), z = c.width / 1000, t = ${v}.doc.pages[0].x[0], d = c.getContext('2d').getImageData(t.x * z, t.y * z, t.w * z, 100 * z).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 90) n++; return n })()`
    assert((await js(ink)) > 200 && field.width > 100)
    // Tapped again it can be changed; without letters it goes away, and undo brings it back.
    await click(150, 1052)
    assert.equal(await pg.inputValue('.brain-ink-text textarea'), t[0].t)
    await pg.keyboard.press('End')
    await tool('Fett')
    await pg.keyboard.type('!')
    assert((await pg.inputValue('.brain-ink-text textarea')).includes('!'))
    await pg.fill('.brain-ink-text textarea', 'R in Ω')
    await pg.click('.brain-act:has-text("Fertig")')
    t = await x()
    assert.deepEqual([t.length, t[0].t, t[0].b], [1, 'R in Ω', true])
    await click(110, 1052)
    await tool('Text löschen')
    assert.equal((await x()).length, 0)
    await tool('Rückgängig')
    await click(100, 1200)
    await pg.keyboard.type('Zweipoltheorie')
    await tool('Stift')
    await click(100, 1300)
    assert.equal((await x()).length, 2)
    // With any other tool a tap opens a text too, and afterwards that tool is back.
    await pause(700)
    const now = () => js(`${v}.tool`), typing = () => pg.locator('.brain-ink-text').count()
    const dot = async (x, y) => { await pen(at([[x, y], [x, y]])); await pause(120) }
    for (const name of ['Stift', 'Textmarker', 'Radierer', 'Lasso']) {
      await tool(name)
      const [was, n] = [await now(), (await s()).length]
      await pause(650)
      await dot(130, 1202)
      assert.deepEqual([await typing(), await now(), (await s()).length], [1, 'text', n], name)
      await pg.click('.brain-act:has-text("Fertig")')
      assert.deepEqual([await typing(), await now()], [0, was], name)
    }
    // The pencil can go on writing next to an open text at once, also across a text, and a dot right after writing is a dot.
    await tool('Stift')
    await pause(650)
    await dot(130, 1202)
    const m = (await s()).length
    await pen(at([[600, 1250], [700, 1250], [800, 1250]]))
    assert.deepEqual([await typing(), await now(), (await s()).length], [0, 'pen', m + 1])
    await dot(130, 1202)
    assert.deepEqual([await typing(), (await s()).length], [0, m + 2])
    await pause(650)
    await pen(at([[100, 1202], [200, 1204], [300, 1202]]))
    assert.deepEqual([await typing(), (await s()).length], [0, m + 3])
    // A finger, which only scrolls otherwise, opens it as well.
    await pause(1100)
    await touch('touchStart', at([[130, 1202]]))
    await touch('touchEnd', [])
    await pause(300)
    assert.deepEqual([await typing(), (await s()).length], [1, m + 3])
    await pg.click('.brain-act:has-text("Fertig")')
    for (let i = 0; i < 3; i++) await tool('Rückgängig')
    assert.deepEqual([(await x()).length, (await s()).length], [2, m])
    await pause(2300)
    const file = await js(`${v}.file.path`)
    assert.equal(await js(`app.vault.adapter.read('${file}').then((t) => JSON.parse(t).pages[0].x.length)`), 2)
    await cmd('raum-mitschriften')
    await pg.fill('.workspace-leaf.mod-active input', 'Zweipoltheorie')
    await pg.waitForFunction(() => document.querySelector('.workspace-leaf.mod-active').innerText.includes('Mitschrift'))
    await js(`app.workspace.setActiveLeaf(app.workspace.getLeavesOfType('brain-ink')[0], { focus: true })`)
    ok('getippter Text: umbrechen, ändern, löschen, speichern, mit jedem Werkzeug antippen')

    await js(`${v}.insert(app.vault.getAbstractFileByPath('Physik/Skript.pdf'))`)
    await pause(700)
    // In an exported PDF it can be searched, and signs its font doesn't know are still visible.
    await pg.click('.workspace-leaf.mod-active .brain-ink-bar [aria-label="Mehr"]')
    await pg.click('.menu-item:has-text("Als PDF teilen")')
    await pg.click('.modal button:has-text("In Dateien sichern")')
    await pg.waitForFunction(() => app.vault.getFiles().some((f) => f.path.startsWith('Brain-Export/') && f.extension === 'pdf'))
    const seen = await pg.evaluate(async () => {
      const d = await window.pdfjsLib.getDocument({ data: await app.vault.adapter.readBinary(app.vault.getFiles().find((f) => f.path.startsWith('Brain-Export/')).path) }).promise
      const p = await d.getPage(1), vp = p.getViewport({ scale: 1000 / p.getViewport({ scale: 1 }).width }), c = document.createElement('canvas')
      c.width = vp.width; c.height = vp.height
      await p.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise
      const dark = ({ x, y, z }) => { const d = c.getContext('2d').getImageData(x, y, 90, z * 1.25).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 110) n++; return n }
      return { text: (await p.getTextContent()).items.map((i) => i.str).join(' '), dark: app.workspace.getLeavesOfType('brain-ink')[0].view.doc.pages[0].x.map(dark) }
    })
    assert(seen.text.includes('Zweipoltheorie') && seen.dark.every((n) => n > 60), JSON.stringify(seen))
    await pg.keyboard.press('Escape')
    await pg.waitForSelector('.modal', { state: 'detached' })
    ok('getippter Text ist im PDF durchsuchbar, auch Ω kommt an')

    // ---------- all pages ----------
    const what = () => js(`${v}.doc.pages.map((p) => p.bg ? 'pdf' + p.bg.page : p.s.length ? 'ink' : 'leer')`)
    assert.deepEqual(await what(), ['ink', 'pdf1', 'pdf2'])
    await tool('Alle Seiten')
    await pg.waitForFunction(() => [...document.querySelectorAll('.brain-leaf canvas')].filter((c) => c.width).length === 3)
    await pause(300)
    await shot('seiten')
    const menu = async (i, item) => { await pg.click(`[aria-label="Seite ${i}: mehr"]`); await pg.click(`.menu-item:has-text("${item}")`); await pause(150) }
    await menu(1, 'Nach hinten')
    assert.deepEqual(await what(), ['pdf1', 'ink', 'pdf2'])
    await menu(2, 'Kopieren')
    await menu(1, 'Leere Seite danach')
    assert.deepEqual(await what(), ['pdf1', 'leer', 'ink', 'ink', 'pdf2'])
    await menu(2, 'Löschen')
    // Held and dragged from the end to the front.
    const mid = async (i) => { const q = await pg.locator('.brain-leaf .open').nth(i).boundingBox(); return [q.x + q.width / 2, q.y + q.height / 2] }
    const [from, to] = [await mid(3), await mid(0)]
    await pg.mouse.move(...from)
    await pg.mouse.down()
    await pause(400)
    await pg.mouse.move(...to, { steps: 12 })
    await pg.mouse.up()
    await pause(150)
    assert.deepEqual(await what(), ['pdf2', 'pdf1', 'ink', 'ink'])
    // A copy is its own page.
    await pg.click('[aria-label="Seite 4 öffnen"]')
    await pause(500)
    assert(!(await pg.$('.modal')))
    assert.equal(await js(`${v}.current()`), 3)
    await js(`(() => { const x = ${v}; x.change(x.doc.pages[3], []) })()`)
    assert((await js(`${v}.doc.pages[2].s.length`)) > 0)
    for (let i = 0; i < 6; i++) await pg.click('.workspace-leaf.mod-active [aria-label="Rückgängig"]')
    assert.deepEqual(await what(), ['ink', 'pdf1', 'pdf2'])
    ok('Seiten ansehen, umsortieren, kopieren, einfügen und löschen')

    // Upright, every tool can still be reached.
    await pg.evaluate(() => window.resizeTo(834, 1194))
    await pause(600)
    await shot('leiste-hoch')
  },

  async pdfs({ pg, ok, shot, cmd, pause, pen }) {
    await fill(pg)
    await pg.evaluate(async () => { await app.vault.create('Physik/Physik.md', '# Physik'); await brain.openFile(app.vault.getAbstractFileByPath('Physik/Skript.pdf')) })
    await pg.click('.workspace-leaf.mod-active .brain-write')
    await pg.waitForSelector('.workspace-leaf.mod-active .brain-ink-page canvas.base')
    await pause(800)
    const note = await pg.evaluate(() => app.workspace.getActiveFile().path)
    assert.equal(note, `Physik/${iso(0)} Physik Skript.mitschrift`)
    const b = await pg.locator('.workspace-leaf.mod-active .brain-ink-page').first().boundingBox()
    await pen([[200, 300], [300, 320], [420, 300]].map(([x, y]) => [b.x + x, b.y + y]))
    await pg.click('.workspace-leaf.mod-active [aria-label="Textmarker"]')
    await pen([[100, 100], [250, 100], [400, 100]].map(([x, y]) => [b.x + x, b.y + y]))
    await pause(2300)
    await shot('auf-pdf')
    await cmd('raum-mitschriften')
    await pg.click('.brain-chips button:has-text("Physik")')
    await pg.click('.brain-lesson:has-text("Skript"):has(.pdf) .brain-btn')
    await pause(700)
    assert.equal(await pg.evaluate(() => app.workspace.getActiveFile().path), note)
    assert.equal(await pg.evaluate(() => app.vault.getFiles().filter((f) => f.extension === 'mitschrift').length), 1)
    ok('auf eine PDF schreiben, beim zweiten Mal geht es in derselben Mitschrift weiter')

    await pg.click('.workspace-leaf.mod-active .brain-ink-bar [aria-label="Mehr"]')
    await pg.click('.menu-item:has-text("Als PDF teilen")')
    await pg.click('.modal button:has-text("In Dateien sichern")')
    await pg.waitForFunction(() => app.vault.getFiles().some((f) => f.path.startsWith('Brain-Export/') && f.extension === 'pdf'))
    const get = (p) => pg.evaluate(async (p) => { const b = new Uint8Array(await app.vault.adapter.readBinary(p)); let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s) }, p).then((s) => Buffer.from(s, 'base64'))
    const out = await pg.evaluate(() => app.vault.getFiles().find((f) => f.path.startsWith('Brain-Export/')).path)
    fs.writeFileSync(path.join(__dirname, 'out/export.pdf'), await get(out))
    // Same picture as on the page: rendered by Obsidian's own PDF engine, ink where the pen was, text still text.
    const seen = await pg.evaluate(async (p) => {
      const js = await window.pdfjsLib.getDocument({ data: await app.vault.adapter.readBinary(p) }).promise
      const pg1 = await js.getPage(1), vp = pg1.getViewport({ scale: 1000 / pg1.getViewport({ scale: 1 }).width }), c = document.createElement('canvas')
      c.width = vp.width; c.height = vp.height
      await pg1.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise
      const doc = app.workspace.activeLeaf.view.doc, px = (s) => { const i = s.t === 'pen' ? s.p.length - 3 : 3 * Math.floor(s.p.length / 6); return [...c.getContext('2d').getImageData(s.p[i], s.p[i + 1], 1, 1).data].slice(0, 3) }
      return { pages: js.numPages, text: (await pg1.getTextContent()).items.map((i) => i.str).join(' '), ink: doc.pages[0].s.map(px) }
    }, out)
    assert.equal(seen.pages, 2)
    assert(seen.text.includes('Resonanzkatastrophe'))
    assert(Math.min(...seen.ink[0]) < 120 && Math.min(...seen.ink[1]) < 235 && Math.max(...seen.ink[1]) > 200, JSON.stringify(seen.ink))
    ok('als PDF teilen: Schrift sitzt, Text bleibt Text')

    await pg.keyboard.press('Escape')
    await pg.waitForSelector('.modal', { state: 'detached' })
    await cmd('sichern')
    await pg.click('.modal button:has-text("Sichern")')
    await pg.waitForSelector('.modal:has-text("Fertig (")', { timeout: 20000 })
    const zip = await pg.evaluate(async () => (await app.vault.adapter.list('Brain-Export')).files.find((f) => f.endsWith('.zip')))
    const tmp = fs.mkdtempSync(path.join(require('os').tmpdir(), 'brain-zip-'))
    try {
      fs.writeFileSync(path.join(tmp, 'a.zip'), await get(zip))
      const sh = (c, a) => require('child_process').execFileSync(c, a, { encoding: 'utf8' })
      assert(sh('unzip', ['-t', path.join(tmp, 'a.zip')]).includes('No errors'))
      sh('unzip', ['-q', path.join(tmp, 'a.zip'), '-d', tmp])
      assert(fs.readFileSync(path.join(tmp, 'Physik/Dämpfung.md'), 'utf8').startsWith('# Dämpfung'))
      assert.deepEqual(fs.readFileSync(path.join(tmp, 'Physik/Skript.pdf')), await get('Physik/Skript.pdf'))
      assert(fs.readFileSync(path.join(tmp, `Mitschriften als PDF/${note.replace('mitschrift', 'pdf')}`)).subarray(0, 5).toString() === '%PDF-')
      assert(!fs.existsSync(path.join(tmp, 'Brain-Export')))
    } finally { fs.rmSync(tmp, { recursive: true }) }
    ok('Alles sichern: eine heile ZIP, Mitschriften auch als PDF')
    await pg.keyboard.press('Escape')
  },

  async lernen({ pg, ok, shot, cmd, pause }) {
    await pg.evaluate(async () => { await app.vault.createFolder('Physik'); await app.vault.create('Physik/Physik.md', '# Physik') })
    await fill(pg)
    await cmd('raum-aufgaben')
    const text = () => pg.textContent('.workspace-leaf.mod-active .brain-body')
    await pg.fill('.brain-input input', `Physik Schularbeit am ${iso(5).split('-').reverse().map(Number).slice(0, 2).join('.')}.`)
    assert.deepEqual([await pg.inputValue('.brain-date'), await pg.isChecked('.brain-form input[type=checkbox]')], [iso(5), true])
    await shot('aufgabe-erkannt')
    await pg.press('.brain-input input', 'Enter')
    await pg.waitForSelector('.brain-card:has-text("Tests") .brain-task:has-text("Physik Schularbeit")', { timeout: 1500 })
    ok('ein Satz genügt: Datum, Fach und Test werden erkannt')
    // Right after that Brain asks what is on it.
    for (const x of ['Skript', 'Wellen', 'Optik', 'Resonanz', 'Schwingungen']) await pg.click(`.modal .brain-task:has-text("${x}") input[type=checkbox]`)
    await pg.click('.modal button:has-text("Lernplan machen")')
    await pg.click('.modal button:has-text("Passt")')
    await cmd('raum-lernen')
    await pg.click('.brain-lesson:has-text("Schularbeit")')
    await pg.waitForSelector('.brain-task:has-text("alles wiederholen")', { timeout: 2000 })
    await shot('lernen')
    const plan = await pg.evaluate((d) => app.vault.adapter.read(`Physik/Lernplan Physik Schularbeit ${d}.md`), iso(5))
    const days = [...plan.matchAll(/📅 (\S+)/g)].map((m) => m[1])
    assert(days.length >= 3 && days.at(-1) === iso(4) && days.every((d) => d >= iso(0) && d <= iso(4)), days.join())
    assert(plan.includes('[[Physik/Skript.pdf|Skript]]') && !plan.includes('Heft') && plan.split('- [ ]').at(-1).includes('wiederholen'))
    ok('Lernplan verteilt die Unterlagen auf die Tage bis zum Test')

    await pg.evaluate(() => { window.copied = ''; navigator.clipboard.writeText = async (t) => { window.copied = t } })
    await pg.click('button:has-text("Mehr mit Claude machen")')
    await pg.click('.modal button:has-text("Kopieren"):not(:disabled)')
    const order = await pg.evaluate(() => copied)
    assert(order.includes('Resonanzkatastrophe') && order.includes('Frage :: Antwort') && !order.includes('## Heft'))
    await pg.fill('.modal textarea', 'Hier sind deine Karten:\n```\n1. Was ist Resonanz? :: Mitschwingen bei der Eigenfrequenz\nFormel für T? :: $T = 1/f$\nWas ist f? :: doppelt\n```\nViel Erfolg!')
    assert((await pg.textContent('.modal')).includes('3 Karten erkannt.'))
    await pg.click('.modal button:has-text("Karten speichern")')
    await pause(500)
    assert((await pg.evaluate((d) => app.vault.adapter.read(`Physik/Lernkarten Physik Schularbeit ${d}.md`), iso(5))).endsWith('\n\nWas ist Resonanz? :: Mitschwingen bei der Eigenfrequenz\nFormel für T? :: $T = 1/f$\n'))
    assert((await text()).includes('4 Karten in Physik'))
    await pg.click('button:has-text("Alle üben")')
    for (let i = 0; i < 4; i++) {
      if (i === 3) { await pg.evaluate(() => void app.vault.create('Physik/Nebenbei.md', 'neu')); await pause(1800) } // a change while practising
      await pg.click('text=Antwort zeigen'); await pg.click('text=Gewusst')
    }
    await pause(300)
    await pg.evaluate(() => app.workspace.trigger('layout-change'))
    await pause(700)
    assert(await pg.isVisible('.brain-flash:has-text("Für heute fertig.")'))
    ok('Lernkarten kommen über die Claude-App, doppelte bleiben weg')
    // Many cards: twenty a day, those for the next test first.
    await pg.evaluate(async () => {
      const q = (s, n) => Array.from({ length: n }, (_, i) => `${s} Frage ${i} :: Antwort ${i}`).join('\n')
      if (!app.vault.getAbstractFileByPath('Geschichte')) await app.vault.createFolder('Geschichte')
      await app.vault.create('Geschichte/Viele.md', q('Geschichte', 30))
      await app.vault.create('Physik/Viele.md', q('Physik', 15))
      Object.assign(brain.settings, { cards: {}, known: { day: '', n: 0, more: 0 } })
    })
    await pause(900)
    await cmd('raum-aufgaben'); await cmd('raum-lernen')
    await pg.click('button:has-text("Alle Tests")')
    await pg.waitForSelector('.brain-dim.lead:has-text("Heute 20 Karten, der nächste Test zuerst.")')
    const seen = []
    for (let i = 0; i < 20; i++) { seen.push(await pg.textContent('.brain-flash .face')); await pg.click('text=Antwort zeigen'); await pg.click('text=Gewusst') }
    assert(seen.slice(0, 15).every((t) => !t.includes('Geschichte')) && seen.some((t) => t.includes('Geschichte')), seen.join())
    await pg.waitForSelector('.brain-flash:has-text("Für heute fertig.")')
    await cmd('raum-aufgaben'); await cmd('raum-lernen')
    await pg.waitForSelector('.brain-flash:has-text("Für heute fertig.")')
    await pg.click('.brain-flash button:has-text("üben")')
    await pg.click('text=Antwort zeigen')
    ok('höchstens 20 Lernkarten am Tag, der nächste Test zuerst')
  },

  async planen({ pg, ok, shot, cmd, pause }) {
    const clock = (t) => pg.evaluate((t) => { window.RealDate ??= Date; window.Date = class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(t) } } }, t)
    const seiten = (n) => Array.from({ length: n }, (_, i) => `Seite ${i + 1}`)
    await pg.evaluate(async () => { for (const s of ['Mathe', 'Physik']) { await app.vault.createFolder(s); await app.vault.create(`${s}/${s}.md`, `# ${s}`) } })
    await put(pg, 'Mathe/Am Mitschrift.pdf', notebook(...seiten(30))); await put(pg, 'Mathe/Alt.pdf', notebook(...seiten(5))); await put(pg, 'Physik/Phy Mitschrift.pdf', notebook(...seiten(6)))
    await clock('2026-12-02T08:20') // a Wednesday
    await pg.evaluate(() => { brain.settings.plan = 'Mi 08:00-13:00 Mathe\nDo 08:00-18:00 Physik\nFr 08:00-13:00 Physik\nMo 08:00-13:00 Physik\nDi 08:00-13:00 Mathe' })
    await cmd('raum-zentrale')
    const satz = async (t) => { await pg.fill('.modal .brain-input input', t); await pg.press('.modal .brain-input input', 'Enter') }
    await pg.click('.brain-act:has-text("Hausübung")')
    await satz('HÜ Physik Protokoll bis 7.12.')
    await pause(500)
    await pg.click('.brain-act:has-text("Test")')
    await satz('Mathe Test') // without a day it asks for one
    await pause(200)
    assert(await pg.locator('.modal .brain-date').isVisible())
    await satz('Mathe Test am 9.12.')
    const zeile = (n) => `.modal .brain-task:has(.name:text-is("${n}"))`
    await pg.click(`${zeile('Am Mitschrift')} input[type=checkbox]`)
    await pg.fill(`${zeile('Am Mitschrift')} .pages`, '3-26')
    await pg.fill('.brain-topics', 'Grenzwerte, Ableitung, Integral')
    await pause(200)
    assert((await pg.textContent('.modal .brain-said.sum')).startsWith('24 Seiten'), await pg.textContent('.modal .brain-said.sum'))
    const [chooser] = await Promise.all([pg.waitForEvent('filechooser'), pg.click('.modal button:has-text("Neu vom iPad")')])
    await chooser.setFiles({ name: 'Angabe.pdf', mimeType: 'application/pdf', buffer: Buffer.from(notebook(...seiten(4)), 'base64') })
    await pg.waitForSelector(zeile('Angabe'))
    await shot('test-inhalt')
    await pg.click('.modal button:has-text("Lernplan machen")')
    await pg.waitForSelector('.brain-day')
    await shot('test-plan')
    assert((await pg.textContent('.modal')).includes('lange Schule') && (await pg.textContent('.modal')).includes('Protokoll'))
    await pg.click('.modal button:has-text("Passt")')
    const lies = async (p) => (await pg.evaluate((p) => app.vault.adapter.read(p), p)).split('\n').filter((l) => l.startsWith('- [') && l.includes('📅')).map((l) => ({ l, done: l.startsWith('- [x]'), min: +(/\((\d+) min\)/.exec(l)?.[1] ?? 0), day: /📅 (\S+)/.exec(l)[1],
      pages: [...l.matchAll(/\[\[Mathe\/Am Mitschrift\.pdf[^|]*\|Am Mitschrift S\. (\d+)(?:–(\d+))?\]\]/g)].flatMap((m) => Array.from({ length: +(m[2] ?? m[1]) - m[1] + 1 }, (_, i) => +m[1] + i)) }))
    const M = 'Mathe/Lernplan Mathe Test 2026-12-09.md', alle = Array.from({ length: 24 }, (_, i) => i + 3)
    let p = await lies(M)
    const am = (d) => p.filter((x) => x.day === d && !x.l.includes('wiederholen')).reduce((n, x) => n + x.min, 0)
    assert.deepEqual(p.flatMap((x) => x.pages), alle)
    assert(p.some((x) => x.l.includes('Angabe')) && p.some((x) => x.l.includes('Grenzwerte')))
    assert.equal(p.at(-1).day, '2026-12-08'); assert(p.at(-1).l.includes('wiederholen'))
    // Saturday is free, Sunday has the homework for Monday, and Thursday is a long day at school.
    assert(am('2026-12-05') > am('2026-12-06') && am('2026-12-05') > am('2026-12-03'), JSON.stringify(p.map((x) => [x.day, x.min])))
    ok('Test eintragen fragt nach dem Inhalt, volle Tage bekommen weniger')

    // One step is done, one line was written by hand, and an earlier test comes in between.
    const saturday = am('2026-12-05'), first = p[0]
    await pg.evaluate(async ([m, l]) => app.vault.process(app.vault.getAbstractFileByPath(m), (d) => d.replace(l, l.replace('- [ ]', '- [x]')) + '- [ ] Oma fragen\n'), [M, first.l])
    await pg.click('.brain-act:has-text("Test")')
    await satz('Physik Test am 7.12.')
    await pg.click(`${zeile('Phy Mitschrift')} input[type=checkbox]`)
    await pg.click('.modal button:has-text("Lernplan machen")')
    await pg.waitForSelector('.brain-day')
    await pg.click('.modal button:has-text("Passt")')
    const roh = await pg.evaluate((m) => app.vault.adapter.read(m), M)
    assert(roh.includes('- [ ] Oma fragen'))
    p = await lies(M)
    assert.deepEqual(p.flatMap((x) => x.pages).sort((a, b) => a - b), alle)
    assert(p.some((x) => x.done && x.l === first.l.replace('- [ ]', '- [x]')) && am('2026-12-05') < saturday, `${am('2026-12-05')} ${saturday}`)
    ok('ein zweiter Test verschiebt den Plan, Erledigtes und Eigenes bleibt')

    // Nothing was learnt for two days: what is left moves on, and a tap opens the page.
    await clock('2026-12-04T15:00')
    await cmd('raum-lernen')
    await pause(400)
    p = await lies(M)
    assert(p.filter((x) => !x.done).every((x) => x.day >= '2026-12-04') && p.flatMap((x) => x.pages).length === 24)
    await pg.click('.brain-lesson:has-text("Mathe Test")')
    await shot('lernplan')
    await pg.click('.brain-task a:has-text("Am Mitschrift S.")')
    await pg.waitForFunction(() => app.workspace.getActiveFile()?.path === 'Mathe/Am Mitschrift.pdf')
    await clock('2026-12-10T15:00')
    await cmd('raum-lernen')
    await pause(400)
    p = await lies(M)
    assert(p.length && p.every((x) => x.done))
    ok('Versäumtes rückt nach, nach dem Test bleibt nichts Offenes übrig')
  },

  async tag({ pg, ok, shot, cmd, pause, touch }) {
    const clock = (t) => pg.evaluate((t) => { window.RealDate ??= Date; window.Date = class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(t) } } }, t)
    await pg.evaluate(async () => { for (const s of ['Mathe', 'Physik', 'HWE']) { await app.vault.createFolder(s); await app.vault.create(`${s}/${s}.md`, `# ${s}`) } })
    await clock('2027-01-11T07:20') // a Monday
    await pg.evaluate(() => {
      brain.settings.plan = 'Mo 08:00-08:50 HWE\nMo 08:55-13:00 Mathe\nDi 08:00-18:00 Physik\nMi 08:00-17:00 HWE\nDo 08:00-15:00 Mathe\nFr 08:00-12:30 Physik'
      Object.assign(brain.settings.routine, { fixed: 'Fr 13:30-14:20 Training', since: '2027-01-04', level: 1, days: {}, weeks: {} })
    })
    await cmd('raum-tag')
    await pg.waitForSelector('.brain-item')
    const pct = async () => parseInt(await pg.textContent('.hero .dial b')), step = (t) => pg.click(`.step:has-text("${t}")`)
    assert.equal(await pct(), 0)
    assert.equal(await pg.locator('.step').count(), 2) // only the smallest steps at first
    await step('Glas Wasser')
    const one = await pct()
    assert(one > 0)
    await step('Gesicht waschen')
    assert(await pg.isVisible('.group.full'))
    for (let i = 0; i < 4; i++) await pg.click('[aria-label="Ein Glas mehr"]')
    assert((await pg.textContent('.water')).includes('4 von 4'))
    for (const b of await pg.locator('.brain-item .tick').all()) await b.click()
    assert.equal(await pct(), 100)
    await shot('tag-heute')
    await cmd('raum-aufgaben'); await cmd('raum-tag')
    await pg.waitForSelector('.brain-item')
    assert.equal(await pct(), 100)
    ok('Routine abhaken, Wasser zählen, es bleibt gespeichert')

    // Kopf leeren
    await pg.fill('.dump textarea', 'HÜ Mathe Nr. 5 bis Freitag\nOma anrufen morgen\n\n- Physik Test am 20.1.\nSchuhe putzen')
    await pg.click('.dump button')
    assert.equal(await pg.locator('.brain-thought').count(), 4)
    await shot('kopf-leeren')
    await pg.click('.brain-thought:has-text("Schuhe") [aria-label="Weglassen"]')
    await pg.click('.modal button:has-text("Alle 3 eintragen")')
    await pg.waitForSelector('.modal:has-text("Was kommt dran?")').catch(() => pg.waitForSelector('.modal .brain-topics'))
    await pg.fill('.brain-topics', 'Wellen, Optik, Doppler, Resonanz')
    await pg.click('.modal button:has-text("Lernplan machen")')
    await pg.waitForSelector('.brain-day')
    await pg.click('.modal button:has-text("Passt")')
    const list = await pg.evaluate(() => app.vault.adapter.read('Aufgaben.md'))
    assert(list.includes('HÜ Mathe Nr. 5 📅 2027-01-15') && list.includes('Oma anrufen 📅 2027-01-12') && list.includes('Physik Test #test 📅 2027-01-20') && !list.includes('Schuhe'), list)
    ok('Kopf leeren sortiert in Hausübung, Aufgabe und Test')

    // Week
    await pause(600)
    await pg.click('.brain-switch button:has-text("Woche")')
    await pg.waitForSelector('.brain-days .item')
    const col = (d) => pg.locator(`.col[data-day="${d}"]`), text = (d) => col(d).textContent()
    assert.equal(await pg.locator('.col').count(), 7)
    assert((await text('2027-01-14')).includes('HÜ Mathe Nr. 5'), await text('2027-01-14'))
    assert((await text('2027-01-15')).includes('Training'))
    // Friday has training already, so the workout goes somewhere else, also on the highest level.
    const kraft = await pg.evaluate(async () => { const r = brain.settings.routine; r.level = 4; r.weeks['2027-01-18'] = [{ act: 'kraft', day: '2027-01-22', min: 20 }]; return 1 })
    await pg.click('[aria-label="Woche danach"]')
    await pg.waitForSelector('.col[data-day="2027-01-18"] .item')
    assert(kraft && !(await text('2027-01-22')).includes('Calisthenics') && (await pg.textContent('.brain-days')).includes('Calisthenics'))
    await pg.evaluate(() => { const r = brain.settings.routine; r.level = 1; delete r.weeks['2027-01-18'] })
    await pg.click('[aria-label="Woche davor"]')
    await pg.waitForSelector('.col[data-day="2027-01-11"] .item')
    // Nothing that takes effort on the long day.
    assert(!/Calisthenics|Schach|Zeichnen/.test(await text('2027-01-12')))
    await shot('tag-woche')
    const pull = async (from, to, during) => {
      const a = await from.boundingBox(), b = await to.boundingBox(), y = a.y + a.height / 2, x0 = a.x + a.width / 2, x1 = b.x + b.width / 2
      await touch('touchStart', [[x0, y]])
      for (let i = 1; i <= 10; i++) { await touch('touchMove', [[x0 + ((x1 - x0) * i) / 10, y]]); if (i === 5) await during?.() }
      await touch('touchEnd', [])
      await pause(700)
    }
    // Something changes in the notes while the finger is down.
    await pull(col('2027-01-14').locator('.item:has-text("HÜ Mathe")'), col('2027-01-13'), async () => { await pg.evaluate(async () => { await app.vault.process(app.vault.getAbstractFileByPath('Aufgaben.md'), (d) => d + '- [ ] Nebenbei\n') }); await pause(500) })
    await pg.waitForSelector('.col[data-day="2027-01-13"] .item:has-text("HÜ Mathe")')
    assert((await text('2027-01-13')).includes('HÜ Mathe Nr. 5') && !(await text('2027-01-14')).includes('HÜ Mathe'))
    // Not later than it is due.
    await pull(col('2027-01-13').locator('.item:has-text("HÜ Mathe")'), col('2027-01-16'))
    assert((await text('2027-01-13')).includes('HÜ Mathe Nr. 5'))
    const pinned = await pg.evaluate(() => { const b = brain.settings.routine.weeks['2027-01-11'].find((x) => !x.done); return b && { ...b } })
    const free = ['2027-01-13', '2027-01-14', '2027-01-15', '2027-01-16', '2027-01-17'].find((d) => d !== pinned.day)
    const name = await pg.evaluate((id) => brain.settings.routine.acts.find((a) => a.id === id).name, pinned.act)
    const taken = await pg.evaluate(([id]) => brain.settings.routine.weeks['2027-01-11'].filter((b) => b.act === id).map((b) => b.day), [pinned.act])
    const goal = ['2027-01-12', '2027-01-13', '2027-01-14', '2027-01-15', '2027-01-16', '2027-01-17'].find((d) => !taken.includes(d)) ?? free
    await pull(col(pinned.day).locator(`.item:has-text("${name}")`), col(goal))
    assert((await text(goal)).includes(name))
    // It stays there when everything else moves.
    await pg.evaluate(async () => { await app.vault.process(app.vault.getAbstractFileByPath('Aufgaben.md'), (d) => d + ['12', '13', '14', '15', '16', '17'].map((x) => `- [ ] HÜ HWE Blatt ${x} 📅 2027-01-${x}\n- [ ] HÜ Physik Blatt ${x} 📅 2027-01-${x}\n- [ ] HÜ Mathe Blatt ${x} 📅 2027-01-${x}\n`).join('')) })
    await pause(800)
    await cmd('raum-aufgaben'); await cmd('raum-tag'); await pg.click('.brain-switch button:has-text("Woche")'); await pause(500)
    assert((await text(goal)).includes(name))
    const each = await pg.evaluate(() => { const n = {}; for (const b of brain.settings.routine.weeks['2027-01-11']) if (!b.done) n[b.day] = (n[b.day] ?? 0) + 1; return n })
    assert(Object.values(each).every((n) => n <= 2), JSON.stringify(each)) // one, and the one that was put there
    await pg.click('[aria-label="Woche danach"]')
    await pg.waitForSelector('.col[data-day="2027-01-18"] .item')
    assert((await text('2027-01-20')).includes('Physik Test'))
    // A task straight onto a day, and one with its own date
    const plus = async (sel, line) => { await pg.click(sel); await pg.fill('.modal input[type="text"], .modal input:not([type])', line); await pause(200); await pg.click('.modal button:has-text("Eintragen")'); await pause(600) }
    await plus('.col[data-day="2027-01-21"] .plus', 'Rucksack flicken')
    assert((await text('2027-01-21')).includes('Rucksack flicken'), await text('2027-01-21'))
    assert((await pg.evaluate(() => app.vault.adapter.read('Aufgaben.md'))).includes('Rucksack flicken 📅 2027-01-21'))
    await plus('.brain-plus', 'Brief schreiben bis 29.1.')
    assert((await pg.evaluate(() => app.vault.adapter.read('Aufgaben.md'))).includes('Brief schreiben 📅 2027-01-29'))
    ok('die Woche plant um Schule und Hausübungen herum, Verschobenes bleibt')

    // Levels, holidays, year
    await pg.evaluate(() => { const r = brain.settings.routine; for (let i = 4; i < 11; i++) r.days[`2027-01-${String(i).padStart(2, '0')}`] = { d: ['m0', 'm1'], w: 4, p: 90, g: ['morgen'] } })
    await pg.click('.brain-switch button:has-text("Heute")')
    await pg.waitForSelector('.brain-start')
    assert((await pg.textContent('.group .flame')).includes('8'))
    await pg.click('button:has-text("Auf Stufe 2")')
    await pause(400)
    assert((await pg.textContent('.hero')).includes('Stufe 2') && (await pg.textContent('.brain-cols')).includes('Bett machen'))
    await pg.click('.brain-switch button:has-text("Jahr")')
    await pause(300)
    assert((await pg.textContent('.brain-stats')).includes('Tage'))
    await shot('tag-jahr')
    await pg.click('.brain-switch button:has-text("Heute")')
    await pg.click('.hero button:has-text("Anpassen")')
    await pause(300)
    await shot('routine')
    await pg.locator('.brain-routine .brain-card').first().locator('button:has-text("+ Schritt")').click()
    await pg.locator('.brain-routine .brain-card').first().locator('[aria-label="Schritt"]').last().fill('Fenster auf')
    await pg.locator('.brain-routine textarea').last().fill('11.1.2027 bis 15.1.2027')
    await pg.click('.brain-routine button:has-text("Fertig")')
    await pause(600)
    assert((await pg.textContent('.brain-cols')).includes('Fenster auf') && (await pg.textContent('.hero')).includes('Ferien') && (await pg.textContent('.brain-cols')).includes('keine Schule'))
    // Late in the evening: what can wait moves to tomorrow, what can't stays, and nothing comes after bedtime.
    await clock('2027-01-19T21:20')
    await pg.evaluate(async () => {
      Object.assign(brain.settings.routine, { level: 4, weeks: {}, tasks: {}, free: '' })
      await app.vault.modify(app.vault.getAbstractFileByPath('Aufgaben.md'), '- [ ] HÜ Physik Blatt 3 📅 2027-01-18\n- [ ] HÜ Mathe Nr. 7 📅 2027-01-20\n- [ ] Oma anrufen 📅 2027-01-19\n- [ ] HÜ HWE Skizze (40 min) 📅 2027-01-21\n')
    })
    await pause(900)
    await cmd('raum-aufgaben'); await cmd('raum-tag')
    await pg.waitForSelector('.brain-item:has-text("Oma")')
    const today = async () => (await pg.locator('.brain-item').allTextContents()).join('\n')
    let now = await today()
    assert(/Oma anrufenab 21:30 · 5 min/.test(now) && /HÜ Mathe Nr. 7ab 21:45 · 25 min/.test(now) && !/Blatt 3|Skizze/.test(now), now)
    for (const [, h, m, d] of now.matchAll(/ab (\d\d):(\d\d) · (\d+) min/g)) assert(+h * 60 + +m + +d <= 22 * 60 + 30, now)
    await shot('tag-abend')
    await pg.click('.brain-switch button:has-text("Woche")')
    await pg.waitForSelector('.col[data-day="2027-01-20"] .item')
    assert(/Blatt 3/.test(await text('2027-01-20')) && /Skizze.*40 min/.test(await text('2027-01-20')), await text('2027-01-20'))
    await pg.click('.brain-switch button:has-text("Heute")')
    await pg.click('.hero button:has-text("Anpassen")')
    await pg.fill('[aria-label="Schlafenszeit"]', '00:30')
    await pg.click('.brain-routine button:has-text("Fertig")')
    await pause(700)
    now = await today()
    assert(await pg.evaluate(() => brain.settings.routine.bed) === '00:30' && /Blatt 3/.test(now), now)
    await clock('2027-01-19T23:00')
    await pg.evaluate(() => { brain.settings.routine.bed = '22:30' })
    await cmd('raum-aufgaben'); await cmd('raum-tag')
    await pause(500)
    now = await today()
    assert(/HÜ Mathe Nr. 7.*vor dem Schlafen kein Platz mehr/.test(now) && !/ab \d/.test(now), now)
    ok('nach der Schlafenszeit wird nichts geplant, was warten kann, rückt auf morgen')
    await clock('2027-01-11T07:20')
    await pg.evaluate(() => { brain.settings.routine.free = '11.1.2027 bis 15.1.2027' })

    await cmd('raum-zentrale')
    assert(!/HWE/.test(await pg.textContent('.brain-hero h1')))
    assert((await pg.textContent('.brain-chips')).includes('Mein Tag'))
    ok('Stufen, Serie, Jahr, eigene Schritte und Ferien')
  },

  async zimmer({ pg, ok, shot, cmd, pause }) {
    const day = (n) => pg.evaluate((n) => new Date(Date.now() + n * 864e5).toLocaleDateString('sv'), n)
    const [d0, d1, d9] = [await day(-1), await day(1), await day(9)]
    await pg.evaluate(async ([d0, d1, d9]) => {
      for (const s of ['Mathe', 'Physik']) { await app.vault.createFolder(s); await app.vault.create(`${s}/${s}.md`, `# ${s}`) }
      await app.vault.create('Aufgaben.md', `- [ ] Irgendwann aufräumen\n- [ ] HÜ Mathe Nr. 5 📅 ${d1}\n- [ ] Physik Test #test 📅 ${d9}\n- [ ] Oma anrufen 📅 ${d0}\n`)
      brain.settings.weather = 'klar'
    }, [d0, d1, d9])
    await pause(1800)
    await cmd('raum-zentrale')
    // Another seat, and the weather outside.
    const view = () => pg.evaluate(() => [...document.querySelector('.room-zentrale .brain-view').classList].pop())
    assert.equal(await view(), 'fenster')
    for (const s of ['terrasse', 'oben', 'fenster', 'terrasse']) { await pg.click('[aria-label="Platz wechseln"]'); await pause(300); assert.equal(await view(), s) }
    assert.equal(await pg.locator('.outside').count(), 0)
    await pg.click('[aria-label="Wetter"]')
    await pg.click('.menu-item:has-text("Regen")')
    await pg.waitForSelector('.outside.regen .fall.near', { state: 'attached' })
    assert.deepEqual(await pg.evaluate(() => [brain.settings.seat, brain.settings.weather, getComputedStyle(document.querySelector('.outside')).clipPath.startsWith('polygon')]), ['terrasse', 'regen', true])
    // By itself it fits the season and stays the same all day.
    const auto = await pg.evaluate(async () => {
      const Real = Date, seen = { jan: new Set(), jul: new Set() }
      brain.settings.weather = 'auto'
      for (const [m, k] of [['01', 'jan'], ['07', 'jul']]) for (let i = 10; i < 28; i++) {
        window.Date = class extends Real { constructor(...a) { if (a.length) super(...a); else super(`2027-${m}-${i}T13:00:00`) } }
        window.dispatchEvent(new Event('brain-room'))
        await new Promise((f) => setTimeout(f, 110))
        seen[k].add([...(document.querySelector('.outside')?.classList ?? ['', 'klar'])].pop())
      }
      window.Date = Real
      brain.settings.weather = 'klar'
      return [[...seen.jan].sort(), [...seen.jul].sort()]
    })
    assert(auto[0].includes('schnee') && auto[0].includes('klar') && !auto[1].includes('schnee') && auto[1].includes('regen'), JSON.stringify(auto))
    ok('drei Plätze im Café, das Wetter passt zur Jahreszeit oder ist gewählt')

    // The desk
    await cmd('raum-tag')
    const desk = () => pg.evaluate(() => { const l = document.querySelector('.brain-view.tisch .light:not(.off)'), p = l.querySelector('.plant'); return { plant: p.style.display === 'none' ? '' : p.src.slice(-60), water: parseFloat(/inset\((.*?)%/.exec(l.querySelector('.drink').style.clipPath)[1]), text: document.querySelector('.water .brain-dim').textContent } })
    await pg.waitForSelector('.brain-view.tisch')
    const a = await desk()
    assert(a.plant === '' && a.water === 100 && a.text.startsWith('0 von'), JSON.stringify(a))
    await pg.click('[aria-label="Ein Glas Wasser trinken"]')
    const b = await desk()
    assert(b.text.startsWith('1 von') && b.water < 100, JSON.stringify(b))
    for (let i = 0; i < 3; i++) await pg.click('[aria-label="Ein Glas Wasser trinken"]')
    const c = await desk()
    assert(c.water < b.water, JSON.stringify([b, c]))
    await pg.evaluate(() => document.querySelectorAll('.brain-check-all').forEach((x) => x.click()))
    const full = await desk()
    assert(full.plant && full.plant !== c.plant, 'Pflanze wächst')
    await shot('schreibtisch')
    await pg.click('.brain-view [aria-label="Lesen"]')
    await pg.waitForSelector('.brain-view.kamin .fire', { state: 'attached' })
    ok('am Schreibtisch wächst die Pflanze, ein Tipp aufs Glas zählt, die Bücher führen zum Lesen')

    // The library. The plan is written anew once a day.
    await pg.evaluate(async (d9) => { brain.settings.content[`Physik Test|${d9}`] = { files: [], topics: 'Optik, Wellen, Schwingungen, Doppler', from: 'Aufgaben.md' }; brain.planned = ''; await brain.keepPlans() }, d9)
    await pause(1500)
    await cmd('raum-lernen')
    await pg.waitForSelector('.brain-stacks button')
    const pile = () => pg.evaluate(() => [...document.querySelectorAll('.brain-stacks button')].map((x) => [x.dataset.books, x.innerText.replace(/\n+/g, ' ')]))
    // As many books as open steps in the plan.
    const plan = `Physik/Lernplan Physik Test ${d9}.md`, steps = () => pg.evaluate(async (p) => (await app.vault.adapter.read(p)).split('\n').filter((l) => l.startsWith('- [ ]')).length, plan)
    const n = await steps()
    assert(n > 2, String(n))
    assert.deepEqual(await pile(), [[String(n), `Physik Test in 9 Tagen · noch ${n}`]])
    await pg.evaluate((p) => app.vault.process(app.vault.getAbstractFileByPath(p), (t) => t.replace('- [ ]', '- [x]')), plan)
    await pause(1500)
    await cmd('raum-zentrale')
    await cmd('raum-lernen')
    await pg.waitForSelector(`.brain-stacks button[data-books="${n - 1}"]`)
    await pg.click('.brain-stacks button')
    await pg.waitForSelector('.room-lernen h1:has-text("Physik Test")')
    assert.equal(await pg.locator('.brain-view.bib').count(), 0)
    ok('in der Bibliothek wird der Stapel mit jedem Lernschritt kleiner')

    // The board
    await cmd('raum-aufgaben')
    await pg.waitForSelector('.brain-board .note')
    await pause(300)
    const notes = () => pg.evaluate(() => [...document.querySelectorAll('.brain-board .note')].filter((n) => n.style.display !== 'none').map((n) => n.querySelector('a').textContent))
    const list = await notes()
    assert.equal(list[0], 'Oma anrufen')
    assert.equal(list.at(-1), 'Irgendwann aufräumen')
    await shot('pinnwand')
    await pg.click('.brain-board .note:first-child button')
    await pg.waitForSelector('.brain-view .ball', { state: 'attached' })
    await pause(1500)
    assert(/- \[x\] Oma anrufen/.test(await pg.evaluate(() => app.vault.adapter.read('Aufgaben.md'))))
    assert(!(await notes()).includes('Oma anrufen') && (await notes()).length === list.length - 1)
    for (const [w, h] of [[1180, 820], [820, 1180], [640, 900]]) {
      await pg.setViewportSize({ width: w, height: h })
      await pause(300)
      const over = await pg.evaluate(() => { const b = document.querySelector('.brain-board').getBoundingClientRect(), v = document.querySelector('.brain-view').getBoundingClientRect(), el = document.querySelector('.brain-page'); return [...document.querySelectorAll('.brain-board .note')].filter((n) => n.style.display !== 'none').map((n) => n.getBoundingClientRect()).every((r) => r.bottom <= b.bottom + 6 && r.right <= Math.min(b.right, v.right) + 6 && r.left >= v.left - 6) && el.scrollWidth <= el.clientWidth })
      assert(over, `Zettel ragen hinaus bei ${w}×${h}`)
    }
    await pg.setViewportSize({ width: 1180, height: 820 })
    ok('auf der Pinnwand hängt das Dringendste, Erledigtes fliegt in den Korb')

    // The sounds
    await pg.click('.brain-lamp')
    await pg.click('.menu-item:has-text("Klang im Café")')
    const loud = () => pg.evaluate(async () => { let m = 0; for (let i = 0; i < 12; i++) { await new Promise((f) => setTimeout(f, 60)); const d = new Float32Array(2048); brain.klang.meter.getFloatTimeDomainData(d); m = Math.max(m, ...d.map(Math.abs)) } return m })
    assert.equal(await pg.evaluate(() => brain.klang.on), false)
    await pg.click('.brain-klang .main.wide')
    await pause(1800)
    const all = await loud()
    assert(all > 0.01 && all < 1, `Pegel ${all}`)
    const only = {}
    for (const s of ['regen', 'feuer', 'tassen', 'stimmen']) {
      await pg.evaluate((s) => { for (const k of Object.keys(brain.settings.klang.vol)) brain.klang.volume(k, k === s ? 80 : 0) }, s)
      await pause(700)
      // Cups only clink now and then.
      for (let i = 0; i < (s === 'tassen' ? 16 : 1) && !(only[s] > 0.002); i++) only[s] = await loud()
    }
    assert(Object.values(only).every((x) => x > 0.002 && x < 1), JSON.stringify(only))
    await pg.evaluate(() => { for (const k of Object.keys(brain.settings.klang.vol)) brain.klang.volume(k, 0) })
    await pause(900)
    assert(await loud() < 0.001)
    // It goes on in other rooms and ends by itself.
    await pg.keyboard.press('Escape')
    await cmd('raum-zentrale')
    assert.equal(await pg.evaluate(() => brain.klang.on), true)
    await pg.evaluate(() => { brain.klang.end = Date.now() - 1 })
    await pause(500)
    assert.equal(await pg.evaluate(() => brain.klang.on), false)
    ok('Regen, Feuer, Tassen und Stimmen klingen einzeln und hören von selbst auf')
  },
  async licht({ pg, ok, shot, cmd, pause }) {
    const at = (t) => pg.evaluate((t) => { window.RealDate ??= Date; window.Date = class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(t) } static now() { return new RealDate(t).getTime() } }; document.dispatchEvent(new Event('visibilitychange')) }, t)
    const now = () => pg.evaluate(() => ['brain-tag', 'brain-nacht', 'theme-light', 'theme-dark'].filter((c) => document.body.hasClass(c)).join(' '))
    const zone = (z) => pg.evaluate((z) => { const o = Intl.DateTimeFormat; Intl.DateTimeFormat = function (...a) { const f = new o(...a); f.resolvedOptions = () => ({ timeZone: z }); return f } }, z)
    const phase = () => pg.evaluate(() => (document.body.hasClass('brain-abend') ? 'abend ' : '') + [...document.body.classList].filter((c) => /^theme-/.test(c)).join())
    // In December the sun sets around 15:15 UTC in Austria, and around 14:25 UTC in the middle of Turkey. Around that time the sky is red.
    await zone('Europe/Vienna')
    for (const [z, h, want] of [['Vienna', '14:20', 'theme-light'], ['Vienna', '15:10', 'abend theme-dark'], ['Vienna', '16:00', 'theme-dark'], ['Vienna', '14:20', 'theme-light'], ['Istanbul', '14:20', 'abend theme-dark'], ['Istanbul', '15:10', 'theme-dark'], ['Istanbul', '10:00', 'theme-light'], ['Istanbul', '04:50', 'abend theme-dark'], ['Istanbul', '10:00', 'theme-light']]) {
      await zone(`Europe/${z}`)
      await at(`2026-12-25T${h}Z`)
      assert.equal(await phase(), want, `${z} ${h}`)
    }
    ok('das Licht folgt der Sonne, auch an einem anderen Ort, mit Abendrot dazwischen')

    // The painted room goes through the day with the sun, in many small steps. The colours follow slowly.
    await cmd('raum-zentrale')
    await pg.waitForSelector('.brain-view img')
    const raum = async (t) => { await at(t); await pause(5300); return pg.evaluate(() => { const [d, a, n] = document.querySelectorAll('.brain-view .light'); return { loaded: [d, a, n].every((x) => x.hasClass('off') || x.querySelector('img').naturalWidth === 1800), abend: +a.style.opacity, nacht: +n.style.opacity, off: [d, a, n].map((x) => x.hasClass('off')) } }) }
    assert.deepEqual(await raum('2026-12-25T10:00Z'), { loaded: true, abend: 0, nacht: 0, off: [false, true, true] })
    const spaet = await raum('2026-12-25T13:35Z'), rot = await raum('2026-12-25T14:10Z')
    assert(spaet.abend > 0.05 && spaet.abend < rot.abend && rot.abend > 0.6 && spaet.nacht === 0, JSON.stringify([spaet, rot]))
    assert.equal(await phase(), 'abend theme-dark')
    await shot('abendrot')
    assert.deepEqual(await raum('2026-12-25T18:00Z'), { loaded: true, abend: 1, nacht: 1, off: [true, true, false] })
    ok('das Café geht mit der Sonne durch den Tag')
    await at('2026-12-26T10:00Z')
    assert.equal(await now(), 'brain-tag theme-light')
    assert(await pg.evaluate(() => document.body.hasClass('brain-fade')))
    // The lamp only asks.
    await pg.click('.brain-lamp')
    assert.equal(await now(), 'brain-tag theme-light')
    await pg.click('.menu-item:has-text("Immer Nacht")')
    await pause(300)
    assert.equal(await now(), 'brain-nacht theme-dark')
    assert.equal(await pg.evaluate(() => brain.settings.light.mode), 'nacht')
    assert(await pg.evaluate(async () => { await document.fonts.ready; return document.fonts.check('17px "Brain Sans"') && document.fonts.check('30px "Brain Serif"') && [...document.fonts].some((f) => f.family.includes('Brain Serif') && f.status === 'loaded') }))
    await shot('nacht')
    ok('die Lampe fragt, wonach sich das Licht richtet')
  },

  async buch({ pg, ok, shot, cmd, pause, touch }) {
    await cmd('raum-lesen')
    const page = (n) => `Das ist Seite ${n} des Buches`, buch = Buffer.from(notebook(...Array.from({ length: 24 }, (_, i) => page(i + 1))), 'base64')
    const [chooser] = await Promise.all([pg.waitForEvent('filechooser'), pg.click('.book.new')])
    await chooser.setFiles({ name: 'Die Verwandlung.pdf', mimeType: 'application/pdf', buffer: buch })
    await pg.waitForSelector('.book:has-text("Verwandlung") img')
    await shot('regal')
    await pg.click('.book:has-text("Verwandlung")')
    const seite = () => pg.textContent('.bookfoot .brain-dim'), da = (t) => pg.waitForFunction((t) => document.querySelector('.bookfoot .brain-dim')?.textContent === t && !document.querySelector('.brain-book .leaf'), t)
    await da('1 / 24')
    const s = await pg.locator('.brain-stage').boundingBox(), y = s.y + s.height / 2, x = (k) => s.x + s.width * k
    assert(await pg.locator('.brain-book.two').count())
    await pg.mouse.click(x(0.9), y)
    await pg.waitForSelector('.brain-book .leaf')
    await da('2–3 / 24')
    // The paper goes with the lamp until someone picks one.
    const paper = () => pg.getAttribute('.brain-stage', 'data-paper'), lamp = async (n) => { await pg.click('.brain-lamp'); await pg.click(`.menu-item:has-text("Immer ${n}")`); await pause(300); return paper() }
    assert.deepEqual([await lamp('Tag'), await lamp('Abendrot'), await lamp('Nacht')], ['hell', 'sepia', 'nacht'])
    await pg.click('.bookbar [aria-label="Papier"]')
    await pg.click('.menu-item:has-text("Sepia")')
    assert.deepEqual([await lamp('Tag'), await lamp('Nacht')], ['sepia', 'sepia'])
    await pg.click('.bookbar [aria-label="Papier"]')
    await pg.click('.menu-item:has-text("Hell")')
    await pause(500)
    ok('das Papier folgt der Lampe, eine eigene Wahl bleibt')
    // The lower corner under the finger: it folds into a triangle that follows
    const book = await pg.locator('.brain-book').boundingBox(), ink = (fx, fy) => pg.evaluate(([fx, fy]) => { const c = document.querySelector('.brain-book .leaf'), b = document.querySelector('.brain-book').getBoundingClientRect(), r = c.getBoundingClientRect(), k = c.width / r.width; return c.getContext('2d').getImageData((b.left + b.width * fx - r.left) * k, (b.top + b.height * fy - r.top) * k, 1, 1).data[3] }, [fx, fy])
    const ex = book.x + book.width * 0.985, ey = book.y + book.height * 0.97
    await touch('touchStart', [[ex, ey]])
    for (let i = 1; i <= 8; i++) { await touch('touchMove', [[ex - i * 0.03 * book.width, ey - i * 0.02 * book.height]]); await pause(25) }
    await pause(400)
    await shot('ecke')
    assert(await ink(0.97, 0.05) > 250 && await ink(0.985, 0.985) < 140 && await ink(0.8, 0.85) > 250, 'only the corner is lifted')
    for (let i = 8; i >= 0; i--) { await touch('touchMove', [[ex - i * 0.03 * book.width, ey]]); await pause(20) }
    await touch('touchEnd', [])
    await da('2–3 / 24')
    // Under the finger, and let go too early
    await touch('touchStart', [[x(0.85), y]])
    for (let i = 1; i <= 8; i++) { await touch('touchMove', [[x(0.85 - i * 0.05), y]]); await pause(30) }
    await pause(300)
    await shot('blaettern')
    assert(await pg.locator('.brain-book .leaf').count())
    for (let i = 8; i >= 1; i--) { await touch('touchMove', [[x(0.85 - i * 0.05), y]]); await pause(20) }
    await touch('touchEnd', [])
    await da('2–3 / 24')
    // All the way, and back again
    await touch('touchStart', [[x(0.9), y]])
    for (let i = 1; i <= 10; i++) { await touch('touchMove', [[x(0.9 - i * 0.07), y]]); await pause(15) }
    await touch('touchEnd', [])
    await da('4–5 / 24')
    await pg.keyboard.press('ArrowLeft')
    await da('2–3 / 24')
    for (let i = 0; i < 6; i++) await pg.mouse.click(x(0.95), y) // impatient tapping
    await pause(1500)
    assert.equal(await pg.locator('.brain-book .leaf').count(), 0)
    await pg.locator('.bookfoot input').fill('24')
    await da('24 / 24')
    await pg.mouse.click(x(0.95), y)
    await pause(400)
    assert.equal(await seite(), '24 / 24')
    ok('blättern mit Tipp, Finger, Tasten und Regler')

    // Two fingers, starting a bit apart in time: the spot between them stays, no sheet is lifted, and it is sharp.
    await pg.locator('.bookfoot input').fill('8')
    await da('8–9 / 24')
    const z = () => pg.evaluate(() => { const b = document.querySelector('.brain-book'), r = b.getBoundingClientRect(); return { z: r.width / b.offsetWidth, x: r.left, y: r.top, w: r.width, h: r.height } })
    const cx = s.x + s.width * 0.3, cy = s.y + s.height * 0.3, was = await z(), spot = [(cx - was.x) / was.z, (cy - was.y) / was.z]
    await touch('touchStart', [[cx - 40, cy]])
    await touch('touchMove', [[cx - 50, cy]])
    await touch('touchStart', [[cx - 50, cy], [cx + 50, cy]])
    for (let i = 1; i <= 10; i++) { await touch('touchMove', [[cx - 50 - i * 10, cy], [cx + 50 + i * 10, cy]]); await pause(16) }
    await touch('touchEnd', [])
    await pause(900)
    let v = await z()
    assert(Math.abs(v.z - 3) < 0.1 && Math.hypot(v.x + spot[0] * v.z - cx, v.y + spot[1] * v.z - cy) < 14, JSON.stringify([was, v, spot, cx, cy]))
    assert.deepEqual([await seite(), await pg.locator('.brain-book .leaf').count()], ['8–9 / 24', 0])
    assert(await pg.evaluate(() => { const c = document.querySelector('.brain-book .sharp'), r = c.getBoundingClientRect(); return c.width >= r.width * Math.min(2, devicePixelRatio) - 3 }))
    await shot('buch-nah')
    // One finger moves it, and not out of sight.
    await touch('touchStart', [[cx, cy]])
    for (let i = 1; i <= 8; i++) { await touch('touchMove', [[cx - i * 10, cy - i * 8]]); await pause(16) }
    await touch('touchEnd', [])
    const n = await z()
    assert(Math.abs(n.x - v.x + 80) < 3 && Math.abs(n.y - v.y + 64) < 3 && await seite() === '8–9 / 24', JSON.stringify([v, n]))
    for (let k = 0; k < 6; k++) { await touch('touchStart', [[x(0.2), s.y + 60]]); await touch('touchMove', [[x(0.9), s.y + s.height - 40]]); await touch('touchEnd', []) }
    v = await z()
    assert(v.x <= s.x + 13 && v.y <= s.y + 13 && v.x > s.x - 5, JSON.stringify(v))
    // The edge leads on: to the right page, then to the next sheet.
    await pg.mouse.click(x(0.97), y)
    await pause(300)
    assert.equal(await seite(), '8–9 / 24')
    assert((await z()).x < s.x - 200)
    await pg.mouse.click(x(0.97), y)
    await da('10–11 / 24')
    await pause(500)
    v = await z()
    assert(v.x > s.x - 5 && Math.abs(v.z - 3) < 0.1, JSON.stringify(v))
    await pg.mouse.click(x(0.03), y)
    await da('8–9 / 24')
    await pg.click('[aria-label="Ganze Seite"]')
    assert.equal((await z()).z, 1)
    assert(!(await pg.locator('.brain-book .sharp').count()) && !(await pg.isVisible('[aria-label="Ganze Seite"]')))
    await pg.mouse.dblclick(x(0.45), y)
    assert.equal(Math.round((await z()).z), 2)
    await pg.mouse.dblclick(x(0.5), y)
    assert.equal((await z()).z, 1)
    await pg.mouse.click(x(0.95), y)
    await da('10–11 / 24')
    ok('Bücher vergrößern mit zwei Fingern oder Doppeltipp, scharf, und weiterlesen')

    await pg.locator('.bookfoot input').fill('9')
    await da('8–9 / 24')
    await pg.click('[aria-label="Gedanke notieren"]')
    await pg.fill('.modal textarea', 'Gregor wacht als Käfer auf.')
    await pg.click('.modal button:has-text("Merken")')
    await pause(300)
    assert((await pg.evaluate(() => app.vault.adapter.read('Bücher/Die Verwandlung Gedanken.md'))).includes('#page=9|S. 9]]: Gregor'))
    await pg.click('[aria-label="Zum Regal"]')
    assert((await pg.textContent('.book:has-text("Verwandlung")')).includes('Seite 9 von 24'))
    await pg.evaluate(() => { const v = Date.now(); brain.settings.reading.log = {}; const d = new Date(v), k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; brain.settings.reading.log[k] = 1200 })
    // On end in portrait it shows one page, and enough reading ticks off the day.
    await pg.evaluate(() => window.resizeTo(820, 1180))
    await pg.click('.book:has-text("Verwandlung")')
    await da('9 / 24')
    assert.equal(await pg.locator('.brain-book.two').count(), 0)
    await pg.keyboard.press('ArrowRight')
    await da('10 / 24')
    await shot('buch-hoch')
    await pause(5500)
    assert(await pg.evaluate(() => Object.values(brain.settings.routine.weeks).flat().some((b) => b.act === 'buch' && b.done)))
    ok('Gedanke, Lesezeichen, Hochformat, und Lesen hakt sich selbst ab')
  },

  async hinzu({ pg, ok, shot, cmd, pause, pen }) {
    const clock = (t) => pg.evaluate((t) => { window.RealDate ??= Date; window.Date = class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(t) } } }, t)
    await pg.evaluate(async () => { for (const s of ['Physik', 'Labor', 'Mathe']) { await app.vault.createFolder(s); await app.vault.create(`${s}/${s}.md`, `# ${s}`) } })
    await put(pg, 'Physik/Phy Mitschrift.pdf', notebook('eins', 'zwei')); await put(pg, 'Physik/Phy Hausuebung.pdf', notebook('eins')); await put(pg, 'Physik/Skript.pdf', notebook('eins'))
    await clock('2026-12-02T08:20')
    await pg.evaluate(() => { brain.settings.plan = 'Mi 08:00-13:00 Labor' })
    await cmd('raum-zentrale')
    const png = Buffer.from(await pg.evaluate(() => { const c = document.createElement('canvas'); c.width = 60; c.height = 80; c.getContext('2d').fillRect(9, 9, 20, 20); return c.toDataURL().split(',')[1] }), 'base64')
    const waehle = async (sel, ...files) => { const [c] = await Promise.all([pg.waitForEvent('filechooser'), pg.click(sel)]); await c.setFiles(files) }
    const pdf = (name, ...p) => ({ name, mimeType: 'application/pdf', buffer: Buffer.from(notebook(...p), 'base64') }), bild = { name: 'image.png', mimeType: 'image/png', buffer: png }
    const doc = (p) => pg.evaluate(async (p) => JSON.parse(await app.vault.adapter.read(p)), p)

    await pg.click('.brain-act:has-text("Datei")')
    assert((await pg.textContent('.modal')).includes('Ist das für Labor?'))
    await shot('hinzu-fach')
    const kachel = () => pg.evaluate(() => document.querySelector('.modal [data-subject="Physik"]').style.getPropertyValue('--h'))
    const vorher = await kachel()
    assert([206, 14, 104, 40, 282].includes(+vorher), vorher) // one of the colours of the galaxy
    const eng = await pg.evaluate(async () => { const b = document.querySelector('.modal .tile:not(.sure) b'), t = b.textContent; b.textContent = 'Geschichte'; const over = b.scrollWidth - b.clientWidth; b.textContent = t; return over })
    assert(eng <= 0, `„Geschichte" ist um ${eng} Punkte zu breit`)
    await pg.click('.modal button:has-text("Ja, für Labor")')
    await waehle('.modal button:has-text("eigene Datei")', pdf('Angabe.pdf', 'x'), bild)
    await pg.waitForFunction(() => app.workspace.getActiveFile()?.path === 'Labor/Angabe.pdf')
    assert.equal((await doc('Labor/2026-12-02 Labor Foto.mitschrift')).pages[0].h, 1333)
    // Writing in the lesson starts a note of its own, not the photo.
    // The PDF comes to the front only once it is loaded.
    await pg.waitForFunction(() => app.workspace.getLeavesOfType('pdf')[0]?.view.viewer?.child?.pdfViewer?.pdfViewer?.pagesCount === 1)
    await pause(900)
    await cmd('mitschreiben')
    await pg.waitForFunction(() => app.workspace.getActiveFile()?.path === 'Labor/2026-12-02 Labor.mitschrift')
    ok('während der Stunde fragt Hinzufügen nach dem aktuellen Fach')
    await pg.evaluate(async () => { await app.vault.createFolder('Alles'); await app.vault.create('Alles/x.md', 'x'); await app.vault.create('Lose.md', 'x') })
    await cmd('raum-zentrale')
    await pause(400)
    await cmd('hinzufuegen')
    assert.equal(await kachel(), vorher)
    await pg.keyboard.press('Escape')
    ok('ein Fach hat überall dieselbe Farbe, auch wenn neue Ordner dazukommen')

    await cmd('hinzufuegen')
    await pg.click('.modal .brain-pick [data-subject="Physik"]')
    const orte = await pg.locator('.modal .brain-place b').allTextContents()
    assert.deepEqual(orte, ['Als eigene Datei', 'Phy Mitschrift', 'Phy Hausuebung', 'Skript'])
    await shot('hinzu-ort')
    await waehle('.modal .brain-place:has-text("Phy Hausuebung")', pdf('Blatt.pdf', 'a', 'b'))
    const H = 'Physik/2026-12-02 Physik Phy Hausuebung.mitschrift'
    await pg.waitForFunction((h) => app.workspace.getActiveFile()?.path === h, H)
    assert.deepEqual((await doc(H)).pages.map((p) => `${p.bg.file} ${p.bg.page}`), ['Physik/Phy Hausuebung.pdf 1', 'Physik/Anhänge/Blatt.pdf 1', 'Physik/Anhänge/Blatt.pdf 2'])
    // Now it is open and has a stroke that may not be saved yet.
    await pause(600)
    const lage = await pg.evaluate(() => { const v = app.workspace.getLeavesOfType('brain-ink').map((l) => l.view).find((v) => v.file?.path.includes('Hausuebung')), t = v.scroller.getBoundingClientRect().top; return v.els.map((e) => Math.round(e.getBoundingClientRect().top - t)) })
    assert(Math.abs(lage[1]) < 30, `Seite 2 ist nicht oben: ${lage}`)
    const b = await pg.locator('.workspace-leaf.mod-active .brain-ink-page').nth(1).boundingBox()
    const y = Math.max(b.y, 210) + 150
    await pen([[b.x + 100, y], [b.x + 160, y + 10], [b.x + 240, y]])
    assert.equal(await pg.evaluate(() => app.workspace.getLeavesOfType('brain-ink').map((l) => l.view).filter((v) => v.file?.path.includes('Hausuebung')).flatMap((v) => v.doc.pages.flatMap((p) => p.s)).length), 1, 'der Strich fehlt schon vor dem Anhängen')
    await cmd('hinzufuegen')
    await pg.click('.modal .brain-pick [data-subject="Physik"]')
    assert.equal(await pg.locator('.modal .brain-place:has-text("Phy Hausuebung")').count(), 1)
    await waehle('.modal .brain-place:has-text("Phy Hausuebung")', bild)
    await pause(2600)
    const d = await doc(H)
    assert.equal(d.pages.length, 4)
    assert(d.pages[3].bg.file.startsWith('Physik/Anhänge/image') && d.pages.flatMap((p) => p.s).length === 1, JSON.stringify(d.pages.map((p) => [p.bg, p.s.length])))
    ok('hinten an ein Heft anhängen, Geschriebenes bleibt')
    await cmd('raum-zentrale')
    for (const [q, want] of [['insert test termin', 'Testtermin'], ['Testtermin eintragen', 'Testtermin'], ['PDF hinzufügen', 'Ist das für Labor?'], ['add a file', 'Ist das für Labor?']]) {
      await pg.fill('.brain-hero input', q)
      await pg.press('.brain-hero input', 'Enter')
      await pause(300)
      assert.equal(await pg.textContent('.modal .modal-title').catch(() => 'nichts'), want, q)
      await pg.keyboard.press('Escape')
      await pause(200)
    }
    ok('Hinzufügen und Test eintragen gehen auch über das Eingabefeld')
  },

  async lupe({ pg, ok, shot, cmd, pause, pen }) {
    await fill(pg)
    await cmd('mitschreiben')
    await pg.waitForSelector('.brain-ink-page canvas.base')
    await pause(400)
    const v = `app.workspace.getLeavesOfType('brain-ink')[0].view`
    const info = () => pg.evaluate(`(() => { const v = ${v}, el = v.els[0], s = el.querySelector('canvas.sharp'); if (!s) return null
      const r = s.getBoundingClientRect(), p = v.scroller.getBoundingClientRect(), e = el.getBoundingClientRect()
      return { density: s.width / r.width, px: s.width * s.height, covers: r.left <= Math.max(p.left, e.left) + 1 && r.top <= Math.max(p.top, e.top) + 1 && r.right >= Math.min(p.right, e.right) - 1 && r.bottom >= Math.min(p.bottom, e.bottom) - 1, base: el.querySelector('canvas.base').width / el.clientWidth } })()`)
    const zoom = async (z) => { await pg.evaluate(`(() => { const v = ${v}, r = v.scroller.getBoundingClientRect(); v.setZoom(${z}, r.left + 400, r.top + 300) })()`); await pause(500) }
    // Behaves like an iPad, whose screen has two pixels per point.
    await pg.evaluate(() => Object.defineProperty(window, 'devicePixelRatio', { value: 2, configurable: true }))
    await zoom(1.01)
    assert.equal(await info(), null)
    await zoom(4)
    let i = await info()
    assert(i && Math.abs(i.density - 2) < 0.02 && i.covers && i.px < 12e6 && i.base < 1, JSON.stringify(i))
    // Every canvas shows the same at a point of the screen, also while writing.
    const dark = (sel, x, y) => pg.evaluate(([sel, x, y]) => { const c = document.querySelector(`.brain-ink-page canvas.${sel}`); if (!c) return null; const r = c.getBoundingClientRect(), k = c.width / r.width, d = c.getContext('2d').getImageData((x - r.left) * k - 6, (y - r.top) * k - 6, 12, 12).data; let n = 0; for (let j = 0; j < d.length; j += 4) if (d[j] < 90) n++; return n }, [sel, x, y])
    const at = await pg.evaluate(`(() => { const r = ${v}.scroller.getBoundingClientRect(); return [r.left + 300, r.top + 250] })()`)
    await pen(Array.from({ length: 20 }, (_, n) => [at[0] + n * 10, at[1]]))
    assert((await dark('sharp', at[0] + 90, at[1])) > 60 && (await dark('base', at[0] + 90, at[1])) > 10)
    await pause(400)
    assert((await dark('sharp', at[0] + 90, at[1])) > 60)
    await shot('lupe')
    ok('stark vergrößert bleibt die Schrift scharf, auch beim Schreiben')

    await pg.evaluate(`${v}.scroller.scrollTop += 900`)
    await pause(500)
    i = await info()
    assert(i?.covers, JSON.stringify(i))
    await pg.evaluate(`${v}.scroller.scrollTop -= 900`)
    await pause(500)
    assert((await dark('sharp', at[0] + 90, at[1])) > 60)
    await pg.click('.brain-ink-bar [aria-label="Radierer"]')
    await pg.click('.brain-act:has-text("Ganzer Strich")')
    await pen([[at[0] + 90, at[1] - 40], [at[0] + 90, at[1] + 40]])
    await pause(400)
    assert.equal(await dark('sharp', at[0] + 60, at[1]), 0)
    // A PDF behind the page lies at the same place in both.
    await pg.evaluate(`(() => { const v = ${v}; v.setZoom(1, 0, 0); return v.insert(app.vault.getAbstractFileByPath('Physik/Skript.pdf')) })()`)
    await pause(1200)
    await pg.evaluate(`${v}.scroller.scrollTop = 0`)
    await zoom(3)
    await pg.evaluate(`${v}.scroller.scrollTop = ${v}.scroller.scrollLeft = 0`)
    await pause(900)
    i = await info()
    assert(i?.covers && Math.abs(i.density - 2) < 0.02, JSON.stringify(i))
    const off = await pg.evaluate(() => {
      const el = document.querySelector('.brain-ink-page'), s = el.querySelector('canvas.sharp'), b = el.querySelector('canvas.base'), sr = s.getBoundingClientRect(), br = b.getBoundingClientRect()
      const shrink = (c, x, y, w, h) => { const o = document.createElement('canvas'); o.width = 160; o.height = 120; const g = o.getContext('2d'); g.drawImage(c, x, y, w, h, 0, 0, 160, 120); return g.getImageData(0, 0, 160, 120).data }
      const k = b.width / br.width, A = shrink(s, 0, 0, s.width, s.height), B = shrink(b, (sr.left - br.left) * k, (sr.top - br.top) * k, sr.width * k, sr.height * k)
      let diff = 0, ink = 0
      for (let i = 0; i < A.length; i += 4) { diff += Math.abs(A[i] - B[i]); ink += 253 - B[i] }
      return { diff, ink }
    })
    assert(off.ink > 2000 && off.diff < off.ink * 0.35, JSON.stringify(off))
    await shot('lupe-pdf')
    await zoom(1)
    assert.equal(await info(), null)
    ok('auch PDFs werden beim Vergrößern scharf und verrutschen nicht')
  },

  async striche({ pg, ok, cmd, pause, pen }) {
    await cmd('mitschreiben')
    await pg.waitForSelector('.brain-ink-page canvas.base')
    await pause(400)
    const b = await pg.locator('.brain-ink-page').first().boundingBox()
    const line = (y) => Array.from({ length: 20 }, (_, i) => [b.x + 150 + i * 8, b.y + y])
    // What can be seen on screen, not only what is stored.
    const seen = (y) => pg.evaluate((y) => { const el = document.querySelector('.brain-ink-page'), c = el.querySelector('canvas.base'), k = c.width / el.clientWidth, d = c.getContext('2d').getImageData(200 * k, (y - 6) * k, 40 * k, 12 * k).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 90) n++; return n > 20 }, y)
    const stored = () => pg.evaluate(() => app.workspace.getLeavesOfType('brain-ink')[0].view.doc.pages[0].s.length)
    const ys = [205, 245, 285, 325]
    for (const [i, y] of ys.entries()) {
      await pen(line(y))
      for (const old of ys.slice(0, i + 1)) assert(await seen(old), `Strich bei ${old} fehlt nach Strich ${i + 1}`)
    }
    assert.equal(await stored(), 4)
    ok('alle Striche bleiben sichtbar, wenn der nächste kommt')

    // Obsidian reports old states of the file late, before and after saving.
    const late = (t) => pg.evaluate((t) => app.workspace.getLeavesOfType('brain-ink')[0].view.setViewData(t, false), t)
    const empty = JSON.stringify({ v: 1, paper: 'liniert', dark: false, pages: [{ h: 1414, s: [] }] })
    for (const t of ['', empty]) { await late(t); assert.equal(await stored(), 4) }
    await pause(2800)
    await late('')
    assert.equal(await stored(), 4)
    await pause(2500)
    assert.equal(await pg.evaluate(async () => JSON.parse(await app.vault.adapter.read(app.workspace.getLeavesOfType('brain-ink')[0].view.file.path)).pages[0].s.length), 4)
    ok('spät gemeldete alte Stände löschen nichts')

    // The end of a stroke gets lost, then the pencil comes down again.
    await pg.evaluate(() => {
      const el = document.querySelector('.brain-ink-page'), r = el.getBoundingClientRect()
      const ev = (type, id, x, y) => el.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'pen', pressure: 0.5, buttons: 1, clientX: r.x + x, clientY: r.y + y, bubbles: true, cancelable: true }))
      for (const [id, y] of [[71, 365], [72, 405]]) { ev('pointerdown', id, 150, y); for (let x = 160; x < 300; x += 10) ev('pointermove', id, x, y) }
      ev('pointerup', 72, 300, 405)
    })
    assert.equal(await stored(), 6)
    assert((await seen(365)) && (await seen(405)) && (await seen(205)))
    ok('ein Strich ohne gemeldetes Ende bleibt auch')

    // The eraser, chosen by a tap that slips and so never becomes a click.
    await pg.evaluate(() => { brain.settings.ink.whole = true })
    const tool = () => pg.evaluate(() => app.workspace.getLeavesOfType('brain-ink')[0].view.tool)
    const slip = (t) => pg.evaluate((t) => document.querySelector(`.brain-ink-bar [aria-label="${t}"]`).dispatchEvent(new PointerEvent('pointerdown', { pointerId: 80, pointerType: 'pen', bubbles: true })), t)
    const raw = (list) => pg.evaluate((list) => { const el = document.querySelector('.brain-ink-page'), r = el.getBoundingClientRect(); for (const [type, x, y] of list) el.dispatchEvent(new PointerEvent(type, { pointerId: 81, pointerType: 'pen', pressure: 0.5, buttons: 1, clientX: r.x + x, clientY: r.y + y, bubbles: true, cancelable: true })) }, list)
    for (const [i, before] of ['Stift', 'Textmarker'].entries()) {
      await slip(before)
      // The end of this stroke is never reported, and the pencil goes on without a new beginning.
      await raw([['pointerdown', 150, 445 + i * 40], ['pointermove', 300, 445 + i * 40]])
      await slip('Radierer')
      assert.equal(await tool(), 'eraser')
      const n = await stored()
      await raw([['pointermove', 150, 600], ['pointermove', 300, 600], ['pointerup', 300, 600]])
      assert.equal(await stored(), n, 'der Radierer hat geschrieben')
    }
    assert.equal(await stored(), 8)
    // Two far apart points, as in a quick swipe: everything in between goes, on the page and in memory.
    await raw([['pointerdown', 220, 190], ['pointermove', 220, 500]])
    assert(await pg.locator('.brain-ink-rub').isVisible())
    await raw([['pointerup', 220, 500]])
    await pause(200)
    assert.equal(await stored(), 0)
    for (const y of ys) assert(!(await seen(y)), `Strich bei ${y} ist noch zu sehen`)
    assert.equal(await pg.locator('.brain-ink-rub').count(), 0)
    ok('der Radierer radiert immer, nach Stift und Textmarker')

    // A real Apple Pencil has negative pointer numbers, and a new one for every stroke.
    let nr = -1000
    const pencil = (y) => pg.evaluate(([id, y]) => {
      const el = document.querySelector('.brain-ink-page'), r = el.getBoundingClientRect()
      const ev = (type, x) => el.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'pen', pressure: 0.5, buttons: type === 'pointerup' ? 0 : 1, clientX: r.x + x, clientY: r.y + y, bubbles: true, cancelable: true }))
      ev('pointerdown', 150)
      for (let x = 160; x < 350; x += 10) ev('pointermove', x)
      ev('pointerup', 350)
    }, [nr--, y])
    const undoable = () => pg.evaluate(() => !document.querySelector('.brain-ink-bar [aria-label="Rückgängig"]').disabled)
    await slip('Stift')
    for (const [i, y] of ys.entries()) { await pencil(y); assert.equal(await stored(), i + 1) }
    for (const y of ys) assert(await seen(y))
    await slip('Textmarker')
    await pencil(365)
    assert.equal(await stored(), 5)
    await slip('Radierer')
    await pencil(ys[0])
    await pencil(365)
    await pause(200)
    assert.equal(await stored(), 3)
    assert(!(await seen(ys[0])) && (await seen(ys[1])))
    assert.equal(await pg.locator('.brain-ink-rub').count(), 0)
    assert(await undoable())
    // Closed and opened again, everything is still there.
    await pg.evaluate(async () => {
      const leaf = app.workspace.getLeavesOfType('brain-ink')[0], f = leaf.view.file
      leaf.detach()
      await new Promise((r) => setTimeout(r, 500))
      await app.workspace.getLeaf('tab').openFile(f)
    })
    await pg.waitForSelector('.brain-ink-page canvas.base')
    await pause(500)
    assert.equal(await stored(), 3)
    assert((await seen(ys[1])) && (await seen(ys[2])) && (await seen(ys[3])))
    ok('Apple Pencil mit negativen Nummern: schreiben, radieren, speichern')
  },

  async sortieren({ pg, ok, shot, cmd, pause }) {
    await fill(pg)
    const paths = () => pg.evaluate(() => app.vault.getFiles().filter((f) => f.extension === 'pdf').map((f) => f.path).sort())
    const form = 'Name Klasse Datum Unterschrift '
    await put(pg, 'Export/Notizbuch 1.pdf', notebook(`${form}Linsen und Spiegel`, `${form}Brechung am Prisma`))
    await put(pg, 'Export/Notizbuch 2.pdf', notebook('Parabeln und Nullstellen'))
    await put(pg, 'Export/Notizbuch 3.pdf', notebook('Nochmal Linsen'))
    // Two pages written on the first notebook: one is open, one isn't.
    await pg.evaluate(async () => {
      const page = JSON.stringify({ v: 1, paper: 'leer', dark: false, pages: [{ h: 1414, bg: { file: 'Export/Notizbuch 1.pdf', page: 1 }, s: [] }] })
      for (const n of ['offen', 'zu']) await app.vault.create(`Export/${n}.mitschrift`, page)
      for (const f of ['Physik', 'Mathe']) await app.vault.create(`${f}/${f}.md`, `# ${f}`)
      await brain.openFile(app.vault.getAbstractFileByPath('Export/offen.mitschrift'))
      window.copied = ''
      navigator.clipboard.writeText = async (t) => { window.copied = t }
    })
    const before = await paths()
    const copyButton = '.modal button:has-text("Kopieren"):not([disabled])'
    await cmd('sortieren')
    await pg.click(copyButton)
    await pause(200)
    const list = await pg.evaluate(() => window.copied)
    for (const x of ['Meine Fächer sind diese Ordner: Mathe, Physik.', `[1] Export/Notizbuch 1 (2 Seiten)\n${form}Linsen und Spiegel … Brechung am Prisma\n`, '[4] Physik/Heft (8 Seiten)\n(kein lesbarer Text)', 'Resonanzkatastrophe'])
      assert(list.includes(x), `${x}\n---\n${list}`)
    ok('Liste für Claude enthält Fächer, Namen und Textproben')

    // iPadOS may end the app while Claude answers. The numbers still have to fit then.
    await pg.keyboard.press('Escape')
    await pg.evaluate(async () => { await app.plugins.disablePlugin('brain-zentrale'); await app.plugins.enablePlugin('brain-zentrale'); window.brain = app.plugins.plugins['brain-zentrale'] })
    await pause(1200)
    await pg.evaluate(() => brain.openFile(app.vault.getAbstractFileByPath('Export/offen.mitschrift')))
    await cmd('sortieren')
    const answer = 'Gerne!\n\n```\n1 → Physik/Optik Heft\n[2] -> mathe/Parabeln.pdf\n3. → `Physik/Optik Heft`\n4 → ?\n5 → ../.obsidian/Skript\n77 → Physik/Fehlt\n```\nUnsicher bin ich bei 4.'
    await pg.fill('.modal textarea', answer)
    const rows = () => pg.evaluate(() => [...document.querySelectorAll('.modal .brain-sort > div:not(.setting-item)')].map((r) => r.textContent))
    assert.deepEqual(await rows(), ['Export/Notizbuch 1 → Physik/Optik Heft', 'Export/Notizbuch 2 → Mathe/Parabeln', 'Export/Notizbuch 3 → Physik/Optik Heft', 'Physik/Skript → obsidian/Skript'])
    assert((await pg.textContent('.modal .brain-sort')).includes('Eine Zeile passt zu keiner PDF.'))
    await shot('sortieren')
    await pg.fill('.modal textarea', 'Physik/Optik wäre gut')
    assert.deepEqual([await rows(), await pg.locator('.modal button:has-text("verschieben")').count()], [[], 0])
    await pg.fill('.modal textarea', answer)
    // The index knows the text by path. If it was read again, the marker would be gone.
    await pg.evaluate(async () => { (await brain.pdf.get(app.vault.getAbstractFileByPath('Export/Notizbuch 1.pdf'))).text += 'Merkzeichen' })
    await pg.click('.modal button:has-text("4 PDFs verschieben")')
    await pg.waitForFunction(() => !document.querySelector('.modal'))
    assert.deepEqual(await paths(), ['Mathe/Parabeln.pdf', 'Physik/Heft.pdf', 'Physik/Optik Heft 2.pdf', 'Physik/Optik Heft.pdf', 'obsidian/Skript.pdf'])
    assert((await pg.evaluate(async () => (await brain.pdf.get(app.vault.getAbstractFileByPath('Physik/Optik Heft.pdf'))).text)).endsWith('Merkzeichen'))
    ok('Antwort sortiert die Hefte, nichts wird ersetzt oder neu gelesen')

    const behind = (n) => pg.evaluate(async (n) => JSON.parse(await app.vault.adapter.read(`Export/${n}.mitschrift`)).pages[0].bg.file, n)
    await pause(2800) // an open page saves two seconds after a change
    assert.deepEqual([await behind('offen'), await behind('zu')], ['Physik/Optik Heft.pdf', 'Physik/Optik Heft.pdf'])
    await cmd('sortieren')
    await pg.click('.modal button:has-text("Rückgängig machen")')
    await pg.waitForFunction(() => !document.querySelector('.modal'))
    assert.deepEqual(await paths(), before)
    await pause(2800)
    assert.deepEqual([await behind('offen'), await behind('zu')], ['Export/Notizbuch 1.pdf', 'Export/Notizbuch 1.pdf'])
    ok('Rückgängig bringt alles zurück, beschriebene Seiten finden ihre PDF immer')

    // Moved in the Files app, Obsidian only sees one file go and another one come.
    await pg.evaluate(async () => { const a = app.vault.adapter; await a.mkdir('Neu'); a.fs.renameSync(a.getFullPath('Export/Notizbuch 1.pdf'), a.getFullPath('Neu/Notizbuch 1.pdf')) })
    await pg.waitForFunction(() => app.vault.getAbstractFileByPath('Neu/Notizbuch 1.pdf') && !app.vault.getAbstractFileByPath('Export/Notizbuch 1.pdf'))
    assert.equal(await pg.evaluate(async () => { const v = app.workspace.getLeavesOfType('brain-ink')[0].view; v.clear(); v.setViewData(await app.vault.adapter.read('Export/offen.mitschrift'), true); return (await v.background({ file: 'Export/Notizbuch 1.pdf', page: 1 }, 300)).width }), 300)
    ok('auch in der Dateien-App verschobene PDFs werden wiedergefunden')
  },

  async universum({ pg, ok, shot, cmd, pause, touch }) {
    await fill(pg)
    await cmd('universum')
    const view = `app.workspace.getLeavesOfType('brain-universe')[0].view`
    const cam = () => pg.evaluate(`(({ yaw, zoom }) => ({ yaw, zoom }))(${view}.scene)`)
    const active = () => pg.evaluate(() => { let n = 0; app.workspace.iterateRootLeaves(() => { n++ }); return [n, app.workspace.getActiveFile()?.path] })
    await pg.click('text=Anpassen')
    for (const s of ['Universum', 'Gehirn', 'Stadt', 'Baum', 'Blumenwiese', 'Lichterkette', 'Sternbilder']) {
      await pg.click(`.brain-shapes button:has-text("${s}")`)
      await pause(1100)
      await shot(`universum-${s.toLowerCase()}`)
    }
    assert.equal(await pg.evaluate(() => brain.settings.universe.shape), 'sterne')
    // Every star has a place, and nothing lies outside of the picture.
    assert.deepEqual(await pg.evaluate(`${view}.scene.pts.filter((p) => p.to.some((x) => !Number.isFinite(x) || Math.abs(x) > 1.4)).length`), 0)
    await pg.click('.brain-shapes button:has-text("Universum")')
    await pause(1100)
    await pg.click('.brain-uni-panel [aria-label="Schließen"]')
    await pg.click('text=Drehung anhalten')
    ok('sieben Formen')
    const drag = async (from, step, n = 10) => {
      await touch('touchStart', from)
      for (let i = 1; i <= n; i++) await touch('touchMove', from.map(([x, y], k) => [x + step[k][0] * i, y + step[k][1] * i]))
      await touch('touchEnd', [])
    }
    const a = await cam()
    await drag([[20, 500]], [[30, 4]]) // starts at the very edge, where Obsidian would open its sidebar
    const b = await cam()
    assert(Math.abs(b.yaw - a.yaw) > 0.5)
    await drag([[450, 500], [650, 500]], [[-10, 0], [10, 0]])
    assert((await cam()).zoom > b.zoom * 1.6)
    assert(await pg.evaluate(() => app.workspace.leftSplit.collapsed))
    ok('ein Finger dreht, zwei Finger zoomen, die Seitenleiste bleibt zu')
    await pg.click('text=Ansicht zurücksetzen')
    await pause(400)
    /** Taps a star that is in full view, given by its path or just the kind of file. */
    const tap = async (want) => {
      const s = await pg.evaluate((want) => { const v = app.workspace.getLeavesOfType('brain-universe')[0].view, s = v.scene, r = v.canvas.getBoundingClientRect(); const p = s.pts.find((p) => [p.file?.path, p.file?.extension].includes(want) && p.sx > 150 && p.sx < 900 && p.sy > 100 && p.sy < 500 && s.hit(p.sx, p.sy) === p); return { x: p.sx + r.left, y: p.sy + r.top, path: p.file.path } }, want)
      await touch('touchStart', [[s.x, s.y]])
      await touch('touchEnd', [])
      await pause(700)
      return s.path
    }
    const path = await tap('md')
    const one = await active()
    assert.equal(one[1], path)
    await cmd('universum')
    await tap(path)
    assert.deepEqual(await active(), one)
    ok('Antippen öffnet die Notiz, beim zweiten Mal im selben Tab')
    await cmd('universum')
    const heft = await tap('pdf')
    assert.equal((await active())[1], heft)
    await pg.waitForSelector('.workspace-leaf.mod-active .pdfViewer .page canvas')
    ok('auch PDFs sind Sterne und gehen beim Antippen auf')
  },

  async stift({ pg, ok, shot, cmd, pause, pen, touch }) {
    await fill(pg)
    await cmd('mitschreiben')
    await pg.waitForSelector('.brain-ink-page canvas.base')
    const view = `app.workspace.getLeavesOfType('brain-ink')[0].view`
    const count = () => pg.evaluate(`${view}.doc.pages.map((p) => p.s.length)`)
    const saved = () => pg.evaluate(async () => { const v = app.workspace.getLeavesOfType('brain-ink')[0].view; return JSON.parse(await app.vault.adapter.read(v.file.path)).pages.map((p) => p.s.length) })
    const at = async (n, pts) => { const b = await pg.locator('.brain-ink-page').nth(n).boundingBox(); return pts.map(([x, y]) => [b.x + x, b.y + y]) }
    const label = (t) => pg.click(`.brain-ink-bar [aria-label="${t}"]`)

    const says = (t) => pg.evaluate((t) => [...document.querySelectorAll('.notice')].some((n) => n.innerText.includes(t)), t)
    const tap = async (x, y) => { const p = await at(0, [[x, y]]); await touch('touchStart', p); await touch('touchEnd', []) }
    await tap(300, 300)
    assert((await says('tipp oben auf die Hand')) && (await count())[0] === 0)
    // A photo straight from the iPad becomes the first page of an empty notebook, and one undo removes it again.
    const png = Buffer.from(await pg.evaluate(async () => { const b = new Uint8Array(await app.vault.adapter.readBinary('Physik/Tafelbild.png')); let s = ''; for (const x of b) s += String.fromCharCode(x); return btoa(s) }), 'base64')
    const [chooser] = await Promise.all([pg.waitForEvent('filechooser'), (async () => { await label('PDF oder Bild einfügen'); await pg.click('.menu-item:has-text("Kamera")') })()])
    await chooser.setFiles({ name: 'image.png', mimeType: 'image/png', buffer: png })
    await pg.waitForFunction(() => app.workspace.getLeavesOfType('brain-ink')[0].view.doc.pages[0].bg?.file.endsWith('image.png'))
    assert.deepEqual(await count(), [0])
    await label('Rückgängig')
    assert(!(await pg.evaluate(`${view}.doc.pages[0].bg`)))
    ok('Foto vom iPad einfügen, Hinweis für alle ohne Stift')

    await pen(await at(0, Array.from({ length: 80 }, (_, i) => [90 + i * 7, 210 + Math.sin(i / 7) * 60])))
    await label('Textmarker')
    await pen(await at(0, [[90, 330], [300, 332], [600, 330]]))
    const first = await pg.evaluate(`${view}.doc.pages[0].s[0].p`)
    assert(first.length > 100 && new Set(first.filter((_, i) => i % 3 === 2)).size > 3)
    await label('Radierer')
    await pg.click('.brain-act:has-text("Ganzer Strich")')
    await pen(await at(0, [[320, 310], [320, 350]]))
    assert.deepEqual(await count(), [1])
    await label('Rückgängig')
    assert.deepEqual(await count(), [2])
    await label('Wiederholen')
    await label('Rückgängig')
    await label('Stift')
    assert(await pg.evaluate(() => { const d = [...document.querySelectorAll('.brain-pen div')]; return d.length === 5 && d.every((x) => x.offsetWidth > 10) }))
    await shot('mitschrift')
    ok('Druckstärke, Textmarker, Radierer, Rückgängig')

    // Fingers: ignored until switched on, two fingers scroll and zoom.
    await pause(1100)
    await tap(200, 400)
    assert.deepEqual(await count(), [2])
    await label('Mit dem Finger schreiben')
    await tap(200, 400)
    assert.deepEqual(await count(), [3])
    const z = () => pg.evaluate(`({ zoom: ${view}.zoom, top: ${view}.scroller.scrollTop })`)
    await touch('touchStart', [[400, 600], [600, 600]])
    for (let i = 1; i <= 10; i++) await touch('touchMove', [[400 - i * 8, 600 - i * 10], [600 + i * 8, 600 - i * 10]])
    await touch('touchEnd', [])
    const zoomed = await z()
    assert(zoomed.zoom > 1.6 && zoomed.top > 100, JSON.stringify(zoomed))
    assert.deepEqual(await count(), [3])
    await label('Mit dem Finger schreiben')
    ok('Finger schreibt nur auf Wunsch, zwei Finger scrollen und zoomen')

    // Pencil plus resting palm. Chromium has no pencil touches, so the events are made by hand the way iPadOS sends them.
    const palm = await pg.evaluate(() => {
      const v = app.workspace.getLeavesOfType('brain-ink')[0].view, el = v.els[0], sc = v.scroller, r = sc.getBoundingClientRect()
      const T = (id, x, y, touchType) => Object.defineProperty(new Touch({ identifier: id, target: el, clientX: r.left + x, clientY: r.top + y }), 'touchType', { value: touchType })
      const fire = (type, all, changed) => { const e = new TouchEvent(type, { bubbles: true, cancelable: true, touches: all, targetTouches: all, changedTouches: changed }); el.dispatchEvent(e); return e.defaultPrevented }
      const P = (type, id, kind, x, y) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: id, pointerType: kind, pressure: 0.5, clientX: r.left + x, clientY: r.top + y }))
      v.setZoom(1, 0, 0)
      sc.scrollTop = 0
      const n = v.doc.pages[0].s.length, hand = [T(1, 500, 400, 'direct'), T(2, 560, 420, 'direct')]
      fire('touchstart', hand, hand) // the palm lands first, as two touches
      P('pointerdown', 9, 'pen', 100, 300)
      const tip = T(3, 100, 300, 'stylus')
      const blocked = fire('touchstart', [...hand, tip], [tip])
      for (let i = 1; i < 20; i++) { P('pointermove', 9, 'pen', 100 + i * 5, 300 + (i % 4) * 5); fire('touchmove', [T(1, 500 + i, 400 + i * 3, 'direct'), hand[1], tip], [hand[0]]) }
      P('pointerup', 9, 'pen', 200, 300)
      fire('touchend', hand, [tip])
      fire('touchmove', [T(1, 520, 480, 'direct'), hand[1]], [hand[0]])
      fire('touchend', [], hand)
      const strokes = v.doc.pages[0].s.length - n
      // Finger writing is on and the hand lands first: it must neither write nor keep the pencil from writing.
      v.finger = true
      v.lastPen = -1e6
      const m = v.doc.pages[0].s.length
      P('pointerdown', 20, 'touch', 500, 400)
      P('pointermove', 20, 'touch', 520, 420)
      P('pointerdown', 21, 'pen', 100, 500)
      P('pointermove', 20, 'touch', 540, 440)
      for (let i = 1; i < 9; i++) P('pointermove', 21, 'pen', 100 + i * 9, 500)
      P('pointerup', 21, 'pen', 180, 500)
      P('pointerup', 20, 'touch', 540, 440)
      v.finger = false
      const added = v.doc.pages[0].s.slice(m)
      return { strokes, zoom: v.zoom, top: sc.scrollTop, blocked, both: added.length, left: added[0]?.p[0] < 200 }
    })
    assert.deepEqual(palm, { strokes: 1, zoom: 1, top: 0, blocked: true, both: 1, left: true })
    ok('aufgelegte Hand stört den Stift nicht')

    await pause(2600)
    assert.deepEqual(await saved(), await count())
    // More is written while Obsidian still reports the save before.
    const old = await pg.evaluate(`app.vault.adapter.read(${view}.file.path)`)
    await pen(await at(0, [[100, 460], [200, 470], [300, 460]]))
    const n = await count()
    await pg.evaluate((old) => app.workspace.getLeavesOfType('brain-ink')[0].view.setViewData(old, false), old)
    assert.deepEqual(await count(), n)
    ok('speichert von selbst und verliert dabei keine neuen Striche')

    const insert = async (name, wait) => { await label('PDF oder Bild einfügen'); await pg.click('.menu-item:has-text("Aus dem Vault")'); await pg.waitForSelector('.prompt input'); await pg.fill('.prompt input', name); await pause(200); await pg.keyboard.press('Enter'); await pause(wait) }
    await insert('Skript', 1500)
    assert.equal((await count()).length, 3)
    await pen(await at(1, [[100, 260], [350, 265], [600, 260]]))
    await shot('mitschrift-pdf')
    await insert('Tafelbild', 800)
    assert.equal((await count()).length, 4)
    await pg.click('.brain-ink-bar [aria-label="Mehr"]')
    await pg.click('.menu-item:has-text("löschen")')
    assert.equal((await count()).length, 3)
    await label('Rückgängig')
    assert.equal((await count()).length, 4)
    ok('Seite löschen und zurückholen')
    // Closed right after writing: the last stroke has to be in the file at once, not two seconds later.
    await pause(2500)
    await pen(await at(1, [[100, 360], [350, 365], [600, 360]]))
    const before = await count(), path = await pg.evaluate(`${view}.file.path`)
    await pg.evaluate(() => app.workspace.getLeavesOfType('brain-ink')[0].detach())
    await pause(300)
    assert.deepEqual(JSON.parse(await pg.evaluate((p) => app.vault.adapter.read(p), path)).pages.map((p) => p.s.length), before)
    await pg.evaluate((p) => brain.openFile(app.vault.getAbstractFileByPath(p)), path)
    await pause(600)
    assert.deepEqual(await count(), before)
    ok('PDF und Bild beschreiben, Schließen und Öffnen erhält alles')

    await pg.evaluate(`(() => { const v = ${view}; for (let i = 0; i < 40; i++) v.doc.pages.push({ h: 1414, s: [] }); v.layout() })()`)
    await pause(500)
    assert((await pg.locator('.brain-ink-page canvas').count()) < 8)
    const claude = await server(pg)
    await pg.evaluate(() => app.secretStorage.setSecret('brain-claude-key', 'sk-test'))
    claude.say('Die Schwingung')
    claude.say('Zweite Seite')
    await pg.evaluate(`${view}.toText()`)
    const text = await pg.evaluate(async () => app.vault.read(app.vault.getFiles().find((f) => f.basename.endsWith('(Text)'))))
    assert(text.includes('Die Schwingung') && text.includes('Zweite Seite') && claude.sent[0].body.messages[0].content[0].source.media_type === 'image/jpeg')
    claude.close()
    ok('lange Hefte schonen den Speicher, Handschrift wird zu Text')
    const kept = await pg.evaluate(`(() => { const v = ${view}; v.setViewData('{kaputt', true); return v.getViewData() })()`)
    assert.equal(kept, '{kaputt')
    ok('eine beschädigte Datei wird nie überschrieben')
  },

  async claude({ pg, ok, shot, cmd, pause }) {
    await fill(pg)
    const api = await server(pg)
    await cmd('raum-claude')
    const ask = async (q) => { await pg.fill('.brain-foot input', q); await pg.press('.brain-foot input', 'Enter') }
    const last = () => pg.evaluate(() => [...document.querySelectorAll('.msg')].at(-1)?.innerText)
    const idle = async () => { await pg.waitForFunction(() => !brain.talk.busy, null, { timeout: 15000 }); await pause(250) }
    const usd = () => pg.evaluate(() => brain.settings.usage.usd)
    const has = (p) => pg.evaluate((p) => !!app.vault.getAbstractFileByPath(p), p)
    const notices = () => pg.evaluate(() => [...document.querySelectorAll('.notice')].map((n) => n.innerText).join('|'))

    await ask('Hallo')
    await pause(300)
    assert((await notices()).includes('API-Schlüssel'))
    assert.equal(await pg.inputValue('.brain-foot input'), 'Hallo')
    await pg.evaluate(() => app.secretStorage.setSecret('brain-claude-key', 'sk-test'))
    ok('fehlender Schlüssel wird erklärt, die Frage bleibt stehen')

    api.say([{ type: 'thinking', signature: 'sig' }, { type: 'text', text: 'Ich lege das an.' },
      { type: 'tool_use', id: 'a', name: 'notiz_anlegen', input: { pfad: '.obsidian/plugins/x', inhalt: 'x' } },
      { type: 'tool_use', id: 'b', name: 'notiz_anlegen', input: { pfad: 'Physik/Lernplan', inhalt: '# Lernplan' } }], 'tool_use')
    api.say(`Dein **Lernplan** liegt in [[Lernplan]].\n\n1. [[Schwingungen]] lesen, vor allem $T = \\frac{1}{f}$\n2. Karten üben\n\n${'Und noch etwas mehr Text. '.repeat(6)}`, 'end_turn', { ms: 60 })
    await ask('Mach mir einen Lernplan für Physik')
    await pg.waitForFunction(() => document.querySelector('.msg.wait .text')?.innerText.includes('Lernplan liegt'))
    assert(await pg.isVisible('text=Stopp'))
    await idle()
    await shot('claude')
    const m = api.sent[1].body.messages, res = m.at(-1).content, req = api.sent[0]
    assert(res[0].is_error && !res[1].is_error && m.at(-2).content[0].signature === 'sig' && (await has('Physik/Lernplan.md')))
    assert(req.body.stream && req.body.fallbacks === 'default' && req.headers.authorization === 'Bearer sk-test' && req.body.tools.every((t) => t.eager_input_streaming))
    assert(Math.abs((await usd()) - 0.012) < 1e-9)
    ok('Antwort erscheint laufend, Notiz angelegt, .obsidian gesperrt, Kosten gezählt')
    await pg.click('.msg a.internal-link:has-text("Schwingungen")')
    await pause(500)
    assert.equal(await pg.evaluate(() => app.workspace.getActiveFile()?.path), 'Physik/Schwingungen.md')
    await cmd('raum-claude')

    api.say('Langer Text. '.repeat(80), 'end_turn', { ms: 60 })
    const cost = await usd()
    await ask('Erzähl viel')
    await pg.waitForFunction(() => document.querySelector('.msg.wait .text')?.innerText.length > 60)
    await pg.click('text=Stopp')
    await idle()
    assert((await last()).includes('Langer Text') && (await last()).includes('Gestoppt') && (await usd()) > cost)
    ok('Stopp behält den Text und zählt ihn mit')

    api.say([{ type: 'tool_use', id: 'c', name: 'notiz_anlegen', raw: '{"pfad": "Kaputt.md", "inhalt": "halb' }], 'tool_use')
    api.say('Nochmal versucht.')
    await ask('Notiz')
    await idle()
    assert(!(await has('Kaputt.md')) && api.sent.at(-1).body.messages.at(-1).content[0].content.includes('INVALID_JSON'))
    api.say([{ type: 'thinking', signature: 'alt' }, { type: 'tool_use', id: 'x', name: 'notiz_anlegen', input: { pfad: 'Kaputt.md', inhalt: 'x' } },
      { type: 'fallback', from: { model: 'a' }, to: { model: 'b' } }, { type: 'tool_use', id: 'y', name: 'aufgaben_zeigen', input: {} }], 'tool_use')
    api.say('Fertig nach dem Wechsel.')
    await ask('Weiter')
    await idle()
    assert.deepEqual(api.sent.at(-1).body.messages.at(-2).content.map((x) => x.type), ['fallback', 'tool_use'])
    assert(!(await has('Kaputt.md')))
    ok('halbe Notizen werden nie geschrieben, auch nicht beim Modellwechsel')

    const use = (id, name, input) => ({ type: 'tool_use', id, name, input })
    api.say([use('l', 'notiz_lesen', { pfad: 'Physik/Heft.pdf' }), use('s', 'notizen_suchen', { suche: 'Pendel' })], 'tool_use')
    api.say([use('p', 'pdf_ansehen', { pfad: 'Physik/Heft.pdf' }), use('q', 'pdf_ansehen', { pfad: 'Physik/Heft.pdf', ab_seite: 7 }), use('r', 'pdf_ansehen', { pfad: 'Physik/Heft.pdf', ab_seite: 9 })], 'tool_use')
    for (let i = 0; i < 4; i++) api.say([use(`v${i}`, 'pdf_ansehen', { pfad: 'Physik/Heft.pdf' })], 'tool_use')
    api.say([use('w', 'pdf_ansehen', { pfad: 'Physik/Heft.pdf' })], 'tool_use')
    api.say('Das ist eine Schwingung.')
    await ask('Was steht in meinem Heft?')
    await idle()
    const res2 = api.sent.at(-1).body.messages.flatMap((x) => (Array.isArray(x.content) ? x.content : [])).filter((x) => x.type === 'tool_result')
    const [read, found, p1, p7, p9] = res2.map((x) => x.content)
    assert(read.includes('pdf_ansehen') && found.startsWith('Nichts gefunden.') && found.includes('Physik/Heft.pdf (8 Seiten)') && !found.includes('Skript'))
    assert.deepEqual([p1[0].text, p1.length, p7[0].text, p7.length, p9], ['Physik/Heft.pdf, Seite 1 bis 6 von 8', 7, 'Physik/Heft.pdf, Seite 7 bis 8 von 8', 3, 'Diese PDF hat nur 8 Seiten.'])
    assert.deepEqual(res2.slice(5).map((x) => (x.is_error ? 'genug' : x.content.length - 1)), [6, 6, 6, 4, 'genug'])
    const seen = await pg.evaluate(async (d) => { const i = new Image(); i.src = `data:image/jpeg;base64,${d}`; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0); const px = g.getImageData(0, 0, c.width, c.height).data; let dark = 0, light = 0; for (let k = 0; k < px.length; k += 4) if (px[k] < 90) dark++; else if (px[k] > 240) light++; return { long: Math.max(i.width, i.height), dark: dark > 1000, light: light > dark * 10 } }, p1[1].source.data)
    assert.deepEqual(seen, { long: 1560, dark: true, light: true })
    await put(pg, 'Physik/Versuch.pdf', notebook('Versuch: Auslenkang klein halten', 'Pendal: Die Masse spielt keine Rolle', 'Pendel am Faden, Lange messen'))
    api.say([use('g', 'notizen_suchen', { suche: 'Pendel' }), use('h', 'notiz_lesen', { pfad: 'Physik/Versuch.pdf' })], 'tool_use')
    api.say('Auf Seite 3.')
    await ask('Wo steht etwas zum Pendel?')
    await idle()
    const [where, words] = api.sent.at(-1).body.messages.at(-1).content.map((x) => x.content)
    assert(where.startsWith('Physik/Versuch.pdf (Seite 2, 3): ') && words.startsWith('[Handschrift ist hier automatisch erkannt') && words.includes('\n[Seite 3] Pendel am Faden'))
    ok('Claude schaut sich Handschrift in PDFs an, höchstens 30 Seiten pro Frage')

    for (const [status, type, want] of [[401, 'authentication_error', 'Schlüssel stimmt nicht'], [402, 'billing_error', 'Guthaben ist leer'], [400, 'invalid_request_error', 'zu groß']]) {
      api.fail(status, type, 'zu groß')
      await ask('Fehler')
      await idle()
      assert((await notices()).includes(want), want)
    }
    api.say('Es bricht mitten im Satz', '', { cut: true })
    await ask('Netz weg')
    await idle()
    assert((await last()).includes('Es bricht') && (await last()).includes('Unterbrochen'))
    ok('falscher Schlüssel, leeres Guthaben und Verbindungsabbruch')

    api.say('Im Hintergrund fertig.', 'end_turn', { ms: 80 })
    await ask('Hintergrund')
    await pause(150)
    await pg.evaluate(() => app.workspace.getLeavesOfType('brain-room').forEach((l) => l.detach()))
    await idle()
    await cmd('raum-claude')
    assert((await last()).includes('Hintergrund fertig'))
    await pg.evaluate(() => { brain.settings.budget = 0.001 })
    await ask('Limit')
    await idle()
    assert((await notices()).includes('Monatslimit'))
    assert(!(await pg.evaluate(() => app.vault.adapter.read('.obsidian/plugins/brain-zentrale/data.json'))).includes('sk-test'))
    api.close()
    ok('Antwort übersteht das Schließen, Limit stoppt, Schlüssel steht nicht in den Einstellungen')
  },
}

;(async () => {
  download()
  const only = process.argv.slice(2)
  const names = Object.keys(parts).filter((n) => !only.length || only.includes(n))
  const failed = await Promise.all(names.map(async (name) => {
    let a
    try {
      a = await start(name, name === 'paket' && path.join(dist, 'Brain.zip'))
      await parts[name](a)
      const bad = a.errors.filter((e) => !/Failed to load resource|ERR_/.test(e))
      assert.deepEqual(bad, [])
      return 0
    } catch (e) {
      console.error(`FEHLER ${name}: ${e.stack}`)
      await a?.shot(`fehler-${name}`).catch(() => {})
      return 1
    } finally {
      await a?.close()
    }
  }))
  process.exit(failed.some(Boolean) ? 1 : 0)
})()
