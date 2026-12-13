// Both routes are fully prerendered and use ordinary links. Keep Next's HTML,
// metadata and inline CSS, then attach only the dashboard's browser controller.
import { readFile, writeFile } from 'node:fs/promises'
import { build } from 'esbuild'
import { parse, parseFragment, serialize } from 'parse5'

const bundle = await build({
  stdin: {
    contents: "import { mountDashboard } from './app/client'; mountDashboard()",
    resolveDir: process.cwd(),
  },
  outdir: 'out/_next/static/chunks',
  entryNames: 'time-pi-[hash]',
  bundle: true,
  minify: true,
  format: 'esm',
  target: ['chrome111', 'firefox111', 'safari16.4'],
  metafile: true,
})
const [file] = Object.keys(bundle.metafile.outputs)
const src = file.slice('out'.length)

function stripRuntime(parent) {
  const kept = []
  for (const node of parent.childNodes) {
    const attr = (key) => node.attrs?.find((a) => a.name === key)?.value
    if (node.tagName === 'script' && attr('type') !== 'application/ld+json') {
      // Fail on unrelated scripts rather than silently removing new features.
      const inline = node.childNodes[0]?.value || ''
      if (
        !attr('src')?.startsWith('/_next/') &&
        attr('id') !== '_R_' &&
        !inline.includes('self.__next_f')
      ) {
        throw new Error('Unexpected script in static export: ' + (attr('src') || inline.slice(0, 60)))
      }
      continue
    }
    if (node.tagName === 'link' && attr('as') === 'script' && attr('href')?.startsWith('/_next/'))
      continue
    if (node.childNodes) stripRuntime(node)
    kept.push(node)
  }
  parent.childNodes = kept
}

for (const path of ['out/index.html', 'out/guide/index.html']) {
  const document = parse(await readFile(path, 'utf8'))
  stripRuntime(document)
  const head = document.childNodes
    .find((n) => n.tagName === 'html')
    .childNodes.find((n) => n.tagName === 'head')
  if (path === 'out/index.html') {
    const script = parseFragment(`<script type="module" src="${src}"></script>`).childNodes[0]
    script.parentNode = head
    head.childNodes.push(script)
  }
  await writeFile(path, serialize(document))
}
