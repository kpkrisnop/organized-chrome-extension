/* Find duplicate links. Run: npm test */
import assert from 'node:assert/strict'
import { removeCard, restoreCard } from '../src/utils/boardEdits.js'
import { findDuplicates, placesByCard } from '../src/utils/duplicates.js'
import { isSamePage } from '../src/utils/helpers.js'

const check = (name, work) => { try { work(); console.log('ok   ' + name) } catch (e) { process.exitCode = 1; console.log('FAIL ' + name + '\n     ' + e.message) } }
const card = (id, url) => ({ id, url, title: id })
const board = (id, ...cards) => ({ board: { id, name: id }, lists: [{ id: id + '-list', title: 'List', cards }] })
const found = (...all) => findDuplicates(all).map((g) => g.places.map((p) => p.card.id))

check('http, www., capitals in the website name and the last / make no difference', () => {
  for (const url of ['http://example.com/a', 'https://www.example.com/a', 'https://EXAMPLE.com/a/', ' https://example.com/a ']) {
    assert.ok(isSamePage(url, 'https://example.com/a'), url)
  }
  assert.ok(isSamePage('https://example.com/a/?x=1', 'http://example.com/a?x=1'))
})

check('the query, the # part and capitals in the path do', () => {
  for (const url of ['https://example.com/a?x=1', 'https://example.com/a#b', 'https://example.com/A', 'https://m.example.com/a', 'https://example.com/a?next=/']) {
    assert.ok(!isSamePage(url, 'https://example.com/a'), url)
  }
  assert.ok(!isSamePage('https://example.com/#/', 'https://example.com/#'))
  assert.ok(!isSamePage('https://example.com/a?next=/', 'https://example.com/a?next='))
  assert.ok(!isSamePage('javascript:A()', 'javascript:a()'))
})

check('across boards, and only what is there twice', () => {
  assert.deepEqual(found(board('one', card('a', 'https://x.example/'), card('b', 'https://y.example')), board('two', card('c', 'http://www.x.example'))), [['a', 'c']])
  assert.deepEqual(found(board('one', card('a', 'https://x.example/'))), [])
  assert.deepEqual(found(board('one', card('a', ''), card('b', ''))), [])
})

check('the same card id on two boards is two places', () => {
  const all = [board('one', card('a', 'https://x.example')), board('two', card('a', 'https://x.example'))]
  assert.equal(findDuplicates(all)[0].places.length, 2)
  assert.equal(placesByCard(all).size, 2)
})

check('a place holds what Undo needs', () => {
  const all = [board('one', card('a', 'https://x.example'), card('b', 'https://x.example'), card('c', 'https://z.example'))]
  const place = findDuplicates(all)[0].places[1]
  assert.deepEqual(restoreCard(place.list, place.card, place.index)(removeCard('b')(all[0].lists)), all[0].lists)
})
