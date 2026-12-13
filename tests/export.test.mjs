import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parse } from 'parse5'

const read = (path) => readFileSync(new URL('../out/' + path, import.meta.url), 'utf8')
const site = 'https://time-pi.com'

function* descendants(node) {
  for (const child of node.childNodes ?? []) {
    yield child
    if (child.tagName !== 'script' && child.tagName !== 'style') yield* descendants(child)
  }
}

const attr = (node, name) => node.attrs?.find((a) => a.name === name)?.value
const textContent = (node) =>
  [...descendants(node)]
    .filter((child) => child.nodeName === '#text')
    .map((child) => child.value)
    .join('')

for (const route of ['/', '/guide/']) {
  test('Static discovery and answers on ' + route, () => {
    const html = read(route.slice(1) + 'index.html')
    const url = site + route
    assert.ok(html.includes('<link rel="canonical" href="' + url + '"'))
    assert.ok(html.includes('property="og:url" content="' + url + '"'))
    assert.ok(html.includes('property="og:image" content="' + site + '/social.png"'))
    assert.ok(html.includes('name="twitter:card" content="summary_large_image"'))
    assert.ok(html.includes('name="robots" content="index, follow'))
    assert.doesNotMatch(html, /\.home\b|192\.168\.|DEV_ORIGIN/)
    const nodes = [...descendants(parse(html))]
    const elements = (tag) => nodes.filter((node) => node.tagName === tag)
    const schema = elements('script')
      .filter((node) => attr(node, 'type') === 'application/ld+json')
      .flatMap((node) => JSON.parse(textContent(node))['@graph'])
    assert.equal(elements('h1').length, 1)
    const commands = elements('code').map(textContent)
    assert.ok(commands.some((value) => value === 'ntp1.time-pi.com'))
    if (route === '/') {
      assert.ok(schema.some((d) => d['@type'] === 'WebSite' && d.url === url))
      assert.ok(elements('a').some((node) => attr(node, 'href') === '/guide/'))
      assert.ok(commands.includes('server ntp1.time-pi.com iburst'))
    } else {
      const text = textContent(elements('main')[0])
      const faq = schema.find((d) => d['@type'] === 'FAQPage')
      assert.ok(faq.mainEntity.length >= 3)
      for (const q of faq.mainEntity) {
        assert.ok(text.includes(q.name))
        assert.ok(text.includes(q.acceptedAnswer.text))
      }
    }
  })
}

test('Site map, bot guidance and preview image are ready', () => {
  assert.ok(read('robots.txt').includes('Sitemap: ' + site + '/sitemap.xml'))
  assert.deepEqual(
    [...read('sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]),
    [site + '/', site + '/guide/'],
  )
  assert.match(read('llms.txt'), /^# Time Pi\n\n> /)
  assert.ok(read('llms.txt').includes(site + '/llms-full.txt'))
  assert.match(read('llms-full.txt'), /(?:^|\s)ntp1\.time-pi\.com(?:\s|$)/)
  const png = readFileSync(new URL('../out/social.png', import.meta.url))
  assert.equal(png.readUInt32BE(16), 1200)
  assert.equal(png.readUInt32BE(20), 630)
})
