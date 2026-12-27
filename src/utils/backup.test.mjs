/* Self-check for the parts of backup.js that fail silently: base64 encoding,
 * the failure back-off, and the staleness signal that drives the navbar
 * warning. Run: node src/utils/backup.test.mjs */
import assert from 'node:assert'
import { encodeBase64, shouldRun, isStale } from './backup.js'

const HOUR = 3600e3
const DAY = 24 * HOUR
const now = Date.now()
const ok = { enabled: true, token: 't', repo: 'me/organized-backup', lastRun: 0, lastAttempt: 0, lastError: '' }

/* — base64 — */
assert.equal(encodeBase64('hello'), 'aGVsbG8=')
// Unicode must go out as UTF-8; plain btoa() throws on these.
assert.equal(Buffer.from(encodeBase64('café 日本 🎉'), 'base64').toString('utf8'), 'café 日本 🎉')
// Must survive a board past the 32k chunk size and the spread-arg limit.
const big = 'ü'.repeat(200_000)
assert.equal(Buffer.from(encodeBase64(big), 'base64').toString('utf8'), big)

/* — shouldRun — */
assert.equal(shouldRun(ok), true, 'configured and never run → go')
assert.equal(shouldRun({ ...ok, enabled: false }), false, 'disabled → never')
assert.equal(shouldRun({ ...ok, token: '' }), false, 'no token → never')
assert.equal(shouldRun({ ...ok, repo: '' }), false, 'no repo → never')
assert.equal(shouldRun(undefined), false, 'missing config → never')
// Success must NOT throttle — every edit should back up, that was the point.
assert.equal(shouldRun({ ...ok, lastRun: now - 1000, lastAttempt: now - 1000 }, now), true, 'just succeeded → still go')
// Failure must back off, or a dead token retries on every debounce.
assert.equal(shouldRun({ ...ok, lastAttempt: now - 60e3, lastError: 'boom' }, now), false, 'just failed → back off')
assert.equal(shouldRun({ ...ok, lastAttempt: now - 2 * HOUR, lastError: 'boom' }, now), true, 'failed a while ago → retry')

/* — isStale (navbar warning) — */
assert.equal(isStale({ ...ok, enabled: false }, now), false, 'disabled → never warn')
assert.equal(isStale({ ...ok, lastRun: 0 }, now), true, 'enabled but never succeeded → warn')
assert.equal(isStale({ ...ok, lastRun: now - HOUR }, now), false, 'backed up recently → quiet')
assert.equal(isStale({ ...ok, lastRun: now - 2 * DAY }, now), false, '2 days → still quiet')
assert.equal(isStale({ ...ok, lastRun: now - 4 * DAY }, now), true, '4 days → warn')

console.log('backup.js self-check passed')
