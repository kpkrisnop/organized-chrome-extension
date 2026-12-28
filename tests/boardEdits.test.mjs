/* The order of the collections: adding, moving, and Undo. Run: npm test */
import assert from 'node:assert/strict'
import { addCard, addSite, colorList, editCard, insertList, moveListToEdge, orderLists, removeList, starCard } from '../src/utils/boardEdits.js'

const check = (name, work) => { try { work(); console.log('ok   ' + name) } catch (e) { process.exitCode = 1; console.log('FAIL ' + name + '\n     ' + e.message) } }
const board = (...titles) => titles.map((title) => ({ id: title, title, cards: [] }))
const order = (lists) => lists.map((l) => l.id).join(' ')
const [fresh] = board('new')

check('a new collection lands in front of the given one, or at the end', () => {
  assert.equal(order(insertList(fresh, 'a')(board('a', 'b'))), 'new a b')
  assert.equal(order(insertList(fresh, 'b')(board('a', 'b'))), 'a new b')
  assert.equal(order(insertList(fresh, null)(board('a', 'b'))), 'a b new')
  assert.equal(order(insertList(fresh, 'deleted')(board('a', 'b'))), 'a b new')
})

check('move to the top and to the bottom', () => {
  assert.equal(order(moveListToEdge('b', 'top')(board('a', 'b', 'c'))), 'b a c')
  assert.equal(order(moveListToEdge('b', 'bottom')(board('a', 'b', 'c'))), 'a c b')
  const lists = board('a', 'b')
  assert.equal(moveListToEdge('deleted', 'top')(lists), lists)
})

check('undo of a move keeps what was added, deleted and changed in between', () => {
  const before = board('c', 'a', 'b')
  const undo = orderLists(before.map((l) => l.id))
  let lists = moveListToEdge('c', 'bottom')(before)
  lists = addCard('a', { id: 'card' })(lists)
  lists = insertList(fresh, 'a')(lists)
  assert.equal(order(undo(lists)), 'new c a b')
  assert.equal(undo(lists).find((l) => l.id === 'a').cards.length, 1)
  assert.equal(order(undo(removeList('a')(lists))), 'new c b')
})

check('a colour can be set and taken away', () => {
  const [a, b] = colorList('a', 'blue')(board('a', 'b'))
  assert.deepEqual([a.color, b.color], ['blue', undefined])
  assert.deepEqual(colorList('a', null)([a, b]), board('a', 'b'))
})

check('a star can be given and taken away, and stays when the link changes', () => {
  const lists = [{ id: 'l', title: 'L', cards: [{ id: 'a', url: 'x' }, { id: 'b', url: 'y' }] }]
  const starred = starCard('b', true)(lists)
  assert.deepEqual(starred[0].cards, [{ id: 'a', url: 'x' }, { id: 'b', url: 'y', starred: true }])
  assert.equal(starred[0].cards[0], lists[0].cards[0])
  assert.equal(editCard('b', { url: 'z' })(starred)[0].cards[1].starred, true)
  assert.deepEqual(starCard('b', false)(starred), lists)
  assert.deepEqual(starCard('gone', true)(lists), lists)
})

check('another link drops the icon and the website details, and late details do not come back', () => {
  const card = { id: 'c', url: 'https://a.com', favIconUrl: 'i', site: { name: 'A' }, customTitle: 'T' }
  const lists = [{ id: 'l', title: 'L', cards: [card] }]
  assert.deepEqual(editCard('c', { customTitle: 'U' })(lists)[0].cards[0], { ...card, customTitle: 'U' })
  assert.deepEqual(editCard('c', { url: 'https://a.com' })(lists)[0].cards[0], card)
  const changed = editCard('c', { url: 'https://b.com' })(lists)
  assert.deepEqual(changed[0].cards[0], { id: 'c', url: 'https://b.com', customTitle: 'T' })
  assert.equal(addSite('c', 'https://a.com', { name: 'A' })(changed), changed)
  assert.deepEqual(addSite('c', 'https://b.com', { name: 'B' })(changed)[0].cards[0].site, { name: 'B' })
  assert.equal(addSite('gone', 'https://b.com', { name: 'B' })(changed), changed)
})
