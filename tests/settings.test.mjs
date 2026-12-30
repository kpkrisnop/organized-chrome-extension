/* The settings of this computer, and finding a tab that is already open. Run: npm test */
import assert from 'node:assert/strict'
import { DEFAULTS, withDefaults } from '../src/utils/settings.js'
import { findOpenTab } from '../src/utils/tabs.js'

const check = (name, work) => { try { work(); console.log('ok   ' + name) } catch (e) { process.exitCode = 1; console.log('FAIL ' + name + '\n     ' + e.message) } }

check('missing and unknown settings get their default, and settings of a later version stay', () => {
  assert.deepEqual(withDefaults(null), DEFAULTS)
  const settings = withDefaults({ layout: 'spiral', size: 'large', showTabs: false, openIn: 7, later: 'kept' })
  assert.deepEqual(settings, { ...DEFAULTS, size: 'large', showTabs: false, later: 'kept' })
})

check('a closed line of the top bar stays closed, and damaged values do not', () => {
  const at = { board: 'b', at: 5 }
  const stored = { offerNote: false, tabsNote: false, importedSince: [at] }
  assert.deepEqual(withDefaults(stored), { ...DEFAULTS, ...stored })
  assert.deepEqual(withDefaults({ offerNote: 0, tabsNote: 'no', importedSince: 'b' }), DEFAULTS)
  assert.deepEqual(withDefaults({ importedSince: [null, 7, { board: 'b' }, { at: 5 }, at] }).importedSince, [at])
})

check('an open tab is found by its whole address, first in this window', () => {
  const tabs = [
    { id: 1, windowId: 1, url: 'https://example.com/' },
    { id: 2, windowId: 2, url: 'https://example.com/' },
    { id: 3, windowId: 2, url: 'https://example.com/page#part' },
    { id: 4, windowId: 2 },
  ]
  assert.equal(findOpenTab(tabs, 'https://example.com', 2).id, 2)
  assert.equal(findOpenTab(tabs, 'https://example.com', 9).id, 1)
  assert.equal(findOpenTab(tabs, 'https://example.com/page', 2), null)
  assert.equal(findOpenTab(tabs, 'not an address', 2), null)
})
