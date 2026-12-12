import { mkdirSync, copyFileSync } from 'node:fs'
mkdirSync('/tmp/phase', { recursive: true })
copyFileSync('tests/phase-preview/index.html', '/tmp/phase/index.html')
import { build } from 'esbuild'
import { writeFileSync } from 'node:fs'
const out = await build({
  entryPoints: ['tests/phase-preview/demo.jsx'],
  bundle: true,
  minify: true,
  write: false,
  outdir: '/tmp/phase',
  jsx: 'automatic',
  define: { 'import.meta.env': '{}', 'process.env.NODE_ENV': '"production"' },
  loader: { '.woff2': 'dataurl', '.svg': 'dataurl' },
})
for (const f of out.outputFiles) writeFileSync(f.path, f.contents)
