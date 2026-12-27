/* The sync against a simulated Notion (notion-sim.ts, from OpenCart). Run: npm test */
import assert from 'node:assert/strict'
import { NotionSim, cell, plain } from './notion-sim'
import { assignOrders, collectionName, merge, usableUrl } from '../src/utils/merge'
import { adoptDatabase, createDatabase } from '../src/utils/notion'
import { syncBoard } from '../src/utils/sync'
import { deleteBoard, loadLists, loadStatus, saveConnection, saveKeys, updateLists } from '../src/utils/storage'
import { addList, editCard, moveCard, removeCard, removeList, renameList } from '../src/utils/boardEdits'

/* ── A browser: storage and locks. use() switches between computers. ── */
let disk = {}
globalThis.chrome = { storage: { local: {
  get: async (keys) => structuredClone(Object.fromEntries(keys.filter((k) => k in disk).map((k) => [k, disk[k]]))),
  set: async (v) => { Object.assign(disk, structuredClone(v)) },
  remove: async (keys) => { for (const k of [keys].flat()) delete disk[k] },
} } }
const queues = new Map()
const locks = { request: (name, work) => {
  const turn = (queues.get(name) ?? Promise.resolve()).then(work)
  queues.set(name, turn.catch(() => {}))
  return turn
} }
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { locks } })
const realTimeout = globalThis.setTimeout
globalThis.setTimeout = (f, ms, ...a) => realTimeout(f, Math.min(ms, 1), ...a) // no waiting for rate limits

const card = (id, title, customDescription = '') => ({ id, title, url: `https://${id}.com/`, customTitle: title, customDescription })
const board = () => [
  { id: 'l1', title: 'Work', cards: [card('a', 'A'), card('b', 'B'), card('c', 'C')] },
  { id: 'l2', title: 'Play, fun', cards: [card('d', 'D'), card('e', 'E', 'note')] },
  { id: 'l3', title: 'Empty', cards: [] },
]
const show = async (b = 'main') => (await loadLists(b)).map((l) => `${l.title}: ${l.cards.map((c) => c.customTitle).join(' ')}`)
const sync = (o) => syncBoard('main', { force: true, ...o })
const edit = (...edits) => Promise.all(edits.map((e) => updateLists('main', e)))
const cellsOf = (page) => page.properties

async function setup(lists = board()) {
  const notion = new NotionSim()
  globalThis.fetch = notion.fetch
  disk = {}
  await saveKeys([{ id: 'k', name: 'K', token: notion.token }])
  const db = await createDatabase(notion.token, 'home', 'Links', lists.map((l) => collectionName(l.title)))
  if (lists.length) await updateLists('main', () => lists)
  await saveConnection('main', { conn: 'one', keyId: 'k', ...db })
  const row = (title) => notion.rows().find((p) => plain(cellsOf(notion.show(p)).Name) === title)
  const values = (title) => { const p = cellsOf(notion.show(row(title))); return { url: p.URL.url, coll: p.Collection.select?.name, desc: plain(p.Description), order: p.Order.number } }
  const second = async (work) => { // another computer with the same database
    const first = disk
    disk = second.disk ?? {}
    if (!second.disk) { await saveKeys([{ id: 'k', name: 'K', token: notion.token }]); await saveConnection('main', { conn: 'two', keyId: 'k', ...db }) }
    await work()
    second.disk = disk
    disk = first
  }
  const ok = async () => assert.equal((await loadStatus('main')).error, undefined)
  const writes = () => notion.calls.filter((c) => c.method === 'PATCH' || (c.method === 'POST' && c.path === '/pages')).length
  return { notion, db, row, values, second, ok, writes }
}
const tests = {
  async 'first sync sends every link, the second one nothing'() {
    const t = await setup()
    await sync(); await t.ok()
    assert.equal(t.notion.rows().length, 5)
    assert.deepEqual(t.values('E'), { url: 'https://e.com/', coll: 'Play fun', desc: 'note', order: 2 })
    const n = t.writes()
    await sync()
    assert.equal(t.writes(), n)
    assert.deepEqual(await loadLists('main'), board())
  },
  async 'edits in Notion arrive: name, link, note, move, new row, bare address, order'() {
    const t = await setup()
    await sync()
    const id = (n) => t.row(n).id
    t.notion.edit(id('A'), { Name: cell.title('A2'), Description: cell.text('hello') })
    t.notion.edit(id('D'), { Collection: cell.select('Work'), Order: cell.number(1.5) })
    t.notion.edit(id('C'), { Order: cell.number(0) })
    t.notion.addRow(t.db.dataSourceId, { Name: cell.title('New'), URL: cell.url('new.com'), Collection: cell.select('Fresh') })
    t.notion.addRow(t.db.dataSourceId, { Name: cell.title('half typed') })
    t.notion.addRow(t.db.dataSourceId, { Name: cell.title('bad'), URL: cell.url('javascript:alert(1)') })
    await sync(); await t.ok()
    assert.deepEqual(await show(), ['Work: C A2 D B', 'Play, fun: E', 'Empty: ', 'Fresh: New'])
    assert.equal((await loadLists('main'))[0].cards[1].customDescription, 'hello')
    assert.equal(t.values('New').url, 'https://new.com')
  },
  async 'edits here are sent, and moving one card changes one row'() {
    const t = await setup()
    await sync()
    const n = t.writes()
    await edit(moveCard('c', 'l1', 'a'))
    await sync()
    assert.equal(t.writes(), n + 1)
    await edit(editCard('a', { customTitle: 'A!', url: 'https://x.com/' }), moveCard('b', 'l2', 'e'), removeCard('d'))
    await sync(); await t.ok()
    assert.equal(t.row('D'), undefined)
    assert.equal(t.values('A!').url, 'https://x.com/')
    assert.equal(t.values('B').coll, 'Play fun')
    assert.ok(t.values('B').order < t.values('E').order)
  },
  async 'two computers: same board, same order, both ways'() {
    const t = await setup()
    await sync()
    await t.second(async () => {
      await sync(); await t.ok()
      assert.deepEqual(await show(), ['Work: A B C', 'Play fun: D E'])
      const ls = await loadLists('main')
      await edit(renameList(ls[0].id, 'Job'), removeList(ls[1].id))
      await sync(); await t.ok()
    })
    await sync(); await t.ok()
    assert.deepEqual(await show(), ['Job: A B C', 'Empty: ']) // renamed in place; the deleted collection is gone, an empty one stays
    assert.equal((await loadLists('main'))[0].id, 'l1')
  },
  async 'both changed: other fields are both kept, the same field is won here'() {
    const t = await setup()
    await sync()
    t.notion.edit(t.row('A').id, { Description: cell.text('from Notion') })
    t.notion.edit(t.row('B').id, { Name: cell.title('B Notion') })
    await edit(editCard('a', { customTitle: 'A here' }), editCard('b', { customTitle: 'B here' }))
    await sync()
    assert.equal(t.values('A here').desc, 'from Notion')
    assert.ok(t.row('B here'))
    assert.equal((await loadLists('main'))[0].cards[0].customDescription, 'from Notion')
  },
  async 'an edit beats a deletion, on either side'() {
    const t = await setup()
    await sync()
    t.notion.trash(t.row('A').id)
    t.notion.trash(t.row('B').id)
    t.notion.edit(t.row('D').id, { Name: cell.title('D kept') })
    await edit(editCard('a', { customTitle: 'A kept' }), removeCard('d'))
    await sync(); await t.ok()
    assert.deepEqual(await show(), ['Work: A kept C', 'Play, fun: D kept E', 'Empty: '])
    assert.ok(t.row('A kept') && t.row('D kept') && !t.row('B'))
  },
  async 'emptied name, link or collection in Notion is filled in again'() {
    const t = await setup()
    await sync()
    t.notion.edit(t.row('A').id, { Name: cell.title(''), URL: cell.url(null), Collection: cell.select(null) })
    await sync()
    assert.deepEqual(await loadLists('main'), board())
    assert.equal(t.values('A').url, 'https://a.com/')
    assert.equal(t.values('A').coll, 'Work')
  },
  async 'nothing is removed when Notion cannot be read, or lost everything'() {
    const t = await setup()
    await sync()
    const fails = async (pattern) => { await sync(); assert.match((await loadStatus('main')).error, pattern); assert.deepEqual(await loadLists('main'), board()) }
    t.notion.offline = true; await fails(/cannot be reached/); t.notion.offline = false
    t.notion.shared = false; await fails(/not shared/); t.notion.shared = true
    t.notion.databasesInTrash.add(t.db.databaseId); await fails(/in the trash/); t.notion.databasesInTrash.clear()
    t.notion.renameColumn(t.notion.sources.get(t.db.dataSourceId), 'URL', 'Link'); await fails(/"URL"/); t.notion.renameColumn(t.notion.sources.get(t.db.dataSourceId), 'Link', 'URL')
    for (const p of t.notion.rows()) t.notion.trash(p.id)
    await fails(/Every link/)
  },
  async 'a query that lags behind removes nothing and doubles nothing'() {
    const t = await setup()
    t.notion.index = new Map()
    await sync(); await sync(); await t.ok()
    assert.deepEqual(await loadLists('main'), board())
    assert.equal(t.notion.rows().length, 5)
  },
  async 'a lost answer to a new row does not double it'() {
    const t = await setup()
    t.notion.failures.push({ method: 'POST', path: /^\/pages$/, status: 502, after: true, times: 1 })
    await sync()
    assert.match((await loadStatus('main')).error, /busy/)
    await sync(); await t.ok()
    assert.equal(t.notion.rows().length, 5)
    assert.deepEqual(await loadLists('main'), board())
  },
  async 'an edit made while a sync runs is kept and sent'() {
    const t = await setup()
    let once = true
    t.notion.before = async (m, path) => { if (once && path === '/pages') { once = false; await edit(editCard('a', { customTitle: 'A late' }), removeCard('e')) } }
    await sync(); await t.ok()
    assert.ok(t.row('A late') && !t.row('E'))
    assert.deepEqual(await show(), ['Work: A late B C', 'Play, fun: D', 'Empty: '])
  },
  async 'disconnecting while a sync runs stops it'() {
    const t = await setup()
    t.notion.before = async (m, path) => { if (path === '/pages') await saveConnection('main', null) }
    await sync()
    assert.ok(t.notion.rows().length <= 3)
    assert.equal(disk['organized_notion_base:main'], undefined)
    assert.deepEqual(await loadLists('main'), board())
  },
  async 'a lost local board is loaded from Notion, not deleted there'() {
    const t = await setup()
    await sync()
    delete disk.organized_lists
    await sync(); await t.ok()
    assert.equal(t.notion.rows().length, 5)
    assert.deepEqual(await show(), ['Work: A B C', 'Play fun: D E'])
  },
  async 'importing an export matches the rows instead of replacing them'() {
    const t = await setup()
    await sync()
    const ids = t.notion.rows().map((p) => p.id)
    const copy = board().map((l) => ({ ...l, id: 'x' + l.id, cards: l.cards.map((c) => ({ ...c, id: 'x' + c.id })) }))
    copy[0].cards[0].customTitle = 'A imported'
    await edit(() => copy)
    await sync(); await t.ok()
    assert.deepEqual(t.notion.rows().map((p) => p.id), ids)
    assert.ok(t.row('A imported'))
  },
  async 'joining a database that has links: matches become one, Notion wins, nothing is lost'() {
    const t = await setup()
    t.notion.addRow(t.db.dataSourceId, { Name: cell.title('E Notion'), URL: cell.url('https://e.com/'), Collection: cell.select('Play fun') })
    t.notion.addRow(t.db.dataSourceId, { Name: cell.title('Z'), URL: cell.url('https://z.com/'), Collection: cell.select('Work') })
    await sync(); await t.ok()
    assert.equal(t.notion.rows().length, 6)
    assert.deepEqual(await show(), ['Work: A B C Z', 'Play, fun: D E Notion', 'Empty: '])
    assert.equal(t.values('E Notion').desc, 'note')
  },
  async 'removing most of a board is asked first'() {
    const many = [{ id: 'l', title: 'Many', cards: Array.from({ length: 30 }, (_, i) => card('m' + i, 'M' + i)) }]
    const t = await setup(many)
    await sync()
    await edit((ls) => [{ ...ls[0], cards: ls[0].cards.slice(0, 5) }])
    await sync()
    assert.equal((await loadStatus('main')).ask, 25)
    assert.equal(t.notion.rows().length, 30)
    await sync({ mayTrash: 25 }); await t.ok()
    assert.equal(t.notion.rows().length, 5)
  },
  async 'the question about many removals cannot be passed by adding links'() {
    const many = (p, n) => [{ id: 'l' + p, title: 'Many', cards: Array.from({ length: n }, (_, i) => card(p + i, p + i)) }]
    const t = await setup(many('m', 30))
    await sync()
    await edit(() => many('new', 35)) // the wrong file imported
    await sync()
    assert.equal((await loadStatus('main')).ask, 30)
    await sync() // and the next sync, when the new rows are known
    assert.equal((await loadStatus('main')).ask, 30)
    assert.equal(t.notion.rows().length, 65)
    await saveConnection('main', { conn: 'back', keyId: 'k', ...t.db }) // "Get them back"
    await sync(); await t.ok()
    assert.equal((await loadLists('main')).flatMap((l) => l.cards).length, 65)
    assert.equal(t.notion.rows().length, 65)
  },
  async 'an import while a sync runs keeps the rows'() {
    const t = await setup()
    await sync()
    const ids = t.notion.rows().map((p) => p.id)
    await edit(editCard('a', { customTitle: 'A2' }))
    let once = true
    t.notion.before = async (m) => { if (once && m === 'PATCH') { once = false; await edit(() => board().map((l) => ({ ...l, id: 'x' + l.id, cards: l.cards.map((c) => ({ ...c, id: 'x' + c.id })) }))) } }
    await sync(); await t.ok()
    assert.deepEqual(t.notion.rows().map((p) => p.id), ids)
  },
  async 'a row that comes twice is one link'() {
    const t = await setup([])
    const p = t.notion.addRow(t.db.dataSourceId, { Name: cell.title('T'), URL: cell.url('https://t.com'), Collection: cell.select('X') })
    const real = t.notion.fetch
    globalThis.fetch = async (url, init) => {
      const res = await real(url, init)
      if (!url.endsWith('/query')) return res
      const json = await res.json()
      return new Response(JSON.stringify({ ...json, results: [...json.results, ...json.results] }))
    }
    await sync(); await t.ok()
    assert.deepEqual(await show(), ['X: T'])
    assert.deepEqual(t.notion.rows().map((r) => r.id), [p.id])
  },
  async 'undo of a deleted collection does not double a card that came back'() {
    const t = await setup()
    await sync()
    const work = (await loadLists('main'))[0]
    await edit(removeList('l1'))
    t.notion.edit(t.row('A').id, { Description: cell.text('changed') })
    await sync()
    await edit(addList(work, 0))
    await sync(); await t.ok()
    const n = t.writes()
    await sync()
    assert.equal(t.writes(), n)
    assert.equal(t.notion.rows().length, 5)
    assert.equal(new Set((await loadLists('main')).flatMap((l) => l.cards.map((c) => c.id))).size, 5)
  },
  async 'cards without a link Notion can hold are not doubled by connecting again'() {
    const t = await setup([{ id: 'l1', title: 'Work', cards: [{ ...card('a', 'A'), url: '' }, { ...card('b', 'B'), url: 'https://b.com/' + 'z'.repeat(2500) }] }])
    await sync()
    await saveConnection('main', { conn: 'again', keyId: 'k', ...t.db })
    await sync(); await t.ok()
    assert.equal(t.notion.rows().length, 2)
  },
  async 'long texts, long links, emoji, titles that differ by case'() {
    const long = 'x'.repeat(1999) + '🎉' + 'y'.repeat(3000)
    const lists = [{ id: 'l1', title: 'Work', cards: [{ ...card('a', 'A'), customDescription: long }] }, { id: 'l2', title: 'work', cards: [{ ...card('b', 'B'), url: 'https://b.com/' + 'z'.repeat(2500) }] }]
    const t = await setup(lists)
    await sync(); await t.ok()
    assert.equal(t.values('A').desc, long)
    const n = t.writes()
    await sync(); await t.ok()
    assert.equal(t.writes(), n)
    assert.deepEqual(await loadLists('main'), lists)
  },
  async 'boards are apart; removing one leaves its database alone'() {
    const t = await setup()
    await sync()
    const db2 = await createDatabase(t.notion.token, 'home', 'Second', [])
    await updateLists('b2', () => [{ id: 'q', title: 'Q', cards: [card('q1', 'Q1')] }])
    await saveConnection('b2', { conn: 'q', keyId: 'k', ...db2 })
    await syncBoard('b2')
    assert.equal(t.notion.rows(db2.dataSourceId).length, 1)
    assert.equal(t.notion.rows(t.db.dataSourceId).length, 5)
    await deleteBoard('b2')
    assert.equal(t.notion.rows(db2.dataSourceId).length, 1)
    assert.ok(!Object.keys(disk).some((k) => k.includes('b2')))
    await assert.rejects(deleteBoard('main'))
  },
  async 'an existing database gets the missing columns, a wrong type is refused'() {
    const t = await setup()
    const s = t.notion.addSource({ Titel: { title: {} }, URL: { url: {} } }, 'Mine')
    await saveConnection('main', { conn: 'x', keyId: 'k', ...(await adoptDatabase(t.notion.token, s.id, ['Work'])) })
    await sync(); await t.ok()
    assert.equal(t.notion.rows(s.id).length, 5)
    const wrong = t.notion.addSource({ Name: { title: {} }, Order: { rich_text: {} } })
    await assert.rejects(adoptDatabase(t.notion.token, wrong.id, []), /Order/)
  },
  async 'small rules'() {
    assert.deepEqual(assignOrders([1, 2, 3]), [1, 2, 3])
    assert.deepEqual(assignOrders([3, 1, 2]), [0, 1, 2])
    assert.deepEqual(assignOrders([null, null]), [1, 2])
    assert.deepEqual(assignOrders([1, null, 2]), [1, 1.5, 2])
    assert.deepEqual(assignOrders([1, null, 1 + 1e-7]), [1, 2, 3])
    assert.equal(usableUrl('localhost:3000'), 'https://localhost:3000')
    assert.equal(usableUrl(' JavaScript:alert(1)'), '')
    assert.equal(usableUrl('chrome://settings'), 'chrome://settings')
    // Random orders always come out rising.
    for (let i = 0; i < 300; i++) {
      const got = assignOrders(Array.from({ length: 12 }, () => (Math.random() < 0.3 ? null : Math.floor(Math.random() * 9))))
      assert.ok(got.every((v, n) => n === 0 || v > got[n - 1]), String(got))
    }
    assert.equal(merge([], {}, []).lists.length, 0)
  },
}
let bad = 0
for (const [name, test] of Object.entries(tests)) {
  try { await test(); console.log('ok   ' + name) } catch (e) { bad++; console.log('FAIL ' + name + '\n' + e.stack) }
}
if (bad) throw new Error(`${bad} failed`)
console.log(`${Object.keys(tests).length} sync tests passed`)
