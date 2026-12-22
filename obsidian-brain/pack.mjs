// Packs what the iPad needs into dist: a vault with Brain already inside, and the same version as an update for a vault that exists.
import { copyFileSync, cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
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
