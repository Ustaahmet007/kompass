import { build } from 'esbuild'
await build({
  entryPoints: ['src/main.ts'],
  bundle: true,
  outfile: 'main.js',
  format: 'cjs',
  target: 'es2021',
  minify: true,
  external: ['obsidian'],
  loader: { '.webp': 'dataurl' },
  logLevel: 'info',
})
// Older iPads don't understand nested rules, so they are flattened here.
await build({ entryPoints: ['src/styles.css'], outfile: 'styles.css', target: 'safari15', bundle: true, loader: { '.woff2': 'dataurl' }, logLevel: 'info' })
