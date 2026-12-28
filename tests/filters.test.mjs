/* The filters of the search. Run: npm test */
import assert from 'node:assert/strict'
import { isFiltering, makeFilter, NO_FILTERS, regexError, searchRegex, sitesOf } from '../src/utils/filters.js'

const check = (name, work) => { try { work(); console.log('ok   ' + name) } catch (e) { process.exitCode = 1; console.log('FAIL ' + name + '\n     ' + e.message) } }

const at = (...local) => new Date(...local).toISOString() // a moment on this computer's clock
const cards = [
  { listId: 'a', name: 'late', url: 'https://www.example.com/1', added: at(2026, 2, 9, 23, 59) },
  { listId: 'a', name: 'early', url: 'https://example.com/2', added: at(2026, 2, 10, 0, 0) },
  { listId: 'b', name: 'end', starred: true, url: 'https://docs.example.com/', added: at(2026, 2, 11, 23, 59, 59) },
  { listId: 'b', name: 'after', url: 'https://example.org/', added: at(2026, 2, 12) },
  { listId: 'b', name: 'by id', url: 'not a link', id: 'abcdefg' + new Date(2026, 2, 11).getTime().toString(36) },
  { listId: 'a', name: 'no date', url: 'https://example.org/', id: 'x' },
]
const find = (filters) => { const isWanted = makeFilter({ ...NO_FILTERS, ...filters }); return cards.filter((c) => isWanted(c.listId, c)).map((c) => c.name) }

check('no filter keeps everything', () => {
  assert.equal(isFiltering(NO_FILTERS), false)
  assert.equal(isFiltering({ ...NO_FILTERS, to: '2026-03-10' }), true)
  assert.equal(find({}).length, cards.length)
})

check('collection and site, alone and together', () => {
  assert.deepEqual(find({ list: 'a' }), ['late', 'early', 'no date'])
  assert.deepEqual(find({ site: 'example.com' }), ['late', 'early'])
  assert.deepEqual(find({ list: 'a', site: 'example.org' }), ['no date'])
  assert.deepEqual(find({ list: 'b', site: 'example.com' }), [])
})

check('only favourites', () => {
  assert.equal(isFiltering({ ...NO_FILTERS, starred: true }), true)
  assert.deepEqual(find({ starred: true }), ['end'])
  assert.deepEqual(find({ starred: true, list: 'a' }), [])
})

check('from and to are whole days here, and a link without a date is in neither', () => {
  assert.deepEqual(find({ from: '2026-03-10', to: '2026-03-11' }), ['early', 'end', 'by id'])
  assert.deepEqual(find({ from: '2026-03-11' }), ['end', 'after', 'by id'])
  assert.deepEqual(find({ to: '2026-03-09' }), ['late'])
  assert.deepEqual(find({ from: '2026-03-12', to: '2026-03-10' }), [])
})

check('the websites: once, sorted, without www.', () => {
  assert.deepEqual(sitesOf(cards), ['docs.example.com', 'example.com', 'example.org'])
})

const texts = [
  { title: 'Zebra', url: 'https://example.com/a.pdf', other: 'Cooking\nabout animals' },
  { title: 'Banana bread', url: 'https://example.com/b', other: 'Kitchen' },
  { title: 'apple pie', url: 'https://example.com/c', other: 'Kitchen' },
  { title: 'Doughnuts', url: 'https://example.org/apple', other: '' },
]
const regex = (pattern) => searchRegex(pattern, texts).map((r) => texts[r.index].title)

check('regex: titles first, capitals make no difference', () => {
  assert.deepEqual(regex('APPLE'), ['apple pie', 'Doughnuts'])
  assert.deepEqual(regex('kitchen|animals'), ['Zebra', 'Banana bread', 'apple pie'])
  assert.deepEqual(regex('nothing'), [])
})

check('regex: ^ and $ are about the title or the address, not the note or the collection', () => {
  assert.deepEqual(regex('^[a-c]'), ['Banana bread', 'apple pie'])
  assert.deepEqual(regex('\\.pdf$'), ['Zebra'])
  assert.deepEqual(regex('^https://example\\.org'), ['Doughnuts'])
  assert.deepEqual(regex('kitchen$'), [])
})

check('regex: ^ does not find the h of https, and a space is not found where there is none', () => {
  assert.deepEqual(regex('^[f-j]'), [])
  assert.deepEqual(regex('^[^a-c]'), ['Zebra', 'Doughnuts'])
  assert.deepEqual(regex('\\s'), ['Banana bread', 'apple pie', 'Zebra'])
  assert.deepEqual(regex('^zeb|kitchen'), ['Zebra', 'Banana bread', 'apple pie'])
  assert.deepEqual(regex('^x|[$^]|\\^'), [])
})

check('regex: what is marked, also when nothing or an empty text matches', () => {
  assert.deepEqual(searchRegex('nan', texts)[0], { index: 1, hits: [2, 3, 4] })
  assert.deepEqual(searchRegex('x*', texts).map((r) => r.hits), [[], [], [], []])
})

check('a wrong regex gives a reason, and does not throw', () => {
  for (const pattern of ['(', '[a', '*', 'a{2,1}', '\\']) assert.match(regexError(pattern), /^[^/]+$/, pattern)
  assert.equal(regexError('^[a-c]'), '')
})
