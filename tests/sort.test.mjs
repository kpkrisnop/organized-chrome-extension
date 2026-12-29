/* Sorting only changes the view. Run: npm test */
import assert from 'node:assert/strict'
import { addedAt, generateId, makeCard, normalizeImportedData } from '../src/utils/helpers.js'
import { chooseOwnSort, chooseSort, sortBoard, sortOf, withSort } from '../src/utils/sort.js'

const check = (name, work) => { try { work(); console.log('ok   ' + name) } catch (e) { process.exitCode = 1; console.log('FAIL ' + name + '\n     ' + e.message) } }
const card = (customTitle, added) => ({ id: customTitle, customTitle, url: 'https://a.com', ...(added && { added }) })
const board = [
  { id: 'l1', title: 'b', added: '2026-03-01T00:00:00.000Z', cards: [card('Part 10', '2026-01-02T00:00:00Z'), card('part 2', '2026-01-03T00:00:00Z'), card('Émile'), card('การบ้าน')] },
  { id: 'l2', title: 'A', added: '2026-04-01T00:00:00.000Z', cards: [] },
  { id: 'l3', title: 'C', cards: [] },
]
const lists = (how) => sortBoard(board, { lists: how, cards: 'manual' }).map((l) => l.title).join(' ')
const cards = (how) => sortBoard(board, { lists: 'manual', cards: how })[0].cards.map((c) => c.customTitle)

check('manual order is the board itself, and sorting never changes it', () => {
  const copy = structuredClone(board)
  assert.equal(sortBoard(board, withSort()), board)
  for (const how of ['az', 'za', 'newest', 'oldest']) { lists(how); cards(how) }
  assert.deepEqual(board, copy)
})

check('by name: capitals do not count, 2 comes before 10', () => {
  assert.equal(lists('az'), 'A b C')
  assert.equal(lists('za'), 'C b A')
  assert.deepEqual(cards('az'), ['Émile', 'part 2', 'Part 10', 'การบ้าน'])
})

check('by date: without a date it counts as the oldest, equal ones keep the manual order', () => {
  assert.equal(lists('newest'), 'A b C')
  assert.equal(lists('oldest'), 'C b A')
  assert.deepEqual(cards('newest'), ['part 2', 'Part 10', 'Émile', 'การบ้าน'])
})

check('favourites first, both parts in the manual order, and only for links', () => {
  const cards = ['a', 'b', 'c', 'd'].map((id) => ({ id, url: 'x', ...('bd'.includes(id) && { starred: true }) }))
  const [list] = sortBoard([{ id: 'l', title: 'L', cards }], { lists: 'manual', cards: 'starred' })
  assert.equal(list.cards.map((c) => c.id).join(''), 'bdac')
  assert.deepEqual(withSort({ lists: 'starred', cards: 'starred' }), { lists: 'manual', cards: 'starred', own: {} })
})

check('an unknown sort is the manual order', () => {
  assert.deepEqual(withSort({ lists: 'constructor', cards: 'za', more: 1 }), { lists: 'manual', cards: 'za', own: {} })
  assert.deepEqual(withSort({ own: { l1: 'az', l2: 'constructor', l3: 7 } }).own, { l1: 'az' })
})

check('a collection with its own sort does not follow the board, the others do', () => {
  const two = [{ id: 'x', title: 'X', cards: [card('b'), card('a')] }, { id: 'y', title: 'Y', cards: [card('b'), card('a')] }]
  const shown = (sort) => sortBoard(two, sort).map((l) => l.cards.map((c) => c.id).join('')).join(' ')
  const own = chooseOwnSort(withSort(), 'x', 'az')
  assert.equal(shown(own), 'ab ba')
  assert.equal(shown(chooseSort(own, 'cards', 'za')), 'ab ba')
  assert.equal(shown(chooseSort(chooseOwnSort(own, 'x', 'za'), 'cards', 'az')), 'ba ab')
  assert.equal(shown(chooseOwnSort(chooseSort(own, 'cards', 'za'), 'x', null)), 'ba ba')
})

check('one in manual order stays so until the board gets another sort', () => {
  const sort = chooseOwnSort(chooseOwnSort(withSort({ cards: 'az' }), 'x', 'manual'), 'y', 'newest')
  assert.equal(sortOf(sort, 'x'), 'manual')
  assert.equal(sortOf(chooseSort(sort, 'lists', 'za'), 'x'), 'manual')
  const next = chooseSort(sort, 'cards', 'za')
  assert.deepEqual([sortOf(next, 'x'), sortOf(next, 'y')], ['za', 'newest'])
})

check('when something was added: its own date, else the time in its id', () => {
  assert.ok(Math.abs(addedAt({ id: generateId() }) - Date.now()) < 1000)
  assert.ok(Math.abs(addedAt(makeCard('a.com')) - Date.now()) < 1000)
  for (const id of ['main', 'zzzzzzzzzzzzzzz', undefined, 5]) assert.equal(addedAt({ id }), 0)
})

check('export and import keep when a link was added, also for links from before 2.1.0', () => {
  const at = Date.UTC(2026, 1, 3)
  const old = { id: 'abcdefg' + at.toString(36), url: 'https://a.com' }
  const [list] = normalizeImportedData({ lists: [{ title: 'L', cards: [old, { ...old, added: '2026-05-06T07:08:09.000Z' }, { url: 'x', added: 'no date' }] }] })
  assert.deepEqual(list.cards.map((c) => c.added), [new Date(at).toISOString(), '2026-05-06T07:08:09.000Z', undefined])
})
