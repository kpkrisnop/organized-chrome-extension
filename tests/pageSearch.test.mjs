/* Search in the text of pages. The pages are made up. Run: npm test */
import assert from 'node:assert/strict'
import { foldAll, prepare, search } from '../src/utils/fuzzy.js'
import { passageOf, prepareSite, searchPages, tidy } from '../src/utils/pageSearch.js'

const check = (name, work) => { try { work(); console.log('ok   ' + name) } catch (e) { process.exitCode = 1; console.log('FAIL ' + name + '\n     ' + e.message) } }
const link = (name, card, text) => ({ name, card: foldAll(tidy(card)), page: text === undefined ? undefined : prepareSite([{ text }])[0] })
const find = (query, items) => searchPages(query, items).map((f) => f.item.name)
const marked = (query, item) => { const [f] = searchPages(query, [item]); const p = passageOf(item.page, f.at, query); return [p.text, [...p.hits].sort((a, b) => a - b).map((i) => p.text[i]).join('')] }

const links = [
  link('roses', 'Garden tips', 'How to grow Roses in a dry summer.\nWater them early.'),
  link('thai', 'คลิป', 'วันนี้พาไปสวนเฉลิมพระเกียรติ'),
  link('bread', 'Bread', 'Flour, water and salt'),
  link('unread', 'Mail'),
]

check('a word in one page finds exactly that link, and a word in none finds nothing', () => {
  assert.deepEqual(find('SUMMER', links), ['roses'])
  assert.deepEqual(find('สวนเฉลิม', links), ['thai'])
  assert.deepEqual(find('sumer', links), []) // no typing mistake is guessed
  assert.deepEqual(find('', links), [])
})

check('words can be divided over card and page, and all must be there', () => {
  assert.deepEqual(find('garden summer', links), ['roses'])
  assert.deepEqual(find('bread summer', links), [])
  assert.deepEqual(find('garden tips', links), []) // all on the card: not only in the page
})

check('invisible spaces, accents and other ways to write a letter do not hide a word', () => {
  const items = [link('a', '', 'สวน\u200bเฉลิม'), link('b', '', 'un cafe\u0301 noir'), link('c', '', 'น\u0e4d\u0e32'), link('d', '', 'I don\u2019t use e\u2011mail for \ufb01les')]
  assert.deepEqual(find('สวนเฉลิม', items), ['a'])
  assert.deepEqual(find('café', items), ['b'])
  assert.deepEqual(find('cafe', items), ['b'])
  assert.deepEqual(find('นำ', items), ['c'])
  assert.deepEqual(find("don't e-mail files", items), ['d'])
  assert.deepEqual(find('ΟΔΟΣ', [link('e', '', 'η οδός μου'), link('f', '', 'η οδος μου')]), ['f'])
  assert.deepEqual(find('οδος', [link('g', '', 'Η ΟΔΟΣ')]), ['g'])
})

check('best first: whole words, close together, several times', () => {
  const far = 'x '.repeat(400)
  assert.deepEqual(find('note', [link('inside', '', 'keynote'), link('start', '', 'notebook'), link('whole', '', 'a note'), link('twice', '', 'a note, a note, a note')]), ['twice', 'whole', 'start', 'inside'])
  assert.deepEqual(find('red car', [link('far', '', `red ${far} car`), link('near', '', 'a red car')]), ['near', 'far'])
})

check('the passage shows the place, with the words marked', () => {
  const [text, hits] = marked('needle', link('a', '', `${'hay '.repeat(200)}the needle\nis here ${'hay '.repeat(200)}`))
  assert.ok(text.startsWith('…hay') && text.includes('the needle is here') && text.length <= 221, text)
  assert.equal(hits, 'needle')
  assert.deepEqual(marked('roses', links[0]), ['How to grow Roses in a dry summer. Water them early.', 'Roses'])
})

check('a line that three pages of a website share comes last, but is found', () => {
  const of = (n) => prepareSite(Array.from({ length: n }, (_, i) => ({ text: `Accept cookies\npage ${i}` }))).map((page, i) => ({ name: i, card: '', page }))
  assert.deepEqual(find('cookies', of(3)), [0, 1, 2])
  assert.deepEqual(find('cookies', [...of(3), link('own', '', 'my cookies recipe')]), ['own', 0, 1, 2])
  assert.deepEqual(find('page cookies', of(3)), [0, 1, 2])
  assert.equal(prepareSite([{ why: 'gone' }])[0].text, '')
})

check('a long text only matches what is really there, a title also guesses', () => {
  const item = (title, other) => ({ title: prepare(title), other: prepare(other) })
  assert.equal(search('goclas', [item('Notes', 'Google Classroom')]).length, 0)
  assert.equal(search('classroom', [item('Notes', 'Google Classroom')])[0].isExact, true)
  assert.equal(search('goclas', [item('Google Classroom', '')])[0].isExact, false)
})

check('2,000 links answer in under 50 ms, and a word in 5,000 pages is found in all', () => {
  const words = 'ปลูกต้นไม้ water the roses early and often because it is dry '
  const make = (n) => Array.from({ length: n }, (_, i) => link(i, `Page ${i}`, `${i} ${words.repeat(110)}`))
  const many = make(2000)
  for (const query of ['zebra', 'roses', 'water roses dry', 'ต้นไม้']) {
    const times = [1, 2, 3].map(() => { const from = performance.now(); searchPages(query, many); return performance.now() - from })
    console.log(`     ${query}: ${Math.min(...times).toFixed(1)} ms`)
    assert.ok(Math.min(...times) < 50, `${query}: ${Math.min(...times)} ms`)
  }
  assert.equal(searchPages('roses', make(5000)).length, 5000)
})
