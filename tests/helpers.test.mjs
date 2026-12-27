/* What Import accepts from a file. Run: npm test */
import assert from 'node:assert/strict'
import { normalizeImportedData } from '../src/utils/helpers.js'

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
