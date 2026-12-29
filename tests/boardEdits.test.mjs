/* The order of the collections: adding, moving, and Undo. Run: npm test */
import assert from 'node:assert/strict'
import { addCard, addSite, colorList, editCard, insertList, moveCard, moveCards, moveCardsBack, moveListToEdge, nameCard, orderCards, orderLists, placesOf, removeCards, removeList, restoreCard, restoreCards, restoreList, starCard } from '../src/utils/boardEdits.js'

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

check('a new order of the links leaves one that was added meanwhile where it is, and other collections alone', () => {
  const lists = [{ id: 'x', title: 'X', cards: ['a', 'b', 'c', 'new'].map((id) => ({ id })) }, { id: 'y', title: 'Y', cards: [{ id: 'd' }] }]
  const next = orderCards('x', ['c', 'gone', 'a', 'b'])(lists)
  assert.equal(next[0].cards.map((c) => c.id).join(' '), 'c a b new')
  assert.equal(next[1], lists[1])
})

check('a link is added at the bottom, on top, or in front of another one', () => {
  const lists = [{ id: 'x', title: 'X', cards: [{ id: 'a' }, { id: 'b' }] }]
  const added = (place) => addCard('x', { id: 'n' }, place)(lists)[0].cards.map((c) => c.id).join('')
  assert.deepEqual([added(), added('bottom'), added('top'), added('b'), added('gone')], ['abn', 'abn', 'nab', 'anb', 'abn'])
})

check('the title of a page does not replace a name or an address that was typed meanwhile', () => {
  const lists = (card) => [{ id: 'x', title: 'X', cards: [{ id: 'a', url: 'u', title: 'a.com', customTitle: 'a.com', ...card }] }]
  const named = (card) => nameCard('a', 'u', 'a.com', 'Page')(lists(card))[0].cards[0].customTitle
  assert.deepEqual([named(), named({ customTitle: 'Mine' }), named({ url: 'v' })], ['Page', 'Mine', 'a.com'])
})

check('a colour can be set and taken away', () => {
  const [a, b] = colorList('a', 'blue')(board('a', 'b'))
  assert.deepEqual([a.color, b.color], ['blue', undefined])
  assert.deepEqual(colorList('a', null)([a, b]), board('a', 'b'))
})

const filled = () => [['a', '123'], ['b', '456'], ['c', '']].map(([id, cards]) => ({ id, title: id, cards: [...cards].map((c) => ({ id: c })) }))
const show = (lists) => lists.map((l) => l.id + l.cards.map((c) => c.id).join('')).join(' ')

check('several links move together, in the order of the board, and those already there stay', () => {
  assert.equal(show(moveCards(['5', '3', '1'], 'c')(filled())), 'a2 b46 c135')
  assert.equal(show(moveCards(['4', '1'], 'b')(filled())), 'a23 b4561 c')
  assert.equal(show(moveCards(['1', 'gone'], 'c')(filled())), 'a23 b456 c1')
  const lists = filled()
  assert.equal(moveCards(['1'], 'gone')(lists), lists)
})

check('undo of moving or deleting several puts each one back where it was', () => {
  for (const ids of [['1', '2', '3'], ['1', '3', '5'], ['2'], ['6', '4'], ['1', '2', '3', '4', '5', '6']]) {
    const places = placesOf(filled(), ids)
    assert.equal(show(moveCardsBack(places, 'c')(moveCards(ids, 'c')(filled()))), 'a123 b456 c')
    assert.equal(show(moveCardsBack(places, 'a')(moveCards(ids, 'a')(filled()))), 'a123 b456 c')
    assert.equal(show(restoreCards(places)(removeCards(ids)(filled()))), 'a123 b456 c')
  }
})

check('undo keeps what changed in between', () => {
  const places = placesOf(filled(), ['2', '3', '5'])
  let moved = moveCards(['2', '3', '5'], 'c')(filled())
  moved = editCard('2', { customTitle: 'new' })(addCard('a', { id: '7' })(removeCards(['1', '3'])(moved)))
  const back = moveCardsBack(places, 'c')(moved)
  assert.equal(show(back), 'a27 b456 c') // 3 was deleted, so it stays away
  assert.equal(back[0].cards[0].customTitle, 'new')
  assert.equal(show(moveCardsBack(places, 'c')(moveCard('5', 'a', null)(moved))), 'a275 b46 c') // 5 was moved on, so it stays there

  let deleted = removeCards(['2', '3', '5'])(filled())
  deleted = addCard('c', { id: '3' })(removeList('b')(deleted)) // a sync brought 3 back elsewhere
  assert.equal(show(restoreCards(places)(deleted)), 'a12 c3 b5')
})

check('undo goes into the collection that a sync made again, and does not make a second one', () => {
  const again = (lists) => [...lists.filter((l) => l.id !== 'b'), { id: 'new', title: 'B', cards: [{ id: '6' }] }] // another id, and Notion ignores case
  const [, b] = filled()
  assert.equal(show(restoreCard(b, b.cards[0], 0)(again(removeCards(['4'])(filled())))), 'a123 c new46')
  const places = placesOf(filled(), ['4', '5'])
  assert.equal(show(restoreCards(places)(again(removeCards(['4', '5'])(filled())))), 'a123 c new456')
  assert.equal(show(moveCardsBack(places, 'c')(again(moveCards(['4', '5'], 'c')(filled())))), 'a123 c new456')
  // The collection itself comes first, also when another one has its name.
  const twins = [{ id: 'x', title: 'b', cards: [] }, ...removeCards(['4'])(filled())]
  assert.equal(show(restoreCard(b, b.cards[0], 0)(twins)), 'x a123 b456 c')
})

check('undo of a deleted collection joins one that a sync made again, and no other', () => {
  const list = { id: 'b', title: 'B', color: 'red', cards: [{ id: '1' }, { id: '2' }] }
  const [a] = board('a')
  const again = { id: 'x', title: 'b', cards: [{ id: '2' }, { id: '3' }] }
  assert.deepEqual(restoreList(list, 1, ['a', 'b'])([a, again]), [a, { ...again, color: 'red', cards: [{ id: '1' }, { id: '2' }, { id: '3' }] }])
  assert.deepEqual(restoreList(list, 1, ['a', 'b', 'x'])([a, again]), [a, { ...list, cards: [{ id: '1' }] }, again]) // it was there before
  assert.deepEqual(restoreList(list, 0, ['a', 'b'])([a]), [list, a])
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
