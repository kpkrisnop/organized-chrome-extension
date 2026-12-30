/* The line in the middle of the top bar. Run: npm test */
import assert from 'node:assert/strict'
import { DEFAULTS } from '../src/utils/settings.js'
import { noteOf } from '../src/utils/topNote.js'

const check = (name, work) => { try { work(); console.log('ok   ' + name) } catch (e) { process.exitCode = 1; console.log('FAIL ' + name + '\n     ' + e.message) } }
const idAt = (time) => 'abcdefg' + time.toString(36)
const DAY = Date.UTC(2026, 0, 2)
const link = { boardId: 'b', id: idAt(DAY), url: 'https://a.example' }
const counts = { links: 9, forTabs: [link] }
const line = (more, settings) => noteOf({ fill: null, isSeen: true, mayRead: false, counts, ...more, settings: { ...DEFAULTS, ...settings } })
const on = { pageText: true }
const done = (fill) => line({ isSeen: false, fill: { done: 3, total: 3, texts: 0, full: 0, sites: 0, ...fill } }, on)

check('the first line that applies: reading, done, then the offer or the links left', () => {
  const fill = { done: 42, total: 180, isRunning: true }
  assert.equal(line({ fill, isSeen: false }).text, 'Reading 42 of 180')
  assert.equal(line({ fill: { ...fill, isRunning: false, done: 180, sites: 1 }, isSeen: false }).kind, 'done')
  assert.equal(line({ fill: { ...fill, isRunning: false } }).kind, 'offer')
  assert.equal(line({ mayRead: true }, on).kind, 'tabs')
})

check('the numbers that go by are not said', () => {
  const status = (n) => line({ fill: { done: n, total: 180, isRunning: true } }).status
  assert.equal(status(1), 'Reading 180 links')
  assert.equal(status(1), status(2))
})

check('no offer once it was answered or closed, or without links', () => {
  assert.equal(line({}, { pageText: false }), null)
  assert.equal(line({}, { offerNote: false }), null)
  assert.equal(line({ counts: { links: 0, forTabs: [] } }), null)
})

check('links left only when page text is on and permitted', () => {
  assert.equal(line({ mayRead: true }, on).text, '1 more link could be searched in full')
  assert.equal(line({ mayRead: true, counts: { ...counts, forTabs: Array(180).fill(link) } }, on).text, '180 more links could be searched in full')
  assert.equal(line({ mayRead: false }, on), null)
  assert.equal(line({ mayRead: true, counts: { links: 9, forTabs: [] } }, on), null)
})

check('while another page reads, nothing is offered here', () => {
  assert.equal(line({ mayRead: true, isElsewhere: true }, on).kind, 'elsewhere')
  assert.equal(line({ isElsewhere: true }).text, 'Another page is reading your links')
})

check('once closed, links left come back only for what a later import brought', () => {
  const closed = (importedSince) => line({ mayRead: true }, { ...on, tabsNote: false, importedSince })
  assert.equal(closed([]), null)
  assert.equal(closed([{ board: 'other', at: DAY + 5 }]), null)
  assert.equal(closed([{ board: 'b', at: DAY - 5 }]), null) // added to that board after the import
  assert.equal(closed([{ board: 'b', at: DAY + 5 }]).kind, 'tabs')
})

check('done says only what is true', () => {
  assert.equal(done({ full: 142, texts: 150 }).text, 'Done. 142 more links are searched in full')
  assert.equal(done({ full: 1 }).text, 'Done. 1 more link is searched in full')
  assert.equal(done({ texts: 2, wantsText: true }).text, 'Done. No page could be read in full') // a few words only
  assert.equal(done({ inTabs: true, texts: 2, full: undefined }).text, 'Done. 2 more links are searched in full')
  assert.equal(done({ inTabs: true, full: undefined, sites: undefined }).text, 'Done. No page could be read in full')
  assert.equal(done({ sites: 1 }).text, 'Done. 1 link now has website details')
  assert.equal(done({ sites: 12, wantsText: true }).text, 'Done. 12 links now have website details')
  assert.equal(done({}).text, 'Done. No website details were found')
  assert.equal(done({ done: 0, total: 0 }), null) // there was nothing to read
})

check('stopped, with what Chrome said', () => {
  assert.equal(done({ done: 2, full: 2 }).text, 'Reading stopped')
  const failed = done({ done: 0, total: 0, error: 'No window' })
  assert.deepEqual([failed.text, failed.title], ['Reading stopped', 'Chrome says: No window'])
})
