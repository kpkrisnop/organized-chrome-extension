/* What the preview of an import counts, and what is saved from it. Run: npm test */
import assert from 'node:assert/strict'
import { NEW, countLinks, freeName, planImport, startItems } from '../src/utils/importPlan.js'

const check = (name, work) => { try { work(); console.log('ok   ' + name) } catch (e) { process.exitCode = 1; console.log('FAIL ' + name + '\n     ' + e.message) } }

const list = (title, ...names) => ({ id: `l-${title}`, title, cards: names.map((n) => ({ id: `c-${n}`, title: n, url: `https://${n}.example/` })) })
const parsed = (name, ...lists) => ({ name, lists, skipped: [] })
const stored = (id, ...lists) => ({ board: { id, name: id }, lists })
const start = (boards, target) => startItems([{ boards }], target)
const names = ({ lists }) => lists.map((l) => [l.title, ...l.cards.map((c) => c.title)])

check('every board with links is chosen, as a new board', () => {
  const items = start([parsed('A', list('L', 'x')), parsed('B', list('Empty'))])
  assert.deepEqual(items.map((i) => [i.name, i.isOn, i.to]), [['A', true, NEW], ['B', false, NEW]])
})

check('restoring one board chooses the board with its name, or the first one with links', () => {
  const boards = [parsed('None'), parsed('A', list('L', 'x')), parsed('Work', list('L', 'y'))]
  const chosen = (name) => start(boards, { id: 'w', name }).filter((i) => i.isOn).map((i) => [i.name, i.to])
  assert.deepEqual([chosen('Work'), chosen('Other'), chosen('None')], [[['Work', 'w']], [['A', 'w']], [['A', 'w']]])
})

check('what is not chosen is not saved', () => {
  const [a, b] = start([parsed('A', list('L', 'x'), list('M', 'y')), parsed('B', list('N', 'z'))])
  const { planned } = planImport([{ ...a, off: ['l-L'] }, { ...b, isOn: false }], [], {})
  assert.deepEqual(planned.map(names), [[['M', 'y']], []])
})

check('folders can join the outer one', () => {
  const [item] = start([{ ...parsed('A', list('F', 'x'), list('F / G', 'y')), joined: [list('F', 'x', 'y')] }, parsed('B', list('L', 'z'))])
  assert.deepEqual(names(planImport([item], [], { isJoined: true }).planned[0]), [['F', 'x', 'y']])
  assert.deepEqual(names(planImport([item], [], { isJoined: false }).planned[0]), [['F', 'x'], ['F / G', 'y']])
})

check('replacing: how many links stay, come and go, also when one is saved twice', () => {
  const items = start([parsed('A', list('L', 'a', 'b', 'new'))], { id: 'w', name: 'A' })
  const { compared } = planImport(items, [stored('w', list('L', 'a', 'a', 'b', 'gone'))], {}).planned[0]
  assert.deepEqual([compared.both, compared.added, compared.removed.map((c) => c.title)], [2, 1, ['a', 'gone']])
  const same = { ...list('L', 'a'), cards: [{ url: 'http://www.a.example' }] }
  assert.deepEqual(planImport(items, [stored('w', same)], {}).planned[0].compared.removed, [])
})

check('nothing chosen of a board: no warning, and it is not replaced', () => {
  const [item] = start([parsed('A', list('L', 'a'))], { id: 'w', name: 'A' })
  assert.equal(planImport([{ ...item, off: ['l-L'] }], [stored('w', list('L', 'a'))], {}).planned[0].compared, null)
})

check('a board that was deleted meanwhile: the import becomes a new board', () => {
  const [plan] = planImport(start([parsed('A', list('L', 'a'))], { id: 'w', name: 'A' }), [], {}).planned
  assert.deepEqual([plan.target, plan.compared, countLinks(plan.lists)], [undefined, null, 1])
})

check('links that are on a board already are skipped only for new boards', () => {
  const boards = [stored('w', list('L', 'a', 'b'))]
  const [a, b] = start([parsed('A', list('L', 'a'), list('M', 'b', 'c')), parsed('B', list('L', 'a', 'd'))])
  assert.equal(planImport([a], boards, { skips: false }).duplicates, 2)
  assert.deepEqual(names(planImport([a], boards, { skips: true }).planned[0]), [['M', 'c']])
  const both = planImport([{ ...a, isOn: false }, { ...b, to: 'w' }], boards, { skips: true })
  assert.deepEqual([both.duplicates, names(both.planned[1])], [0, [['L', 'a', 'd']]])
})

check('a link is not skipped when the board that has it is replaced in the same import', () => {
  const [a, b] = start([parsed('A', list('L', 'other')), parsed('B', list('L', 'only', 'other'))])
  const { duplicates, planned } = planImport([{ ...a, to: 'w' }, b], [stored('w', list('L', 'only'))], { skips: true })
  assert.deepEqual([duplicates, names(planned[1])], [1, [['L', 'only']]])
})

check('a name that exists gets a number', () => {
  assert.deepEqual([freeName(' Links ', []), freeName('Links', ['Links']), freeName('Links', ['Links', 'Links 2']), freeName(' ', [])], ['Links', 'Links 2', 'Links 3', 'Imported links'])
})
