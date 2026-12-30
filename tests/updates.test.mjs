import assert from 'node:assert/strict'
import { isNewer, readNotes, readReleases, REPO } from '../src/utils/updates.js'

assert.equal(isNewer('2.10.0', '2.9.1'), true)
assert.equal(isNewer('v2.3.0', '2.3.0'), false)
assert.equal(isNewer('2.3', '2.3.0'), false)
assert.equal(isNewer('2.3.1', '2.3'), true)
assert.equal(isNewer('2.2.9', '2.3.0'), false)

const release = (tag, more = {}) => ({ tag_name: tag, published_at: '2026-01-02T00:00:00Z', body: '', assets: [], ...more })
const zip = `${REPO}/releases/download/v2.10.0/tabonize-2.10.0.zip`
const releases = readReleases([
  release('v2.9.0'),
  release('v2.10.0', { assets: [{ browser_download_url: 'https://elsewhere.example/a.zip' }, { browser_download_url: zip }] }),
  release('v3.0.0', { draft: true }), release('v3.0.0', { prerelease: true }), release('nightly'), null,
])
assert.deepEqual(releases.map((r) => [r.version, r.zip]), [['2.10.0', zip], ['2.9.0', null]])
assert.deepEqual(readReleases({ message: 'Not Found' }), [])

assert.deepEqual(readNotes('**New**\r\n- Use **Export all** or `npm`, see [this](https://a.example/b)\n\n**Install:** no\n- no'), [
  { isItem: false, parts: [{ text: 'New', isBold: true }] },
  { isItem: true, parts: [{ text: 'Use ' }, { text: 'Export all', isBold: true }, { text: ' or ' }, { text: 'npm', isCode: true }, { text: ', see ' }, { text: 'this', href: 'https://a.example/b' }] },
])
assert.deepEqual(readNotes('[x](javascript:alert) <b>hi</b>'), [{ isItem: false, parts: [{ text: 'x' }, { text: ' <b>hi</b>' }] }])
console.log('updates tests passed')
