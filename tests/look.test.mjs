/* The layout and size of one collection. Run: npm test */
import assert from 'node:assert/strict'
import { chooseOwnLook, lookOf, NO_LOOK, withLook } from '../src/utils/look.js'

const check = (name, work) => { try { work(); console.log('ok   ' + name) } catch (e) { process.exitCode = 1; console.log('FAIL ' + name + '\n     ' + e.message) } }
const board = { layout: 'compact', size: 'large', showNotes: true }

check('a collection follows the board until it gets a layout or size of its own', () => {
  assert.deepEqual(lookOf(board, NO_LOOK, 'a'), { layout: 'compact', size: 'large' })
  const look = chooseOwnLook(NO_LOOK, 'a', 'layout', 'gallery')
  assert.deepEqual(lookOf(board, look, 'a'), { layout: 'gallery', size: 'large' })
  assert.deepEqual(lookOf(board, look, 'b'), { layout: 'compact', size: 'large' })
  assert.deepEqual(lookOf({ layout: 'list', size: 'small' }, look, 'a'), { layout: 'gallery', size: 'small' })
})

check('layout and size are chosen and given back one by one', () => {
  const both = chooseOwnLook(chooseOwnLook(NO_LOOK, 'a', 'layout', 'list'), 'a', 'size', 'medium')
  assert.deepEqual(both, { own: { a: { layout: 'list', size: 'medium' } } })
  assert.deepEqual(chooseOwnLook(both, 'a', 'layout', null), { own: { a: { size: 'medium' } } })
  assert.deepEqual(chooseOwnLook(chooseOwnLook(both, 'a', 'layout', null), 'a', 'size', null), NO_LOOK)
  assert.deepEqual(NO_LOOK, { own: {} })
})

check('what is unknown or damaged follows the board', () => {
  assert.deepEqual(withLook({ own: { a: { layout: 'spiral', size: 'small', more: 1 }, b: { layout: 7 }, c: null, d: 'list' } }), { own: { a: { size: 'small' } } })
  assert.deepEqual(withLook(null), NO_LOOK)
})
