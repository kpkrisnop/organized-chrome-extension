/* What Import accepts from a file. Run: npm test */
import assert from 'node:assert/strict'
import { cleanSite, getFaviconUrl, isSamePage, makeCard, normalizeImportedData } from '../src/utils/helpers.js'

const check = (name, work) => { try { work(); console.log('ok   ' + name) } catch (e) { process.exitCode = 1; console.log('FAIL ' + name + '\n     ' + e.message) } }

check('an imported file cannot put anything but text into a card', () => {
  const bad = { toString: 1 }
  const [list] = normalizeImportedData({ lists: [{ title: 5, cards: [{ title: bad, url: bad, favIconUrl: bad }, { title: 'T', url: 'https://t.com', favIconUrl: 'data:image/png;base64,AAAA' }] }] })
  assert.equal(list.title, '5')
  assert.deepEqual([list.cards[0].title, list.cards[0].url, list.cards[0].favIconUrl], ['', '', undefined])
  assert.equal(list.cards[1].favIconUrl, 'data:image/png;base64,AAAA')
})

check('an imported collection keeps a known colour, and only that', () => {
  const lists = normalizeImportedData({ lists: [{ title: 'A', color: 'green' }, { title: 'B', color: 'url(x)' }, { title: 'C', color: { toString: 1 } }, { title: 'D' }] })
  assert.deepEqual(lists.map((l) => l.color), ['green', undefined, undefined, undefined])
  assert.ok(!('color' in lists[1]))
})

check('export and import keep a favourite, and only a real one', () => {
  const cards = [{ url: 'https://a.com', starred: true }, { url: 'https://b.com', starred: 'yes' }, { url: 'https://c.com' }]
  const [list] = normalizeImportedData(JSON.parse(JSON.stringify({ lists: normalizeImportedData({ lists: [{ title: 'L', cards }] }) })))
  assert.deepEqual(list.cards.map((c) => c.starred), [true, undefined, undefined])
  assert.ok(!('starred' in list.cards[1]))
})

check('website details: only text, and only an https picture', () => {
  const page = 'https://example.com/a/b'
  assert.deepEqual(cleanSite({ name: ' N ', description: '<img onerror>', image: '../p.png' }, page), { name: 'N', description: '<img onerror>', image: 'https://example.com/p.png' })
  assert.deepEqual(cleanSite({ name: 5, description: {}, image: 'http://example.com/p.png' }, page), undefined)
  for (const image of ['javascript:alert(1)', 'data:image/png;base64,AA', '', null]) assert.equal(cleanSite({ image }, page), undefined)
  assert.equal(cleanSite({ description: 'x'.repeat(9000) }).description.length, 500)
  assert.equal(cleanSite(null, page), undefined)
})

check('website details: an author who is a name, and a day', () => {
  assert.deepEqual(cleanSite({ author: ' Ann ', published: '2024-03-05T23:30:00-08:00' }), { author: 'Ann', published: '2024-03-05' })
  assert.deepEqual(cleanSite({ published: 'March 5, 2024' }), { published: '2024-03-05' })
  assert.deepEqual(cleanSite({ published: '2024-03-05T08:00:00Z' }), { published: '2024-03-05' })
  assert.equal(cleanSite({ description: 'x'.repeat(498) + ' 😀' }).description, 'x'.repeat(498))
  for (const published of ['2024-02-31', '2023-02-29T10:00:00Z', 'yesterday', '5', '2024-99-99', '', null, {}]) assert.equal(cleanSite({ published }), undefined)
  assert.equal(cleanSite({ author: 'https://example.com/ann' }), undefined)
})

check('website details: a year Notion refuses is no date, and a long picture address is not cut', () => {
  for (const published of ['202403', '171234', 'March 5, 12024']) assert.equal(cleanSite({ published }), undefined)
  const site = { name: 'N', image: `https://a.com/${'ก'.repeat(900)}.png` } // 8118 characters once it is encoded
  assert.deepEqual(cleanSite(site), { name: 'N' })
  assert.deepEqual(cleanSite({ image: `https://a.com/${'x'.repeat(2100)}.png` }), undefined)
  assert.equal(cleanSite({ image: ` https://a.com/${'x'.repeat(1900)}.png ` }).image.slice(-5), 'x.png')
  for (const image of [{}, 5, ' ']) assert.equal(cleanSite({ image }, 'https://example.com/a'), undefined)
})

check('import keeps website details and drops bad ones', () => {
  const cards = [{ url: 'https://a.com', site: { name: 'A', image: 'https://a.com/p.png', more: 1 } }, { url: 'https://b.com', site: 'text' }, { url: 'https://c.com', site: { image: 'http://c.com/p.png' } }]
  const [list] = normalizeImportedData({ lists: [{ title: 'L', cards }] })
  assert.deepEqual(list.cards.map((c) => c.site), [{ name: 'A', image: 'https://a.com/p.png' }, undefined, undefined])
})

check('a typed link becomes a card, and the same page is recognised', () => {
  const { url, customTitle, customDescription } = makeCard(' example.com/x ', { note: ' why ' })
  assert.deepEqual([url, customTitle, customDescription], ['https://example.com/x', 'example.com', 'why'])
  assert.ok(isSamePage('http://www.example.com/', 'https://example.com'))
  assert.ok(!isSamePage('https://example.com/a', 'https://example.com/A'))
})

check('Google is never asked for the icon of a page in a home or office network', () => {
  assert.match(getFaviconUrl('https://www.example.com/a'), /domain=www\.example\.com&sz=32$/)
  for (const url of ['http://localhost:3000', 'https://wiki/x', 'http://192.168.1.4/', 'http://[::1]/', 'https://nas.local', 'https://git.corp', 'file:///a.pdf', 'chrome://newtab', 'no', '']) assert.equal(getFaviconUrl(url), '')
})
