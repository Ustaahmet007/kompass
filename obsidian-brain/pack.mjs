// Packs what the iPad needs into dist: a vault with Brain already inside, and the same version as an update for a vault that exists.
import { dirname, join } from 'node:path'
import { existsSync, copyFileSync, cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'

const files = ['main.js', 'styles.css', 'manifest.json']
const { id, version } = JSON.parse(readFileSync('manifest.json', 'utf8'))
const plugin = `dist/Brain/.obsidian/plugins/${id}`

rmSync('dist', { recursive: true, force: true })
mkdirSync(plugin, { recursive: true })
for (const f of files) copyFileSync(f, `${plugin}/${f}`)
writeFileSync('dist/Brain/.obsidian/community-plugins.json', JSON.stringify([id]))
// The Files app doesn't show .obsidian. Without a visible file the vault would look empty.
cpSync('vault', 'dist/Brain', { recursive: true })
execFileSync('zip', ['-qrX', 'Brain.zip', 'Brain'], { cwd: 'dist' })
rmSync('dist/Brain', { recursive: true })
// Not a second vault as a ZIP: moved over the old one, it could replace all notes.
writeFileSync(`dist/Brain-Update-${version}.json`, JSON.stringify({ id, files: Object.fromEntries(files.map((f) => [f, readFileSync(f, 'utf8')])) }))

// "node pack.mjs stundenplan.txt" also makes an update that brings a timetable along. It is meant for one person and stays out of git.
if (process.argv[2]) {
  const parts = Object.fromEntries(files.map((f) => [f, readFileSync(f, 'utf8')]))
  if (!parts['main.js'].includes('"%%PLAN%%"')) throw new Error('Platz für den Stundenplan fehlt')
  parts['main.js'] = parts['main.js'].replaceAll('"%%PLAN%%"', () => JSON.stringify(readFileSync(process.argv[2], 'utf8').trim()))
  // Next to it may lie what else has its time every week, and the holidays.
  for (const [mark, name] of [['%%FIXED%%', 'termine.txt'], ['%%FREE%%', 'ferien.txt']]) {
    const file = join(dirname(process.argv[2]), name)
    if (existsSync(file)) parts['main.js'] = parts['main.js'].replaceAll(`"${mark}"`, () => JSON.stringify(readFileSync(file, 'utf8').trim()))
  }
  mkdirSync('privat', { recursive: true })
  writeFileSync(`privat/Brain-Update-${version}.json`, JSON.stringify({ id, files: parts }))
}
