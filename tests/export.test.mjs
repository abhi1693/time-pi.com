import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (path) => readFileSync(new URL('../out/' + path, import.meta.url), 'utf8')
const site = 'https://time-pi.com'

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
    const schema = [
      ...html.matchAll(/<script type="application\/ld\+json">([\s\S]+?)<\/script>/g),
    ].flatMap((m) => JSON.parse(m[1])['@graph'])
    const text = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, '').replaceAll('<!-- -->', '')
    assert.equal((text.match(/<h1\b/g) || []).length, 1)
    assert.ok(text.includes('ntp1.time-pi.com'))
    if (route === '/') {
      assert.ok(schema.some((d) => d['@type'] === 'WebSite' && d.url === url))
      assert.ok(text.includes('href="/guide/"'))
      assert.ok(text.includes('server ntp1.time-pi.com iburst'))
    } else {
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
  assert.ok(read('llms-full.txt').includes('ntp1.time-pi.com'))
  const png = readFileSync(new URL('../out/social.png', import.meta.url))
  assert.equal(png.readUInt32BE(16), 1200)
  assert.equal(png.readUInt32BE(20), 630)
})
