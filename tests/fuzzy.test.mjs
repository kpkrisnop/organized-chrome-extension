/* The fuzzy search. Run: npm test */
import assert from 'node:assert/strict'
import { prepare, search } from '../src/utils/fuzzy.js'

const check = (name, work) => { try { work(); console.log('ok   ' + name) } catch (e) { process.exitCode = 1; console.log('FAIL ' + name + '\n     ' + e.message) } }
const item = (name, other = '') => ({ name, title: prepare(name), other: prepare(other) })
const names = ['Google Drive', 'Google Classroom', 'YouTube', 'GitHub', 'Gmail', 'Wikipedia', 'Café menu', 'การบ้านวิชาคณิตศาสตร์ ม.5']
const items = names.map((n) => item(n))
const find = (query, list = items) => search(query, list).map((r) => r.item.name)
const marked = (query, name) => { const [r] = search(query, [item(name)]); return [...new Set(r.hits)].sort((a, b) => a - b).map((i) => name[i]).join('') }

check('the examples of the plan', () => {
  assert.deepEqual(find('googel drvie'), ['Google Drive'])
  assert.deepEqual(find('goclas'), ['Google Classroom'])
  assert.deepEqual(find('yotube'), ['YouTube'])
  assert.deepEqual(find('zzqqxx'), [])
  assert.deepEqual(find('คณิต'), [names.at(-1)])
})

check('more ways to type: a part, capitals, accents, while typing, letters in order', () => {
  assert.deepEqual(find('hub'), ['GitHub'])
  assert.deepEqual(find('CAFE'), ['Café menu'])
  assert.deepEqual(find('wikipeida'), ['Wikipedia'])
  assert.deepEqual(find('yotub'), ['YouTube'])
  assert.deepEqual(find('gd'), ['Google Drive'])
  assert.equal(find('ggl').length, 2)
  assert.deepEqual(find('drive google'), ['Google Drive'])
  assert.deepEqual(find('google wikipedia'), [])
})

check('best first: whole word, start of a word, inside, in order, typo', () => {
  const list = ['Nite', 'No one tells', 'Keynote', 'Notebook', 'A note'].map((n) => item(n))
  assert.deepEqual(find('note', list), ['A note', 'Notebook', 'Keynote', 'No one tells', 'Nite'])
})

check('the title counts more than the rest, and words can be divided over both', () => {
  const list = [item('Pictures', 'holiday photos'), item('Holiday')]
  assert.deepEqual(find('holiday', list), ['Holiday', 'Pictures'])
  assert.deepEqual(find('pictures holiday', list), ['Pictures'])
})

check('the matching letters are marked', () => {
  assert.equal(marked('goclas', 'Google Classroom'), 'GoClas')
  assert.equal(marked('drvie', 'Google Drive'), 'Drive')
  assert.equal(marked('คณิต', names.at(-1)), 'คณิต')
})

check('signs in a query are plain text', () => {
  for (const query of ['(', '\\', '[a', '.*', '   ', '😀']) assert.doesNotThrow(() => find(query))
  assert.deepEqual(find('.*'), [])
})

check('1,000 links answer in under 50 ms', () => {
  const many = Array.from({ length: 1000 }, (_, i) => item(`${names[i % 7]} number ${i}`, `example${i}.com/some/long/path a longer description of what is on this page, number ${i}`))
  find('warm up', many)
  for (const query of ['googel drvie', 'zzqqxxyy', 'n', 'descirption page']) {
    const times = [1, 2, 3].map(() => { const from = performance.now(); find(query, many); return performance.now() - from })
    assert.ok(Math.min(...times) < 50, `${query}: ${Math.min(...times)} ms`)
  }
})
