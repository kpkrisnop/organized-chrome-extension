/* The text of a page, why it is missing, and where it is kept. The pages are made up. Run: npm test */
import assert from 'node:assert/strict'
import { isRisky, textRecord, whyOf } from '../src/utils/page'
import { clearTexts, loadTexts, mayReadInTab, removeText, saveText, saveTry, sizeOfTexts, sweepTexts, textKey } from '../src/utils/pageText'
import { readText } from '../src/utils/readText'
import { deleteBoard, updateLists } from '../src/utils/storage'

let failed = false
const check = async (name, work) => { try { await work(); console.log('ok   ' + name) } catch (e) { failed = true; process.exitCode = 1; console.log('FAIL ' + name + '\n     ' + e.message) } }

/* ── A page that is not drawn ── */
const el = (tagName, attributes = {}, ...children) => ({
  nodeType: 1, tagName, querySelector(selector) { return pageOf(...this.childNodes).querySelector(selector) }, getAttribute: (name) => attributes[name] ?? null,
  childNodes: children.map((c) => (typeof c === 'string' ? { nodeType: 3, data: c } : c)),
  get textContent() { return children.map((c) => (typeof c === 'string' ? c : c.textContent)).join('') },
})
const all = (node) => [node, ...node.childNodes.filter((n) => n.nodeType === 1).flatMap(all)]
const pageOf = (...children) => {
  const body = el('BODY', {}, ...children)
  const find = (selector) => {
    const wanted = selector.split(', ').map((one) => /^(\w*)(?:\[([\w-]+)="([^"]*)"\])?$/.exec(one))
    return all(body).filter((n) => wanted.some(([, tag, name, value]) => (!tag || n.tagName === tag.toUpperCase()) && (!name || n.getAttribute(name) === value)))
  }
  return { body, querySelector: (s) => find(s)[0] ?? null, querySelectorAll: find }
}
const read = (...children) => readText('https://a.example/', pageOf(...children))

await check('the text comes in lines, without menus, buttons and scripts', () => {
  const { text } = read(
    el('HEADER', {}, 'Logo'), el('NAV', {}, 'Home'), el('DIV', { role: 'navigation' }, 'More'),
    el('MAIN', {}, el('HEADER', {}, el('H1', {}, 'Trees')), el('P', {}, 'One ', el('B', {}, 'big'), '\n  tree.'), el('SCRIPT', {}, 'x()'), el('UL', {}, el('LI', {}, 'a'), el('LI', {}, 'b'))),
    el('BUTTON', {}, 'Buy'), el('svg', {}, 'icon'), el('TEXTAREA', {}, 'my draft'), el('FOOTER', {}, 'Imprint'),
  )
  assert.equal(text, 'Trees\nOne big tree.\na\nb')
})

await check('fields to sign in above a post do not make it a page to sign in', () => {
  const field = el('INPUT', { type: 'password' })
  assert.equal(read(field, el('P', {}, 'Welcome')).hasPassword, true)
  assert.equal(read(field, el('ARTICLE', {}, 'Short')).hasPassword, true)
  const long = 'We planted trees in the garden behind our house today. '.repeat(3)
  assert.equal(read(field, el('ARTICLE', {}, long)).hasPassword, false)
  assert.equal(read(field, el('DIV', { role: 'article' }, long)).hasPassword, false)
  assert.equal(read(field, el('ARTICLE', {}, 'Short', el('SCRIPT', {}, long), el('BUTTON', {}, long))).hasPassword, true) // nobody sees that text
  assert.equal(read(field, el('DIV', { 'data-ad-preview': 'message' }, 'สวน')).hasPassword, false)
})

await check('an article that holds the password field is the page to sign in', () => {
  const login = el('ARTICLE', {}, el('H1', {}, 'My account'), el('P', {}, 'Username or email address, remember me, lost your password? '.repeat(4)), el('FORM', {}, el('INPUT', { type: 'password' })))
  assert.equal(read(login).hasPassword, true)
  assert.deepEqual(textRecord(read(login), 'My account'), { why: 'signIn' })
  assert.equal(read(login, el('ARTICLE', {}, 'Something that everyone can read. '.repeat(5))).hasPassword, false)
})

await check('a heading counts, also in the header of the page or in a button', () => {
  assert.equal(read(el('HEADER', {}, 'Logo', el('NAV', {}, el('H2', {}, 'Menu')), el('H1', {}, 'Heron facts')), el('H3', {}, el('BUTTON', {}, 'Refund policy')), el('BUTTON', {}, 'Buy')).text, 'Heron facts\nRefund policy')
})

await check('a Thai word in two parts stays one word, and a long page is kept up to the limit', () => {
  assert.equal(read(el('P', {}, 'สวน', el('SPAN', {}, 'เฉลิม'))).text, 'สวนเฉลิม')
  const long = read(...Array.from({ length: 3000 }, (_, i) => el('P', {}, `${i} ${'x'.repeat(95)}`))).text
  assert.equal(long.length, 200_000)
})

await check('of a video only the title and its own description', () => {
  const script = (id, text) => el('SCRIPT', {}, `var a={"videoDetails":{"videoId":"${id}","shortDescription":${JSON.stringify(text)}},"next":{"videoId":"me"}}`)
  const video = (...scripts) => readText('https://www.youtube.com/watch?v=me', pageOf(el('META', { property: 'og:title' }), ...scripts, el('P', {}, 'a comment')))
  assert.equal(video(script('other', 'No'), script('me', 'Chapter "1"\nกีตาร์')).text, 'Chapter "1"\nกีตาร์')
  assert.deepEqual(video(script('other', 'No')), { text: '', hasPassword: false, isPart: true, href: undefined })
})

await check('each reason why a text is missing', () => {
  const long = 'word '.repeat(400)
  assert.deepEqual(textRecord({ text: 'Please sign in', hasPassword: true }, 'Mail'), { why: 'signIn' })
  assert.deepEqual(textRecord({ text: 'Welcome' }, 'Log in'), { why: 'signIn' })
  assert.deepEqual(textRecord({ text: 'wait' }, 'Just a moment...'), { why: 'refused' })
  assert.deepEqual(textRecord({ text: '' }, undefined), { why: 'little' })
  assert.deepEqual(textRecord({ text: 'Only this' }, 'T'), { text: 'Only this', why: 'little' })
  assert.deepEqual(textRecord({ text: long, hasPassword: true }, 'A shop'), { text: long })
  assert.deepEqual([401, 403, 404, 410, 429, 500, 503].map(whyOf), ['signIn', 'refused', 'gone', 'gone', 'refused', 'failed', 'refused'])
})

await check('an address that does something is not opened, a normal one is', () => {
  for (const url of ['https://a.example/logout', 'https://a.example/list/unsubscribe/5', 'https://a.example/x?a=1&token=abc', 'https://a.example/#access_token=1', 'no', 'https://a.example/logout.php', 'https://a.example/users/sign_out', 'https://a.example/email-unsubscribe?u=1', 'https://a.example/confirm-email/abc', 'https://a.example/activate/abc', 'https://a.example/magic-link/abc', 'https://a.example/x?action=logout', 'https://a.example/x?confirmation_token=1', 'https://a.example/x?X-Amz-Signature=1', 'https://a.example/x?code=0123456789abc']) assert.ok(isRisky(url), url)
  for (const url of ['https://a.example/how-to-confirm-an-order', 'https://a.example/?v=1&id=2', 'https://a.example/design/tokens', 'https://a.example/x?code=A12', 'https://a.example/verify-that-a-file-is-safe']) assert.ok(!isRisky(url), url)
})

/* ── Where it is kept ── */
const ON = { organized_settings: { pageText: true } }
let disk = { ...ON }
const pick = (keys) => Object.fromEntries(Object.entries(disk).filter(([k]) => keys === null || keys.includes(k)))
globalThis.chrome = { storage: { local: {
  get: async (keys) => structuredClone(pick(keys)), set: async (v) => { Object.assign(disk, structuredClone(v)) },
  remove: async (keys) => { for (const k of [keys].flat()) delete disk[k] }, getBytesInUse: async (keys) => JSON.stringify(pick(keys)).length,
} } }
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { locks: { request: async (_, work) => work() } } })
const textOf = async (url) => { const { at, ...record } = (await loadTexts([url])).get(textKey(url)) ?? {}; return record }

await check('one text for every way to write an address', async () => {
  await saveText('http://www.a.example/x/', { text: 'hello' })
  assert.deepEqual(await textOf('https://a.example/x'), { text: 'hello' })
  assert.equal((await loadTexts(['https://a.example/x', 'http://a.example/x/'])).size, 1)
  assert.equal((await loadTexts([])).size, 0)
})

await check('a failure or a shorter reading never replaces a text', async () => {
  const url = 'https://a.example/x'
  await saveText(url, { why: 'gone' })
  await saveText(url, { text: 'x', why: 'little' })
  await saveText(url, undefined)
  assert.deepEqual(await textOf(url), { text: 'hello' })
  await saveText(url, { text: 'newer' })
  assert.deepEqual(await textOf(url), { text: 'newer' })
})

await check('a removed text comes back only when it is asked for', async () => {
  const url = 'https://a.example/x'
  await removeText(url)
  await saveText(url, { text: 'again' })
  assert.deepEqual(await textOf(url), { why: 'removed' })
  await saveText(url, { text: 'again' }, { isAsked: true })
  assert.deepEqual(await textOf(url), { text: 'again' })
})

await check('what you see in a tab is not replaced by what strangers see', async () => {
  const url = 'https://mail.example/1'
  await saveText(url, { text: 'my private walrus', from: 'tab' })
  await saveText(url, { text: 'Try our product' })
  await saveText(url, { text: 'Try our product' }, { isAsked: true })
  assert.equal((await textOf(url)).text, 'my private walrus')
  await saveText(url, { text: 'newer', from: 'tab' })
  assert.equal((await textOf(url)).text, 'newer')
})

await check('a try that did not see the page is offered again a day later, also after a new download', async () => {
  const url = 'https://slow.example/1'
  const may = async () => mayReadInTab((await loadTexts([url])).get(textKey(url)))
  await saveText(url, { why: 'signIn' })
  assert.equal(await may(), true)
  await saveTry(url)
  assert.equal((await textOf(url)).why, 'signIn')
  assert.equal(await may(), false)
  await saveText(url, { why: 'refused' })
  assert.equal(await may(), false)
  disk[textKey(url)].tried -= 25 * 3_600_000
  assert.equal(await may(), true)
  await saveText(url, { text: 'seen', from: 'tab' })
  await saveTry(url)
  assert.deepEqual(await textOf(url), { text: 'seen', from: 'tab' })
})

await check('a file is not tried again', async () => {
  const url = 'https://file.example/1'
  await saveText(url, { why: 'signIn' })
  await saveTry(url, 'noPage')
  await saveText(url, { why: 'signIn' })
  const record = (await loadTexts([url])).get(textKey(url))
  assert.equal(record.why, 'noPage')
  assert.equal(mayReadInTab({ ...record, tried: 1 }), false)
})

await check('nothing is saved while the setting is off', async () => {
  disk.organized_settings = { pageText: false }
  await saveText('https://off.example', { text: 'late' })
  assert.deepEqual(await textOf('https://off.example'), {})
  disk.organized_settings = { pageText: true }
})

await check('unused texts go after a day, and nothing else goes', async () => {
  disk = { ...ON, organized_lists: ['board'], [textKey('https://old.example')]: { text: 'a', at: Date.now() - 2 * 86_400_000 }, [textKey('https://new.example')]: { text: 'b', at: Date.now() }, [textKey('https://used.example')]: { text: 'c', at: 0 } }
  await sweepTexts(['http://used.example/'])
  assert.deepEqual(Object.keys(disk).sort(), ['organized_lists', 'organized_settings', textKey('https://new.example'), textKey('https://used.example')].sort())
  const { pages, bytes } = await sizeOfTexts()
  assert.ok(pages === 2 && bytes > 0)
  await clearTexts()
  assert.deepEqual(disk, { ...ON, organized_lists: ['board'] })
})

await check('a change of a board does not touch the texts', async () => {
  disk = { ...ON }
  await saveText('https://a.example', { text: 'a' })
  await updateLists('b2', () => [{ id: 'l', title: 'L', cards: [] }])
  disk.organized_boards = [{ id: 'main', name: 'M' }, { id: 'b2', name: 'B' }]
  await deleteBoard('b2')
  assert.deepEqual(await textOf('https://a.example'), { text: 'a' })
})
if (!failed) console.log('page text tests passed')
