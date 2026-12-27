/* Self-check for the parts of backup.js that fail silently: base64 encoding,
 * the failure back-off, and the staleness signal that drives the navbar
 * warning. Run: node src/utils/backup.test.mjs */
import assert from 'node:assert'
import { createHash } from 'node:crypto'
import { normalizeImportedData } from './helpers.js'
import { encodeBase64, shouldRun, isStale, pushBackup, backupBoards, sameTarget } from './backup.js'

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

/* — pushBackup against a small GitHub: answers to GET may come from the browser's cache for 60 s,
 * and a file over 1 MB comes without its content. Both as GitHub does. — */
const files = {}
const cached = {}
let puts = 0
const blobSha = (content) => createHash('sha1').update(`blob ${content.length}\0`).update(content).digest('hex')
globalThis.fetch = async (url, { method = 'GET', body, cache } = {}) => {
  const answer = (status, json) => new Response(JSON.stringify(json), { status })
  if (method === 'GET') {
    if (cache !== 'no-store' && cached[url]) return answer(...cached[url])
    const f = files[url]
    const big = f?.length > 1024 * 1024
    cached[url] = f ? [200, { sha: blobSha(f), content: big ? '' : f.toString('base64'), encoding: big ? 'none' : 'base64' }] : [404, {}]
    return answer(...cached[url])
  }
  const { content, sha } = JSON.parse(body)
  if (sha !== (files[url] && blobSha(files[url]))) return answer(409, { message: 'sha does not match' })
  files[url] = Buffer.from(content, 'base64')
  puts++
  return answer(200, {})
}
const board = (title) => [{ id: 'l', title, cards: [] }]
const remote = () => JSON.parse(Object.values(files)[0]).lists[0].title
const check = async (name, work) => { try { await work(); console.log('ok   ' + name) } catch (e) { process.exitCode = 1; console.log('FAIL ' + name + '\n     ' + e.message) } }
await check('backups within a minute do not use a cached answer', async () => {
  await pushBackup(board('A'), ok)
  await pushBackup(board('B'), ok)
  await pushBackup(board('A'), ok)
  assert.equal(remote(), 'A')
})
await check('an unchanged board over 1 MB makes no commit', async () => {
  for (const k in cached) delete cached[k]
  const huge = board('ü'.repeat(700_000))
  await pushBackup(huge, ok)
  const n = puts
  assert.deepEqual(await pushBackup(huge, ok), { skipped: true })
  assert.equal(puts, n)
})
await check('every board is backed up, one that was never stored is not', async () => {
  for (const k in files) delete files[k]
  const boards = [{ id: 'main', lists: board('M') }, { id: 'b2', lists: board('B') }, { id: 'b3', lists: null }]
  const { outcome: result, skipped } = await backupBoards(boards, ok)
  assert.equal(skipped, false)
  assert.equal((await backupBoards(boards, ok)).skipped, true)
  assert.deepEqual(Object.keys(files).map((u) => u.split('/contents/')[1]), ['organized.json', 'organized-b2.json'])
  assert.ok(result.lastRun && !result.lastError)
  assert.ok(!('token' in result), 'only the outcome: settings may have been changed meanwhile')
  assert.ok(sameTarget(ok, { ...ok, lastError: 'x' }) && !sameTarget(ok, { ...ok, token: 'new' }))
})
await check('an imported file cannot put anything but text into a card', async () => {
  const bad = { toString: 1 }
  const [list] = normalizeImportedData({ lists: [{ title: 5, cards: [{ title: bad, url: bad, favIconUrl: bad }, { title: 'T', url: 'https://t.com', favIconUrl: 'data:image/png;base64,AAAA' }] }] })
  assert.equal(list.title, '5')
  assert.deepEqual([list.cards[0].title, list.cards[0].url, list.cards[0].favIconUrl], ['', '', undefined])
  assert.equal(list.cards[1].favIconUrl, 'data:image/png;base64,AAAA')
})
await check('one failing board does not hold back the others', async () => {
  const boards = [{ id: 'main', lists: board('M2') }, { id: 'b2', lists: board('B2') }]
  const real = globalThis.fetch
  globalThis.fetch = (url, init) => (url.includes('-b2') ? new Response('{}', { status: 500 }) : real(url, init))
  const { outcome } = await backupBoards(boards, ok)
  assert.match(outcome.lastError, /organized-b2\.json/)
  assert.ok(!outcome.lastRun)
  assert.equal(shouldRun({ ...ok, ...outcome }), true)
  globalThis.fetch = (url, init) => (url.includes('-b2') ? new Response('{}', { status: 429 }) : real(url, init))
  assert.equal(shouldRun({ ...ok, ...(await backupBoards(boards, ok)).outcome }), false, 'too many requests: wait')
  globalThis.fetch = () => new Response('{}', { status: 401 })
  assert.equal(shouldRun({ ...ok, ...(await backupBoards(boards, ok)).outcome }), false, 'a dead token does wait')
  globalThis.fetch = real
})

if (!process.exitCode) console.log('backup.js self-check passed')
