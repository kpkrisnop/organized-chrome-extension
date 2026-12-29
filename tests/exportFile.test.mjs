/* Import must read what Export writes: it is the only backup. Boards go out and in again. Run: npm test */
import assert from 'node:assert/strict'
import { exportAllBoards, exportBoard } from '../src/utils/exportFile'
import { readImportFile } from '../src/utils/importFile'
import { MAIN, addBoards, loadBoards, loadLists } from '../src/utils/storage'

const check = async (name, work) => { try { await work(); console.log('ok   ' + name) } catch (e) { process.exitCode = 1; console.log('FAIL ' + name + '\n     ' + e.message) } }

/* ── A browser: storage, locks and downloads ── */
let disk = {}
let fails = () => false // a write that Chrome refuses
globalThis.chrome = { storage: { local: {
  get: async (keys) => structuredClone(Object.fromEntries(keys.filter((k) => k in disk).map((k) => [k, disk[k]]))),
  set: async (values) => { if (fails(values)) throw new Error('full'); Object.assign(disk, structuredClone(values)) },
  remove: async (keys) => { for (const k of [keys].flat()) delete disk[k] },
} } }
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { locks: { request: async (_, work) => work() } } })
let file = null
URL.createObjectURL = (blob) => { file = { blob }; return 'blob:x' }
URL.revokeObjectURL = () => {}
globalThis.document = { createElement: () => ({ click() { file.name = this.download } }) }

const card = (n, more) => ({ id: `c${n}`, title: `T${n}`, url: `https://${n}.example/?a=1&b=ก#x`, customTitle: `Mine ${n}`, customDescription: 'a "note"\n<b>', added: '2026-12-01T10:00:00.000Z', ...more })
const links = [
  { id: 'l1', title: 'งาน', color: 'green', added: '2026-11-01T10:00:00.000Z', cards: [card(1, { starred: true, favIconUrl: 'https://1.example/i.png' }), card(2, { site: { name: 'N', description: 'D', image: 'https://2.example/p.png', author: 'Ann', published: '2026-11-30' } })] },
  { id: 'l2', title: 'Empty', added: '2026-11-01T10:00:00.000Z', cards: [] },
]
const work = [{ id: 'l3', title: 'Tools', added: '2026-11-01T10:00:00.000Z', cards: [card(3)] }]
const fill = () => {
  fails = () => false
  disk = {
    organized_boards: [{ id: MAIN, name: 'Links' }, { id: 'b2', name: 'Work' }, { id: 'b3', name: 'Nothing' }],
    organized_lists: links,
    'organized_lists:b2': work,
    organized_notion_keys: [{ id: 'k', name: 'K', token: 'secret_token' }],
    'organized_notion:b2': { conn: 'one', keyId: 'k', dataSourceId: 'secret_source', name: 'Database' },
    organized_settings: { layout: 'gallery' },
  }
}

const plain = (lists) => lists.map(({ id, ...list }) => ({ ...list, cards: list.cards.map(({ id, ...rest }) => rest) }))
const readBack = async () => readImportFile(await file.blob.text(), file.name)

await check('one board goes out and in again without a difference', async () => {
  fill()
  await exportBoard({ id: MAIN, name: 'Links' })
  assert.deepEqual([file.name, plain((await readBack()).boards[0].lists)], ['tabonize.json', plain(links)])
  await exportBoard({ id: 'b2', name: 'Work' })
  const { boards: [board] } = await readBack()
  assert.deepEqual([file.name, board.name, plain(board.lists)], ['tabonize-Work.json', 'Work', plain(work)])
})

await check('all boards go out and in again without a difference', async () => {
  fill()
  await exportAllBoards()
  assert.equal(file.name, 'tabonize-all-boards.json')
  const { boards } = await readBack()
  assert.deepEqual(boards.map((b) => [b.name, plain(b.lists), b.skipped]), [['Links', plain(links), []], ['Work', plain(work), []], ['Nothing', [], []]])
  await addBoards(boards)
  const all = await loadBoards()
  assert.deepEqual(all.map((b) => b.name), ['Links', 'Work', 'Nothing', 'Links 2', 'Work 2', 'Nothing 2'])
  assert.deepEqual(plain(await loadLists(all[3].id)), plain(links))
})

await check('the file with all boards holds names and links only', async () => {
  fill()
  await exportAllBoards()
  const source = await file.blob.text()
  assert.deepEqual(Object.keys(JSON.parse(source)), ['version', 'boards'])
  for (const board of JSON.parse(source).boards) assert.deepEqual(Object.keys(board), ['name', 'lists'])
  assert.doesNotMatch(source, /secret|Database|gallery/)
})

await check('new boards that cannot be stored leave nothing behind', async () => {
  for (const refuses of [(values) => Object.values(values)[0]?.[0]?.title === 'second', (values) => 'organized_boards' in values]) {
    fill()
    const before = structuredClone(disk)
    fails = refuses
    await assert.rejects(addBoards([{ name: 'A', lists: work }, { name: 'B', lists: [{ id: 'x', title: 'second', cards: [] }] }]), /full/)
    assert.deepEqual(disk, before)
  }
})
