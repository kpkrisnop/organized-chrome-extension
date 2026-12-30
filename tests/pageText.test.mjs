/* The text of a page, why it is missing, and where it is kept. The pages are made up. Run: npm test */
import assert from 'node:assert/strict'
import { isRisky, textRecord, whyOf } from '../src/utils/page'
import { clearTexts, loadTexts, removeText, saveText, sizeOfTexts, sweepTexts, textKey } from '../src/utils/pageText'
import { readText } from '../src/utils/readText'
import { deleteBoard, updateLists } from '../src/utils/storage'

let failed = false
const check = async (name, work) => { try { await work(); console.log('ok   ' + name) } catch (e) { failed = true; process.exitCode = 1; console.log('FAIL ' + name + '\n     ' + e.message) } }

/* ── A page that is not drawn ── */
const el = (tagName, attributes = {}, ...children) => ({
  nodeType: 1, tagName, getAttribute: (name) => attributes[name] ?? null,
  childNodes: children.map((c) => (typeof c === 'string' ? { nodeType: 3, data: c } : c)),
  get textContent() { return children.map((c) => (typeof c === 'string' ? c : c.textContent)).join('') },
})
const all = (node) => [node, ...node.childNodes.filter((n) => n.nodeType === 1).flatMap(all)]
const pageOf = (...children) => {
  const body = el('BODY', {}, ...children)
  const find = (selector) => {
    const [, tag, name, value] = /^(\w+)(?:\[(\w+)="([^"]*)"\])?$/.exec(selector)
    return all(body).filter((n) => n.tagName === tag.toUpperCase() && (!name || n.getAttribute(name) === value))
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

await check('a Thai word in two parts stays one word, and a long page is kept up to the limit', () => {
  assert.equal(read(el('P', {}, 'สวน', el('SPAN', {}, 'เฉลิม'))).text, 'สวนเฉลิม')
  const long = read(...Array.from({ length: 3000 }, (_, i) => el('P', {}, `${i} ${'x'.repeat(95)}`))).text
  assert.equal(long.length, 200_000)
})

await check('of a video only the title and its own description', () => {
  const script = (id, text) => el('SCRIPT', {}, `var a={"shortDescription":${JSON.stringify(text)},"videoId":"${id}"}`)
  const video = (...scripts) => readText('https://www.youtube.com/watch?v=me', pageOf(el('META', { property: 'og:title' }), ...scripts, el('P', {}, 'a comment')))
  assert.equal(video(script('other', 'No'), script('me', 'Chapter "1"\nกีตาร์')).text, 'Chapter "1"\nกีตาร์')
  assert.deepEqual(video(script('other', 'No')), { text: '', hasPassword: false, isPart: true })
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
  for (const url of ['https://a.example/logout', 'https://a.example/list/unsubscribe/5', 'https://a.example/x?a=1&token=abc', 'https://a.example/#access_token=1', 'no']) assert.ok(isRisky(url), url)
  for (const url of ['https://a.example/how-to-confirm-an-order', 'https://a.example/?v=1&id=2', 'https://a.example/design/tokens']) assert.ok(!isRisky(url), url)
})

/* ── Where it is kept ── */
let disk = {}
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

await check('unused texts go after a day, and nothing else goes', async () => {
  disk = { organized_lists: ['board'], [textKey('https://old.example')]: { text: 'a', at: Date.now() - 2 * 86_400_000 }, [textKey('https://new.example')]: { text: 'b', at: Date.now() }, [textKey('https://used.example')]: { text: 'c', at: 0 } }
  await sweepTexts(['http://used.example/'])
  assert.deepEqual(Object.keys(disk).sort(), ['organized_lists', textKey('https://new.example'), textKey('https://used.example')].sort())
  const { pages, bytes } = await sizeOfTexts()
  assert.ok(pages === 2 && bytes > 0)
  await clearTexts()
  assert.deepEqual(disk, { organized_lists: ['board'] })
})

await check('a change of a board does not touch the texts', async () => {
  disk = {}
  await saveText('https://a.example', { text: 'a' })
  await updateLists('b2', () => [{ id: 'l', title: 'L', cards: [] }])
  disk.organized_boards = [{ id: 'main', name: 'M' }, { id: 'b2', name: 'B' }]
  await deleteBoard('b2')
  assert.deepEqual(await textOf('https://a.example'), { text: 'a' })
})
if (!failed) console.log('page text tests passed')
