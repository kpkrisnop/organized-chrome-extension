/* The sync against a simulated Notion (notion-sim.ts, from OpenCart). Run: npm test */
import assert from 'node:assert/strict'
import { NotionSim, cell, plain } from './notion-sim'
import { assignOrders, collectionName, merge, usableUrl } from '../src/utils/merge'
import { adoptDatabase, createDatabase } from '../src/utils/notion'
import { syncBoard } from '../src/utils/sync'
import { deleteBoard, loadBase, loadBoards, loadCollapsed, loadLists, loadStatus, saveConnection, saveKeys, updateBoards, updateCollapsed, updateLists } from '../src/utils/storage'
import { addCard, addList, addSite, colorList, editCard, moveCard, moveList, moveListToEdge, orderByNames, removeCard, removeList, renameList, placesOf, removeCards, restoreCard, restoreCards, restoreList, starCard } from '../src/utils/boardEdits'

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
  const values = (title) => { const p = cellsOf(notion.show(row(title))); return { url: p.URL.url, coll: p.Collection.select?.name, desc: plain(p.Description), order: p['Link Order'].number } }
  const more = (title) => { const p = cellsOf(notion.show(row(title))); return { image: p.Image.url, site: plain(p.Site), desc: plain(p['Site Description']), author: plain(p.Author), published: p.Published.date?.start, added: p.Added.date?.start, place: p['Collection Order'].number } }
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
  return { notion, db, row, values, more, second, ok, writes }
}
/** A database as 2.0.0 left it: Order, and none of the later columns. What the board remembers is from then too. */
async function from200(t) {
  const s = t.notion.sources.get(t.db.dataSourceId)
  for (const c of ['Collection Order', 'Image', 'Site', 'Site Description', 'Author', 'Published', 'Added', 'Favourite']) t.notion.deleteColumn(s, c)
  t.notion.renameColumn(s, 'Link Order', 'Order')
  const key = 'organized_notion_base:main'
  const { columns, colls, ...base } = disk[key]
  for (const [id, { page, name, url, desc, coll, order }] of Object.entries(base.rows)) base.rows[id] = { page, name, url, desc, coll, order }
  disk[key] = base
  return s
}
const SITE = { name: 'Sample', description: 'About it', image: 'https://a.com/p.png', author: 'Ann', published: '2024-03-05' }
const titles = async () => (await loadLists('main')).filter((l) => l.cards.length).map((l) => l.title).join(' ')
const three = () => ['One', 'Two', 'Three'].map((title, i) => ({ id: 'l' + i, title, cards: [card('x' + i, 'X' + i), card('y' + i, 'Y' + i)] }))

const tests = {
  async 'a database of 2.0.0: Order is renamed with its numbers, the new columns are added and filled'() {
    const t = await setup()
    await edit(editCard('a', { site: SITE, added: '2026-05-06T07:08:09.000Z' }))
    await sync()
    await from200(t)
    const before = await loadLists('main')
    await sync(); await t.ok()
    const names = t.notion.sources.get(t.db.dataSourceId).columns.map((c) => c.name)
    assert.ok(names.includes('Link Order') && !names.includes('Order'))
    assert.equal(t.values('C').order, 3)
    assert.deepEqual(t.more('A'), { image: SITE.image, site: 'Sample', desc: 'About it', author: 'Ann', published: '2024-03-05', added: '2026-05-06T07:08:00.000Z', place: 1 })
    assert.equal(t.more('D').place, 2)
    assert.deepEqual(await loadLists('main'), before)
    const n = t.writes()
    await sync(); await t.ok()
    assert.equal(t.writes(), n)
  },
  async 'after the update, the computer that syncs second takes the order of the first'() {
    const t = await setup(three())
    await sync()
    await t.second(async () => { await sync(); const l = await loadLists('main'); await edit(moveListToEdge(l[2].id, 'top')); await sync(); await from200(t); assert.equal(await titles(), 'Three One Two') })
    // Only the database is old once; the first computer remembers what 2.0.0 did.
    const key = 'organized_notion_base:main'
    delete disk[key].columns; delete disk[key].colls
    for (const b of Object.values(disk[key].rows)) for (const f of ['collOrder', 'image', 'site', 'siteDesc', 'author', 'published', 'added', 'starred']) delete b[f]
    await sync(); await t.ok()
    assert.equal(await titles(), 'One Two Three')
    await t.second(async () => { await sync(); await t.ok(); assert.equal(await titles(), 'One Two Three') })
  },
  async 'moving a collection changes only its rows, and arrives on the other computer'() {
    const t = await setup(three())
    await sync()
    await t.second(async () => { await sync(); assert.equal(await titles(), 'One Two Three') })
    const n = t.writes()
    await edit(moveList('l2', 'l1'))
    await sync(); await t.ok()
    assert.equal(t.writes(), n + 2)
    assert.ok(t.more('X0').place < t.more('X2').place && t.more('X2').place < t.more('X1').place)
    await t.second(async () => { await sync(); await t.ok(); assert.equal(await titles(), 'One Three Two') })
    const m = t.writes()
    await sync()
    assert.equal(t.writes(), m)
  },
  async 'a move that is cut off halfway is not taken back by the other computer'() {
    for (const [listId, edge, order] of [['l2', 'top', 'Three One Two'], ['l0', 'bottom', 'Two Three One']]) {
      for (let cut = 1; cut < 12; cut++) {
        const lists = three()
        lists[2].cards = Array.from({ length: 9 }, (_, i) => card('z' + i, 'Z' + i))
        lists[0].cards = Array.from({ length: 6 }, (_, i) => card('w' + i, 'W' + i))
        const t = await setup(lists)
        await sync()
        await t.second(async () => { await sync() })
        let n = 0
        t.notion.before = (m, path) => { if (m === 'PATCH' && path.startsWith('/pages/') && ++n > cut) t.notion.offline = true }
        await edit(moveListToEdge(listId, edge))
        await sync()
        t.notion.before = undefined; t.notion.offline = false
        await t.second(async () => { await sync(); await t.ok() })
        await sync(); await t.ok()
        assert.equal(await titles(), order, 'cut after ' + cut)
        await t.second(async () => { await sync(); await t.ok(); assert.equal(await titles(), order, 'cut after ' + cut) })
      }
    }
  },
  async 'a link moved to another collection in Notion takes its old number along: the collections stay'() {
    const t = await setup(three())
    await sync()
    t.notion.edit(t.row('X0').id, { Collection: cell.select('Three') })
    t.notion.edit(t.row('Y0').id, { Collection: cell.select('Three') })
    await sync(); await t.ok()
    assert.equal(await titles(), 'Two Three')
    assert.equal(t.more('X0').place, t.more('X2').place)
  },
  async 'a collection moved or made in Notion by hand'() {
    const t = await setup(three())
    await sync()
    for (const x of ['X0', 'Y0']) t.notion.edit(t.row(x).id, { 'Collection Order': cell.number(9) })
    t.notion.addRow(t.db.dataSourceId, { Name: cell.title('N'), URL: cell.url('https://n.com'), Collection: cell.select('Between'), 'Collection Order': cell.number(2.5) })
    t.notion.addRow(t.db.dataSourceId, { Name: cell.title('M'), URL: cell.url('https://m.com'), Collection: cell.select('No number') })
    await sync(); await t.ok()
    assert.equal(await titles(), 'Two Between Three One No number')
    assert.ok(t.more('M').place > 9)
    for (const p of t.notion.rows()) t.notion.edit(p.id, { 'Collection Order': cell.number(null) })
    await sync(); await t.ok()
    assert.equal(await titles(), 'Two Between Three One No number')
    assert.ok(t.more('M').place > t.more('X0').place)
  },
  async 'moving an empty collection here does not take back a move made on another computer'() {
    for (const syncsBetween of [true, false]) {
      const t = await setup(three())
      await sync()
      await t.second(async () => {
        await sync()
        await edit(addList({ id: 'e', title: 'Empty', cards: [] }))
        await sync()
        await edit(moveListToEdge('e', 'top'))
        if (syncsBetween) await sync()
      })
      await edit(moveList('l0', 'l1'))
      await sync()
      await t.second(async () => { await sync(); await t.ok(); assert.equal(await titles(), 'Two One Three') })
      await sync(); await t.ok()
      assert.equal(await titles(), 'Two One Three')
    }
  },
  async 'a move arrives when none of the old links of that collection are left in it'() {
    const swaps = {
      'links of another collection': [moveCard('x0', 'l2', null), moveCard('y0', 'l2', null), moveCard('x1', 'l0', null)],
      'a new link': [removeCard('x0'), removeCard('y0'), addCard('l0', card('n', 'N'))],
    }
    for (const [name, edits] of Object.entries(swaps)) {
      const t = await setup(three())
      await sync()
      await t.second(async () => { await sync() })
      await edit(moveList('l0', 'l1'), ...edits)
      await sync(); await t.ok()
      assert.equal(await titles(), 'Two One Three', name)
      await t.second(async () => { await sync(); await t.ok(); assert.equal(await titles(), 'Two One Three', name) })
      await sync(); await t.ok()
      assert.equal(await titles(), 'Two One Three', name)
    }
  },
  async 'a name that went to another collection here is put where the other computer has it'() {
    const t = await setup(['One', 'Two', 'Three'].map((title, i) => ({ id: 'l' + i, title, cards: [card('x' + i, 'X' + i)] })))
    await sync()
    await t.second(async () => { await sync() })
    // Looks like two renames: One is Four now, and Three is One.
    await edit(addList({ id: 'l3', title: 'Four', cards: [] }), moveCard('x0', 'l3', null), moveCard('x2', 'l0', null))
    await sync(); await t.ok()
    assert.equal(await titles(), 'One Two Four')
    await t.second(async () => { await sync(); await t.ok(); assert.equal(await titles(), 'One Two Four') })
    await sync(); await t.ok()
    assert.equal(await titles(), 'One Two Four')
  },
  async 'the place of an empty collection stays when another computer puts the first link in it'() {
    const t = await setup([...three(), { id: 'e', title: 'Empty', cards: [] }])
    await sync()
    await t.second(async () => { await sync() })
    await edit(moveListToEdge('e', 'top'))
    await sync()
    await t.second(async () => { await edit(addList({ id: 'f', title: 'Empty', cards: [card('n', 'N')] })); await sync() })
    await sync(); await t.ok()
    assert.equal(await titles(), 'Empty One Two Three')
    await t.second(async () => { await sync(); await t.ok(); assert.equal(await titles(), 'Empty One Two Three') })
  },
  async 'an import restores the website details in the file, and Notion fills in the others'() {
    const t = await setup()
    await edit(editCard('a', { site: SITE, added: '2026-05-06T07:08:00.000Z' }))
    await sync()
    const file = structuredClone(await loadLists('main'))
    const { image: _, ...rest } = SITE
    await edit(editCard('a', { site: { ...SITE, name: 'Later' } }))
    await sync()
    file[0].cards[0] = { ...file[0].cards[0], id: 'new', site: rest }
    await edit(() => file)
    await sync(); await t.ok()
    assert.deepEqual((await loadLists('main'))[0].cards[0].site, SITE)
    assert.deepEqual([t.more('A').site, t.more('A').image, t.more('A').added], ['Sample', SITE.image, '2026-05-06T07:08:00.000Z'])
  },
  async 'the order of the options in Notion can be taken over'() {
    const t = await setup(three())
    await sync()
    await edit(orderByNames(['three', 'One', 'Gone']))
    assert.equal(await titles(), 'Three One Two')
    await sync(); await t.ok()
    await t.second(async () => { await sync(); assert.equal(await titles(), 'Three One Two') })
  },
  async 'details arrive on the other computer, also when they are changed or emptied in Notion'() {
    const t = await setup()
    await sync()
    await t.second(async () => { await sync() })
    await edit(addSite('a', 'https://a.com/', SITE))
    await sync()
    const there = async () => (await loadLists('main')).flatMap((l) => l.cards).find((c) => c.customTitle === 'A')
    await t.second(async () => { await sync(); await t.ok(); assert.deepEqual((await there()).site, SITE) })
    t.notion.edit(t.row('A').id, { Author: cell.text('Bo'), Image: cell.url(null) })
    await sync()
    const { image: _, ...rest } = SITE
    assert.deepEqual((await there()).site, { ...rest, author: 'Bo' })
    await t.second(async () => { await sync(); assert.deepEqual((await there()).site, { ...rest, author: 'Bo' }) })
  },
  async 'a new address with new details arrives as one, with nothing of the old website'() {
    const t = await setup()
    await edit(editCard('a', { site: SITE }))
    await sync()
    await t.second(async () => { await sync() })
    await edit(editCard('a', { url: 'https://b.org/' }), addSite('a', 'https://b.org/', { name: 'Sample', description: 'Other' }))
    await sync()
    await t.second(async () => {
      await sync(); await t.ok()
      const a = (await loadLists('main')).flatMap((l) => l.cards).find((c) => c.customTitle === 'A')
      assert.deepEqual([a.url, a.site], ['https://b.org/', { name: 'Sample', description: 'Other' }])
    })
    await sync()
    assert.deepEqual([t.more('A').site, t.more('A').desc, t.more('A').image], ['Sample', 'Other', null])
  },
  async 'a new address here does not get the old website from another computer'() {
    for (const details of [null, { name: 'New' }]) {
      const t = await setup()
      await sync()
      await t.second(async () => {
        await sync()
        const { id } = (await loadLists('main')).flatMap((l) => l.cards).find((c) => c.customTitle === 'A')
        await edit(addSite(id, 'https://a.com/', SITE)) // "Fill in" on the other computer
        await sync()
      })
      await edit(editCard('a', { url: 'https://b.org/' }), ...(details ? [addSite('a', 'https://b.org/', details)] : []))
      await sync(); await t.ok()
      const site = async () => (await loadLists('main')).flatMap((l) => l.cards).find((c) => c.url === 'https://b.org/').site
      assert.deepEqual(await site(), details ?? undefined)
      assert.deepEqual([t.more('A').site, t.more('A').image], [details?.name ?? '', null])
      await t.second(async () => { await sync(); await t.ok(); assert.deepEqual(await site(), details ?? undefined) })
    }
  },
  async 'deleted here, another address typed in Notion: the link comes back without the old website'() {
    const t = await setup()
    await edit(editCard('a', { site: SITE }))
    await sync()
    await edit(removeCard('a'))
    t.notion.edit(t.row('A').id, { URL: cell.url('https://b.org/') })
    await sync(); await t.ok()
    const a = (await loadLists('main')).flatMap((l) => l.cards).find((c) => c.customTitle === 'A')
    assert.deepEqual([a.url, a.site], ['https://b.org/', undefined])
    assert.deepEqual([t.more('A').site, t.more('A').image], ['', null])
  },
  async 'an edit whose answer got lost does not undo the edit made after it'() {
    const t = await setup()
    await sync()
    t.notion.failures = [{ method: 'PATCH', path: /^\/pages/, status: 502, after: true, times: 1 }]
    await edit(starCard('a', true), editCard('a', { customDescription: 'wrong' }), moveCard('a', 'l2', null))
    await sync()
    assert.equal(t.values('A').desc, 'wrong') // it did arrive
    await edit(starCard('a', false), editCard('a', { customDescription: '' }), moveCard('a', 'l1', 'b'))
    await sync(); await t.ok()
    const { cards } = (await loadLists('main'))[0]
    assert.deepEqual(cards.map((c) => [c.customTitle, c.customDescription, c.starred]), [['A', '', undefined], ['B', '', undefined], ['C', '', undefined]])
    assert.deepEqual([t.values('A').desc, t.values('A').coll, cellsOf(t.notion.show(t.row('A'))).Favourite.checkbox], ['', 'Work', false])
    // What somebody typed in Notion after it still arrives.
    t.notion.failures = [{ method: 'PATCH', path: /^\/pages/, status: 502, after: true, times: 1 }]
    await edit(editCard('b', { customDescription: 'mine' }))
    await sync()
    t.notion.edit(t.row('B').id, { Name: cell.title('B2') })
    await sync(); await t.ok()
    assert.deepEqual((await show())[0], 'Work: A B2 C')
    assert.equal(t.values('B2').desc, 'mine')
  },
  async 'undo of a deletion whose answer got lost keeps the link, in the same row'() {
    for (const arrived of [true, false]) {
      const t = await setup()
      await sync()
      const [{ page }, list] = [(await loadBase('main')).rows.b, board()[0]]
      t.notion.failures = [{ method: 'PATCH', path: /^\/pages/, status: 502, after: arrived, times: 1 }]
      await edit(removeCard('b'))
      await sync()
      assert.equal(t.notion.pages.get(page).in_trash, arrived)
      await edit(restoreCard(list, list.cards[1], 1))
      await sync(); await t.ok()
      assert.deepEqual((await show())[0], 'Work: A B C')
      assert.deepEqual([t.notion.rows().length, t.row('B').id], [5, page])
      const writes = t.writes()
      await sync(); await t.ok()
      assert.equal(t.writes(), writes)
    }
  },
  async 'details on both sides at the first sync: those in Notion stay, empty cells are filled'() {
    const t = await setup()
    await edit(editCard('a', { site: { name: 'Here', author: 'Ann' } }))
    await sync()
    await t.second(async () => {
      await updateLists('main', () => { const b = board(); b[0].cards[0].site = { name: 'There', description: 'More' }; return b })
      await sync(); await t.ok()
      assert.deepEqual((await loadLists('main'))[0].cards[0].site, { name: 'Here', description: 'More', author: 'Ann' })
    })
    assert.deepEqual([t.more('A').site, t.more('A').desc], ['Here', 'More'])
  },
  async 'a column of the user with the same name but another type is left alone'() {
    const t = await setup()
    await edit(editCard('a', { site: SITE }))
    await sync()
    const s = await from200(t)
    t.notion.setColumns(s, { Author: { multi_select: {} }, 'Collection Order': { rich_text: {} } })
    t.notion.edit(t.row('A').id, { Author: cell.tags('mine'), 'Collection Order': cell.text('mine') })
    await sync(); await t.ok()
    const p = cellsOf(t.notion.show(t.row('A')))
    assert.deepEqual([p.Author.multi_select[0].name, plain(p['Collection Order']), plain(p.Site)], ['mine', 'mine', 'Sample'])
    const n = t.writes()
    await sync(); await t.ok()
    assert.equal(t.writes(), n)
  },
  async 'a details column that was deleted is made again and filled, and empties nothing here'() {
    const t = await setup()
    await edit(editCard('a', { site: SITE }))
    await sync()
    const s = t.notion.sources.get(t.db.dataSourceId)
    for (const c of ['Image', 'Author', 'Collection Order']) t.notion.deleteColumn(s, c)
    await sync(); await t.ok()
    assert.deepEqual((await loadLists('main'))[0].cards[0].site, SITE)
    assert.deepEqual([t.more('A').image, t.more('A').author, t.more('D').place], [SITE.image, 'Ann', 2])
  },
  async 'junk in the new cells: no script, no http picture, and it is not fought over'() {
    const t = await setup()
    await sync()
    t.notion.edit(t.row('A').id, { Image: cell.url('javascript:alert(1)'), 'Site Description': cell.text(' padded  ') })
    t.notion.edit(t.row('B').id, { Image: cell.url('http://a.com/p.png'), Published: { date: { start: '2024-03-05T10:00:00.000+07:00' } } })
    await sync(); await t.ok()
    const [a, b] = (await loadLists('main'))[0].cards
    assert.deepEqual([a.site, b.site], [{ description: 'padded' }, { published: '2024-03-05' }])
    const n = t.writes()
    await sync()
    assert.equal(t.writes(), n)
  },
  async 'a star goes both ways, on and off, and does not touch the website details'() {
    const t = await setup()
    const star = (title) => cellsOf(t.notion.show(t.row(title))).Favourite.checkbox
    const starred = async () => (await loadLists('main')).flatMap((l) => l.cards).filter((c) => c.starred).map((c) => c.customTitle).join('')
    await edit(editCard('a', { site: SITE }), starCard('a', true))
    await sync(); await t.ok()
    assert.deepEqual([star('A'), star('B')], [true, false])
    await t.second(async () => {
      await sync(); await t.ok()
      assert.equal(await starred(), 'A')
      const cards = (await loadLists('main')).flatMap((l) => l.cards)
      await edit(starCard(cards.find((c) => c.customTitle === 'A').id, false), starCard(cards.find((c) => c.customTitle === 'B').id, true))
      await sync(); await t.ok()
    })
    await sync(); await t.ok()
    assert.equal(await starred(), 'B')
    const a = (await loadLists('main'))[0].cards[0]
    assert.ok(!('starred' in a))
    assert.deepEqual(a.site, SITE)
    t.notion.edit(t.row('B').id, { Favourite: { checkbox: false }, URL: cell.url('https://other.com/') })
    t.notion.edit(t.row('C').id, { Favourite: { checkbox: true } })
    t.notion.addRow(t.db.dataSourceId, { Name: cell.title('N'), URL: cell.url('https://n.com'), Collection: cell.select('Work'), Favourite: { checkbox: true } })
    await sync(); await sync(); await t.ok()
    assert.equal(await starred(), 'CN')
    const n = t.writes()
    await sync()
    assert.equal(t.writes(), n)
  },
  async 'stars survive the update, a first sync and a Favourite column made again'() {
    const t = await setup()
    await sync()
    await edit(starCard('a', true))
    await from200(t)
    await sync(); await t.ok()
    const star = (title) => cellsOf(t.notion.show(t.row(title))).Favourite.checkbox
    assert.equal(star('A'), true)
    await t.second(async () => { // has the same links already, with another star
      await updateLists('main', () => board())
      await edit(starCard('b', true))
      await sync(); await t.ok()
      assert.deepEqual((await loadLists('main'))[0].cards.map((c) => !!c.starred), [true, true, false])
    })
    await sync()
    t.notion.deleteColumn(t.notion.sources.get(t.db.dataSourceId), 'Favourite')
    await sync(); await t.ok()
    assert.deepEqual((await loadLists('main'))[0].cards.map((c) => !!c.starred), [true, true, false])
    assert.deepEqual([star('A'), star('B'), star('C')], [true, true, false])
  },
  async 'a column Favourite of another type stays the user\'s own'() {
    const t = await setup()
    const s = t.notion.sources.get(t.db.dataSourceId)
    t.notion.deleteColumn(s, 'Favourite')
    t.notion.setColumns(s, { Favourite: { rich_text: {} } })
    t.notion.edit(t.row('A')?.id ?? t.notion.addRow(t.db.dataSourceId, { Name: cell.title('A'), URL: cell.url('https://a.com/'), Collection: cell.select('Work') }).id, { Favourite: cell.text('mine') })
    await edit(starCard('a', true))
    await sync(); await t.ok()
    assert.equal(plain(cellsOf(t.notion.show(t.row('A'))).Favourite), 'mine')
    assert.equal((await loadLists('main'))[0].cards[0].starred, true)
  },
  async 'a link made in Notion gets the date of its row'() {
    const t = await setup()
    await sync()
    t.notion.addRow(t.db.dataSourceId, { Name: cell.title('N'), URL: cell.url('https://n.com'), Collection: cell.select('Work') })
    await sync(); await sync(); await t.ok()
    const n = (await loadLists('main'))[0].cards.find((c) => c.customTitle === 'N')
    assert.ok(Math.abs(Date.parse(n.added) - Date.now()) < 120_000)
    assert.equal(t.more('N').added, n.added)
  },
  async 'filling in details does not bring back a link that was deleted elsewhere'() {
    const t = await setup()
    await sync()
    await t.second(async () => { await sync() })
    await edit(removeCard('b'))
    await t.second(async () => { const b = (await loadLists('main')).flatMap((l) => l.cards).find((c) => c.customTitle === 'B'); await edit(addSite(b.id, b.url, SITE)); await sync() })
    await sync(); await t.ok()
    assert.equal(t.row('B'), undefined)
    await t.second(async () => { await sync(); assert.ok(!(await show()).join().includes('B')) })
  },
  async 'two computers and Notion move things at random: all end up the same, and it comes to rest'() {
    let seed = 7
    const random = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % n }
    for (let round = 0; round < 25; round++) {
      const t = await setup(['A', 'B', 'C', 'D', 'E'].map((title, l) => ({ id: 'l' + l, title, cards: Array.from({ length: 1 + random(4) }, (_, i) => card(`${title}${i}`.toLowerCase(), title + i)) })))
      await sync()
      await t.second(sync)
      const step = async () => {
        const ls = await loadLists('main')
        const [a, b] = [ls[random(ls.length)], ls[random(ls.length)]]
        if (random(3)) await edit(moveList(a.id, b.id))
        else if (a.cards.length > 1) await edit(moveCard(a.cards[0].id, b.id, null))
        if (random(2)) await sync()
      }
      for (let i = 0; i < 4; i++) { await step(); await t.second(step) }
      for (let i = 0; i < 3; i++) { await sync(); await t.ok(); await t.second(sync) }
      const n = t.writes()
      await sync()
      const here = (await show()).filter((l) => !l.endsWith(': '))
      await t.second(async () => { await sync(); assert.deepEqual((await show()).filter((l) => !l.endsWith(': ')), here, 'round ' + round) })
      assert.equal(t.writes(), n, 'round ' + round)
      assert.equal(t.notion.rows().length, (await loadLists('main')).flatMap((l) => l.cards).length)
    }
  },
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
    t.notion.edit(id('D'), { Collection: cell.select('Work'), 'Link Order': cell.number(1.5) })
    t.notion.edit(id('C'), { 'Link Order': cell.number(0) })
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
  async 'most rows gone from Notion: asked before links are removed here'() {
    const many = [{ id: 'l', title: 'Many', cards: Array.from({ length: 30 }, (_, i) => card('m' + i, 'M' + i, 'note ' + i)) }]
    const t = await setup(many)
    const trash = () => { for (let i = 0; i < 25; i++) t.row('M' + i).in_trash = true }
    const here = async () => (await loadLists('main')).flatMap((l) => l.cards).length
    await sync()
    trash()
    await edit(editCard('m29', { customTitle: 'edited' }))
    for (let i = 0; i < 2; i++) { // and it is asked again until it is answered
      await sync()
      assert.equal((await loadStatus('main')).askRemove, 25)
      assert.equal(await here(), 30)
      assert.equal(t.notion.rows().length, 5)
    }
    const pages = new Set(t.notion.rows().map((p) => p.id))
    await sync({ keep: true }); await t.ok()
    assert.equal((await loadStatus('main')).askRemove, undefined)
    assert.equal(await here(), 30)
    assert.equal(t.notion.rows().length, 30)
    assert.equal(t.values('M3').desc, 'note 3')
    assert.ok(t.row('edited') && pages.has(t.row('edited').id))
    const n = t.writes()
    await sync(); await t.ok()
    assert.equal(t.writes(), n)
    trash()
    await sync()
    assert.equal(await here(), 30)
    await sync({ mayRemove: 25 }); await t.ok()
    assert.equal(await here(), 5)
    assert.equal(t.notion.rows().length, 5)
  },
  async 'keeping links never touches the old rows, and does not double what was made again'() {
    const many = [{ id: 'l', title: 'Many', cards: Array.from({ length: 30 }, (_, i) => card('m' + i, 'M' + i, 'note ' + i)) }]
    const t = await setup(many)
    await sync()
    const old = Array.from({ length: 25 }, (_, i) => t.row('M' + i))
    t.notion.edit(old[7].id, { Description: cell.text('typed in Notion') })
    for (const p of old) t.notion.trash(p.id)
    for (let i = 0; i < 5; i++) t.notion.addRow(t.db.dataSourceId, { Name: cell.title('M' + i), URL: cell.url(`https://m${i}.com/`), Description: cell.text('again ' + i), Collection: cell.select('Many') })
    await sync()
    assert.equal((await loadStatus('main')).askRemove, 20)
    t.notion.before = async (m, p) => { if (m === 'PATCH') assert.ok(!old.some((o) => p.includes(o.id)), 'an old row was changed') }
    await sync({ keep: true }); await t.ok()
    await sync(); await t.ok()
    assert.equal((await loadLists('main')).flatMap((l) => l.cards).length, 30)
    assert.equal(t.notion.rows().length, 30)
    assert.equal(t.values('M3').desc, 'again 3')
    assert.ok(old.every((p) => p.in_trash))
    assert.equal(plain(old[7].cells.Description ?? cellsOf(t.notion.show(old[7])).Description), 'typed in Notion')
  },
  async 'keeping links that is cut off goes on with the next sync'() {
    const many = [{ id: 'l', title: 'Many', cards: Array.from({ length: 30 }, (_, i) => card('m' + i, 'M' + i)) }]
    const t = await setup(many)
    await sync()
    for (let i = 0; i < 25; i++) t.notion.trash(t.row('M' + i).id)
    const real = globalThis.fetch
    let n = 0
    globalThis.fetch = async (url, init) => { if (init?.method === 'POST' && url.endsWith('/pages') && ++n > 8) throw new TypeError('offline'); return real(url, init) }
    await sync({ keep: true })
    globalThis.fetch = real
    await sync(); await t.ok()
    assert.equal((await loadLists('main')).flatMap((l) => l.cards).length, 30)
    assert.equal(t.notion.rows().length, 30)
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
    await updateBoards((all) => [...all, { id: 'b2', name: 'Second' }])
    await sync()
    const db2 = await createDatabase(t.notion.token, 'home', 'Second', [])
    await updateLists('b2', () => [{ id: 'q', title: 'Q', cards: [card('q1', 'Q1')] }])
    await saveConnection('b2', { conn: 'q', keyId: 'k', ...db2 })
    await syncBoard('b2')
    assert.equal(t.notion.rows(db2.dataSourceId).length, 1)
    assert.equal(t.notion.rows(t.db.dataSourceId).length, 5)
    await updateCollapsed('b2', () => ['q'])
    await deleteBoard('b2')
    assert.equal(t.notion.rows(db2.dataSourceId).length, 1)
    assert.ok(!Object.keys(disk).some((k) => k.includes('b2')))
    await assert.rejects(deleteBoard('main'), /last board/)
    assert.deepEqual((await loadBoards()).map((b) => b.id), ['main'])
    assert.deepEqual(await loadLists('main'), board())
  },
  async 'the first board can be deleted too, also while it syncs'() {
    const t = await setup()
    await updateBoards((all) => [...all, { id: 'b2', name: 'Second' }])
    await updateLists('b2', () => [{ id: 'q', title: 'Q', cards: [card('q1', 'Q1')] }])
    await sync()
    await edit(removeList('l1'))
    let deleted
    t.notion.before = () => { deleted ??= deleteBoard('main') }
    await sync()
    await deleted
    t.notion.before = undefined
    assert.equal(t.notion.rows().length, 5)
    assert.deepEqual((await loadBoards()).map((b) => b.id), ['b2'])
    assert.deepEqual(Object.keys(disk).sort(), ['organized_boards', 'organized_lists:b2', 'organized_notion_keys'])
  },
  async 'website details go to Notion, and go away when Notion gives the link another address'() {
    const t = await setup()
    await edit(editCard('a', { site: { name: 'A site' } }), editCard('b', { site: { name: 'B site' } }))
    await sync()
    assert.equal(t.more('A').site, 'A site')
    t.notion.edit(t.row('A').id, { URL: cell.url('https://other.com/') })
    t.notion.edit(t.row('B').id, { Name: cell.title('B2') })
    await sync()
    const cards = (await loadLists('main')).flatMap((l) => l.cards)
    const [a, b] = ['a', 'b'].map((id) => cards.find((c) => c.id === id))
    assert.deepEqual([a.url, a.site], ['https://other.com/', undefined])
    assert.deepEqual([b.customTitle, b.site], ['B2', { name: 'B site' }])
    assert.deepEqual([t.more('A').site, t.more('B2').site], ['', 'B site'])
  },
  async 'colours and collapsed collections stay on this computer, and a sync leaves them alone'() {
    const t = await setup()
    await sync()
    await edit(colorList('l1', 'blue'))
    await updateCollapsed('main', (old) => [...old, 'l2'])
    t.notion.edit(t.row('A').id, { Name: cell.title('Renamed in Notion') })
    await sync()
    const lists = await loadLists('main')
    assert.ok(lists.some((l) => l.cards.some((c) => c.customTitle === 'Renamed in Notion')))
    assert.deepEqual(lists.map((l) => l.color), ['blue', undefined, undefined])
    assert.deepEqual(await loadCollapsed('main'), ['l2'])
  },
  async 'another connection starts without a base: the old database is left alone'() {
    const t = await setup()
    await sync()
    const other = await createDatabase(t.notion.token, 'home', 'Other', [])
    t.notion.addRow(other.dataSourceId, { Name: cell.title('Z'), URL: cell.url('https://z.com/'), Collection: cell.select('Work') })
    await edit(removeCard('a'))
    await saveConnection('main', { conn: 'new', keyId: 'k', ...other })
    assert.equal(await loadBase('main'), null)
    await sync(); await t.ok()
    assert.equal(t.notion.rows(t.db.dataSourceId).length, 5)
    assert.equal(t.notion.rows(other.dataSourceId).length, 5)
    assert.deepEqual(await show(), ['Work: B C Z', 'Play, fun: D E', 'Empty: '])
  },
  async 'an existing database gets the missing columns, a wrong type is refused'() {
    const t = await setup()
    const s = t.notion.addSource({ Titel: { title: {} }, URL: { url: {} } }, 'Mine')
    await saveConnection('main', { conn: 'x', keyId: 'k', ...(await adoptDatabase(t.notion.token, s.id, ['Work'])) })
    await sync(); await t.ok()
    assert.equal(t.notion.rows(s.id).length, 5)
    const wrong = t.notion.addSource({ Name: { title: {} }, 'Link Order': { rich_text: {} } })
    await assert.rejects(adoptDatabase(t.notion.token, wrong.id, []), /Order/)
  },
  async 'a Description column that was deleted and made again does not empty the notes here'() {
    const t = await setup()
    await sync()
    const s = t.notion.sources.get(t.db.dataSourceId)
    t.notion.deleteColumn(s, 'Description')
    await sync()
    assert.match((await loadStatus('main')).error, /"Description"/)
    await adoptDatabase(t.notion.token, s.id, []) // the same as adding the column by hand, as the error asks
    await sync(); await t.ok()
    assert.deepEqual(await loadLists('main'), board())
    assert.equal(t.values('E').desc, 'note')
    t.notion.edit(t.row('E').id, { Description: cell.text('') }) // emptied by hand is still taken over
    await sync(); await t.ok()
    assert.equal((await loadLists('main'))[1].cards[1].customDescription, '')
  },
  async 'a text cut at the limit never ends in half an emoji'() {
    const t = await setup([{ id: 'l1', title: 'x'.repeat(99) + '🎉', cards: [card('a', 'x'.repeat(1999) + '🎉')] }])
    await sync(); await t.ok()
    for (const c of t.notion.calls) assert.ok(JSON.stringify(c.body ?? '').isWellFormed() && !/\\ud[89a-f]/i.test(JSON.stringify(c.body ?? '')))
    const n = t.writes()
    await sync()
    assert.equal(t.writes(), n)
  },
  async 'edits and deletions are sent although Notion takes no new rows'() {
    const t = await setup()
    await sync()
    t.notion.failures.push({ method: 'POST', path: /^\/pages$/, status: 403, times: 99 }) // a full free workspace
    await edit(addCard('l1', card('n1', 'N1')), addCard('l1', card('n2', 'N2')), addCard('l1', card('n3', 'N3')), editCard('a', { customTitle: 'A2' }), removeCard('b'))
    await sync()
    assert.match((await loadStatus('main')).error, /full/)
    assert.ok(t.row('A2') && !t.row('B'))
    t.notion.failures.length = 0
    await sync(); await t.ok()
    assert.equal(t.notion.rows().length, 7)
  },
  async 'a long wait asked by Notion is left to a later sync'() {
    const t = await setup()
    t.notion.failures.push({ method: 'POST', path: /^\/pages$/, status: 429, headers: { 'Retry-After': '600' }, times: 99 })
    const n = t.notion.calls.length
    await sync()
    assert.match((await loadStatus('main')).error, /busy/)
    assert.ok(t.notion.calls.slice(n).filter((c) => c.path === '/pages').length <= 3)
  },
  async 'a row that was saved with a 503 is not doubled when the query lags'() {
    const t = await setup()
    t.notion.failures.push({ method: 'POST', path: /^\/pages$/, status: 503, after: true, times: 1 })
    t.notion.index = new Map()
    await sync(); await sync(); await t.ok()
    assert.equal(t.notion.rows().length, 5)
  },
  async 'a row whose answer got lost does not undo an edit made after it'() {
    const t = await setup()
    t.notion.failures.push({ method: 'POST', path: /^\/pages$/, status: 502, after: true, times: 3 })
    await sync()
    await edit(...['a', 'b', 'c', 'd', 'e'].map((id) => editCard(id, { customTitle: id + ' new' })))
    await sync(); await t.ok()
    assert.deepEqual(await show(), ['Work: a new b new c new', 'Play, fun: d new e new', 'Empty: '])
    assert.equal(t.notion.rows().length, 5)
  },
  async 'a row whose answer got lost: deleted or moved meanwhile'() {
    const t = await setup()
    t.notion.failures.push({ method: 'POST', path: /^\/pages$/, status: 502, after: true, times: 3 })
    await sync()
    await edit(removeCard('a'), moveCard('b', 'l2', null))
    await sync(); await t.ok()
    assert.deepEqual(await show(), ['Work: C', 'Play, fun: D E B', 'Empty: '])
    assert.equal(t.notion.rows().length, 4)
  },
  async 'the same link added on two computers with other names or notes stays two links'() {
    const t = await setup()
    await sync()
    await t.second(async () => { await sync(); await edit((ls) => addCard(ls[0].id, card('n', 'Mine', 'my note'))(ls)) })
    await edit(addCard('l1', card('n', 'Yours', 'your note')))
    await sync(); await t.second(sync); await sync(); await t.ok()
    assert.match((await show())[0], /^Work: A B C (Yours Mine|Mine Yours)$/)
    assert.equal(t.values('Yours').desc + t.values('Mine').desc, 'your notemy note')
  },
  async 'a new row that was never sent does not claim the same one of another computer'() {
    const t = await setup()
    await sync()
    await t.second(sync)
    await edit(...Array.from({ length: 9 }, (_, i) => addCard('l1', card('n' + i, 'N' + i))))
    t.notion.failures.push({ method: 'POST', path: /^\/pages$/, status: 500, times: 3 })
    await sync()
    await t.second(async () => { await edit((ls) => addCard(ls[0].id, card('n8', 'N8'))(ls)); await sync() })
    await edit(removeCard('n8'))
    await sync(); await t.ok()
    assert.ok(t.row('N8'))
  },
  async 'a new row that was refused, and the same link with another note from another computer: both stay'() {
    const t = await setup()
    await sync()
    await t.second(sync)
    await edit(addCard('l1', card('n', 'N', 'mine')))
    t.notion.failures.push({ method: 'POST', path: /^\/pages$/, status: 500, times: 1 })
    await sync()
    await t.second(async () => { await edit((ls) => addCard(ls[0].id, card('n', 'N', 'theirs'))(ls)); await sync() })
    await sync(); await t.ok()
    assert.deepEqual((await loadLists('main'))[0].cards.slice(3).map((c) => c.customDescription).sort(), ['mine', 'theirs'])
  },
  async 'a board with only links Notion cannot hold goes on when one row is trashed'() {
    const t = await setup([{ id: 'l', title: 'Work', cards: ['a', 'b', 'c'].map((id) => ({ ...card(id, id), url: 'javascript:' + id })) }])
    await sync()
    t.notion.trash(t.row('a').id)
    await sync(); await t.ok()
    assert.deepEqual(await show(), ['Work: b c'])
  },
  async 'what is typed in Notion while a sync runs is not overwritten or trashed'() {
    const t = await setup()
    await sync()
    const [a, d] = [t.row('A').id, t.row('D').id]
    let once = true
    t.notion.after = (m, path) => {
      if (!once || !path.endsWith('/query')) return
      once = false
      t.notion.edit(a, { Name: cell.title('A typed'), Description: cell.text('typed') })
      t.notion.edit(d, { Description: cell.text('typed') })
    }
    await edit(editCard('a', { url: 'https://new.com/' }), removeCard('d'))
    await sync(); await t.ok()
    assert.deepEqual(t.values('A typed'), { url: 'https://new.com/', coll: 'Work', desc: 'typed', order: 1 })
    assert.equal(t.values('D').desc, 'typed')
    assert.equal((await loadLists('main'))[1].cards.find((c) => c.customTitle === 'D').customDescription, 'typed')
  },
  async 'a row whose answer got lost is not doubled when the query lags for some seconds'() {
    const t = await setup()
    t.notion.failures.push({ method: 'POST', path: /^\/pages$/, status: 502, after: true, times: 3 })
    t.notion.index = new Map()
    await sync()
    const short = globalThis.setTimeout
    globalThis.setTimeout = (f, ms, ...a) => { if (ms > 5000 && ms <= 10_000) t.notion.index = undefined; return short(f, ms, ...a) } // the lag is over
    try { await sync() } finally { globalThis.setTimeout = short }
    await t.ok()
    assert.equal(t.notion.rows().length, 5)
  },
  async 'deleted on one computer, edited on two others: one link with both edits'() {
    const t = await setup()
    await sync()
    await t.second(async () => { await sync(); await edit(editCard((await loadLists('main'))[0].cards[0].id, { customDescription: 'note' })) })
    t.notion.trash(t.row('A').id)
    await edit(editCard('a', { customTitle: 'A2' }))
    await sync(); await t.second(sync); await sync(); await t.ok()
    assert.equal(t.notion.rows().length, 5)
    assert.equal(t.values('A2').desc, 'note')
  },
  async 'undo after the deletion was sent brings the same row back'() {
    const t = await setup()
    await sync()
    const s = t.notion.sources.get(t.db.dataSourceId)
    s.columns.push({ id: 'own', name: 'Own', type: 'rich_text', options: [] })
    const { id } = t.row('A')
    t.notion.edit(id, { Own: cell.text('mine') })
    const list = (await loadLists('main'))[0]
    await edit(removeCard('a'))
    await sync()
    assert.equal(t.row('A'), undefined)
    await edit(restoreCard(list, list.cards[0], 0))
    await sync(); await t.ok()
    assert.equal(t.row('A').id, id)
    assert.equal(t.notion.rows().length, 5)
    assert.equal(plain(cellsOf(t.notion.show(t.row('A'))).Own), 'mine')
    assert.deepEqual(await loadLists('main'), board())
  },
  async 'undo of a large deletion brings all the same rows back'() {
    const many = Array.from({ length: 130 }, (_, i) => card('m' + i, 'M' + i))
    const t = await setup([{ id: 'l1', title: 'Work', cards: many }])
    await sync()
    const pages = () => t.notion.rows().map((r) => r.id).sort()
    const before = pages()
    const ids = many.slice(0, 60).map((c) => c.id)
    const places = placesOf(await loadLists('main'), ids)
    await edit(removeCards(ids))
    await sync(); await t.ok()
    assert.equal(pages().length, 70)
    await edit(restoreCards(places))
    await sync(); await t.ok()
    assert.deepEqual(pages(), before)
  },
  async 'a day without a time in Added is that day here'() {
    const t = await setup()
    await sync()
    t.notion.edit(t.row('A').id, { Added: { date: { start: '2026-03-05' } } })
    await sync(); await t.ok()
    const { added } = (await loadLists('main'))[0].cards[0]
    assert.equal(new Date(added).getTime(), new Date(2026, 2, 5).getTime())
  },
  async 'delete and undo while the query still shows old rows: one link, and it comes to rest'() {
    const t = await setup()
    await sync()
    t.notion.index = structuredClone(t.notion.pages)
    const list = (await loadLists('main'))[0]
    await edit(removeCard('a'))
    await sync(); await sync()
    assert.deepEqual((await show())[0], 'Work: B C')
    await edit(restoreCard(list, list.cards[0], 0))
    await sync()
    t.notion.index = undefined
    await sync(); await t.ok()
    assert.deepEqual(await loadLists('main'), board())
    const n = t.writes()
    await sync()
    assert.equal(t.writes(), n)
    assert.equal(t.notion.rows().length, 5)
  },
  async 'https:// added by Tabonize is not an edit'() {
    const t = await setup()
    const row = t.notion.addRow(t.db.dataSourceId, { URL: cell.url('n.com'), Collection: cell.select('Work') })
    const other = t.notion.addRow(t.db.dataSourceId, { URL: cell.url('o.com'), Collection: cell.select('Work') })
    t.notion.failures.push({ method: 'PATCH', path: /pages/, status: 500, times: 99 }) // read, but nothing can be written yet
    await sync()
    t.notion.failures.length = 0
    t.notion.edit(row.id, { Name: cell.title('Typed'), URL: cell.url('n.com/typed') })
    t.notion.trash(other.id)
    await sync(); await t.ok()
    assert.equal(t.values('Typed').url, 'https://n.com/typed')
    assert.deepEqual((await show())[0], 'Work: A B C Typed')
  },
  async 'undo and an edit, and Notion fails between the two writes: still one link'() {
    for (const status of [500, 400]) {
      const t = await setup()
      await sync()
      const list = (await loadLists('main'))[0]
      await edit(removeCard('a'))
      await sync()
      await edit(restoreCard(list, list.cards[0], 0), editCard('a', { customTitle: 'A new' }))
      let n = 0
      t.notion.before = (m) => { if (m === 'PATCH' && ++n === 2) t.notion.failures.push({ method: 'PATCH', path: /pages/, status, times: 1 }) }
      await sync(); await sync(); await sync(); await t.ok()
      assert.equal(t.notion.rows().length, 5)
      assert.deepEqual((await show())[0], 'Work: A new B C')
    }
  },
  async 'many removals are asked also when somebody edits in Notion meanwhile'() {
    const many = (p, n) => ({ id: 'l' + p, title: p, cards: Array.from({ length: n }, (_, i) => card(p + i, p + i)) })
    const t = await setup([many('old', 20)])
    await sync()
    await edit(addList(many('new', 30)), editCard('old0', { customTitle: 'here' }))
    let once = true
    t.notion.before = async (m, path) => {
      if (!once || m !== 'GET' || !path.startsWith('/pages/')) return
      once = false
      await edit(removeList('lold'))
      t.notion.edit(t.row('old0').id, { Description: cell.text('typed') })
    }
    await sync()
    assert.ok((await loadStatus('main')).ask)
    assert.equal(t.notion.rows().length, 50)
  },
  async 'an edit just sent does not go back when the rows are read again'() {
    const t = await setup()
    await sync()
    t.notion.index = structuredClone(t.notion.pages) // the query lags
    t.notion.edit(t.row('B').id, { Description: cell.text('typed') })
    await edit(editCard('a', { customTitle: 'A2' }), editCard('b', { customTitle: 'B2' }))
    await sync()
    assert.deepEqual((await show())[0], 'Work: A2 B2 C')
  },
  async 'an import of which a full workspace takes a part leaves the old rows'() {
    const t = await setup()
    await sync()
    let n = 0
    t.notion.before = (m, path) => { if (path === '/pages' && ++n > 1) t.notion.failures.push({ method: 'POST', path: /^\/pages$/, status: 403, times: 1 }) }
    await edit(() => [{ id: 'n', title: 'New', cards: [card('n1', 'N1'), card('n2', 'N2'), card('n3', 'N3')] }])
    await sync()
    assert.match((await loadStatus('main')).error, /kept/)
    assert.ok(['A', 'B', 'C', 'D', 'E'].every((x) => t.row(x)))
  },
  async 'an import into a full workspace leaves the old rows'() {
    const t = await setup()
    await sync()
    t.notion.failures.push({ method: 'POST', path: /^\/pages$/, status: 403, times: 99 })
    await edit(() => [{ id: 'n', title: 'New', cards: [card('n1', 'N1'), card('n2', 'N2')] }])
    await sync()
    assert.match((await loadStatus('main')).error, /full/)
    assert.equal(t.notion.rows().length, 5)
    t.notion.failures.length = 0
    await sync(); await t.ok()
    assert.equal(t.notion.rows().length, 2)
  },
  async 'the same link twice in a collection: joining keeps both'() {
    const twice = [{ id: 'l', title: 'Work', cards: [card('a', 'X'), { ...card('a', 'Y', 'note'), id: 'a2' }] }]
    const t = await setup(twice)
    t.notion.addRow(t.db.dataSourceId, { Name: cell.title('Y'), URL: cell.url('https://a.com/'), Collection: cell.select('Work') })
    await sync(); await t.ok()
    assert.deepEqual(await show(), ['Work: X Y'])
    assert.equal(t.values('Y').desc, 'note')
  },
  async 'another computer replaced every row: the new ones arrive'() {
    const t = await setup()
    await sync()
    await t.second(async () => { await sync(); await edit(() => [{ id: 'n', title: 'New', cards: [card('n1', 'N1'), card('n2', 'N2')] }]); await sync(); await t.ok() })
    await sync(); await t.ok()
    assert.deepEqual(await show(), ['New: N1 N2', 'Empty: '])
  },
  async 'an import that is cut off does not empty Notion first'() {
    const t = await setup()
    await sync()
    let n = 0
    t.notion.before = (m, path) => { if ((m === 'PATCH' || path === '/pages') && ++n > 3) t.notion.offline = true }
    await edit(() => [{ id: 'n', title: 'New', cards: ['n1', 'n2', 'n3', 'n4', 'n5', 'n6'].map((id) => card(id, id)) }])
    await sync()
    assert.ok(t.row('A') && t.row('E'))
  },
  async 'a database that goes into the trash while it is read removes nothing here'() {
    const t = await setup()
    await sync()
    t.notion.pageSize = 2
    t.notion.after = (m, path) => { if (path.endsWith('/query')) t.notion.databasesInTrash.add(t.db.databaseId) }
    await sync()
    assert.match((await loadStatus('main')).error, /in the trash/)
    assert.deepEqual(await loadLists('main'), board())
  },
  async 'the only link of a board is not removed when Notion lost it'() {
    const t = await setup([{ id: 'l', title: 'Work', cards: [card('a', 'A')] }])
    await sync()
    t.notion.trash(t.row('A').id)
    t.notion.addRow(t.db.dataSourceId, { Name: cell.title('') }) // Notion likes to leave blank rows
    await sync()
    assert.match((await loadStatus('main')).error, /Every link/)
    assert.deepEqual(await show(), ['Work: A'])
  },
  async 'a link changed to one Notion cannot hold stays, also with a second computer'() {
    for (const url of ['https://a.com/' + 'z'.repeat(2500), 'javascript:alert(1)']) {
      const t = await setup()
      await sync()
      await t.second(sync)
      await edit(editCard('a', { url }))
      await sync(); await t.second(sync); await sync(); await t.ok()
      assert.equal((await loadLists('main'))[0].cards[0].url, url)
      const n = t.writes()
      await t.second(sync); await sync()
      assert.equal(t.writes(), n)
    }
  },
  async 'a re-made Description column: a newer note and a deletion are not undone by a computer that was away'() {
    const t = await setup()
    await sync()
    await t.second(sync)
    const s = t.notion.sources.get(t.db.dataSourceId)
    t.notion.deleteColumn(s, 'Description')
    await adoptDatabase(t.notion.token, s.id, [])
    await edit(editCard('e', { customDescription: 'newer' }), editCard('a', { customDescription: 'x' }))
    await sync()
    await edit(removeCard('d'))
    await sync(); await t.ok()
    await t.second(async () => { await sync(); await t.ok(); assert.deepEqual(await show(), ['Work: A B C', 'Play fun: E']) })
    assert.equal(t.values('E').desc, 'newer')
  },
  async 'a row whose answer got lost, edited in Notion before the next sync, is not doubled'() {
    const added = '2026-05-06T07:08:09.000Z'
    for (const [cells, line] of [
      [{ Name: cell.title('Renamed') }, 'Work: A B C Renamed'],
      [{ Description: cell.text('typed there') }, 'Work: A B C N'],
      [{ Collection: { select: { name: 'Play fun' } } }, 'Work: A B C'],
    ]) {
      const t = await setup()
      await sync()
      await edit(addCard('l1', { ...card('n', 'N'), added }))
      t.notion.failures.push({ method: 'POST', path: /^\/pages$/, status: 502, after: true, times: 1 })
      await sync()
      t.notion.edit(t.row('N').id, cells)
      await sync(); await t.ok()
      await sync(); await t.ok()
      assert.equal(t.notion.rows().length, 6)
      assert.equal((await show())[0], line)
      assert.equal((await loadLists('main')).flatMap((l) => l.cards).length, 6)
    }
  },
  async 'a lost answer never joins two links that somebody saved twice'() {
    const added = '2026-05-06T07:08:09.000Z'
    const t = await setup()
    await sync()
    // The same link in two collections, at the same place in both, as after an import.
    await edit(addCard('l3', { ...card('n', 'N'), id: 'n1', added }), addList({ id: 'l4', title: 'Fourth', cards: [{ ...card('n', 'N'), id: 'n2', added }] }))
    t.notion.failures.push({ method: 'POST', path: /^\/pages$/, status: 502, after: true, times: 2 })
    await sync()
    const twins = t.notion.rows().filter((p) => plain(cellsOf(t.notion.show(p)).Name) === 'N')
    assert.equal(twins.length, 2)
    for (const p of twins) t.notion.edit(p.id, { Description: cell.text('typed') })
    await sync(); await t.ok()
    assert.equal((await loadLists('main')).flatMap((l) => l.cards).filter((c) => c.customTitle === 'N').length, 2)
    assert.equal(t.notion.rows().length, 7)
  },
  async 'a lost answer never puts the link of another computer in the place of a different one'() {
    // Two pages of one website have one name when they are pasted, and were added in the same minute at the same place.
    const added = '2026-05-06T07:08:09.000Z'
    const page = (id) => ({ ...card(id, 'example.com'), url: `https://example.com/${id}`, added })
    const t = await setup()
    await sync()
    await t.second(sync)
    await edit(addCard('l1', page('mine')))
    t.notion.failures.push({ method: 'POST', path: /^\/pages$/, status: 502 })
    await sync() // it never arrived
    await t.second(async () => { await edit((lists) => addCard(lists[0].id, page('theirs'))(lists)); await sync(); await t.ok() })
    await sync(); await t.ok()
    await sync(); await t.ok()
    const urls = (await loadLists('main'))[0].cards.map((c) => c.url)
    assert.deepEqual(urls.filter((u) => u.includes('example')).sort(), ['https://example.com/mine', 'https://example.com/theirs'])
    assert.equal(t.notion.rows().length, 7)
  },
  async 'undo of a deleted collection that a sync made again: one collection, with all links'() {
    const t = await setup()
    await sync()
    const [list] = await loadLists('main')
    await edit(removeList('l1')); await sync()
    t.notion.addRow(t.db.dataSourceId, { Name: cell.title('Z'), URL: cell.url('https://z.com/'), Collection: cell.select('Work') })
    await sync()
    await edit(restoreList(list, 0, ['l1', 'l2', 'l3']))
    await sync(); await t.ok()
    const lists = await loadLists('main')
    assert.equal(lists.filter((l) => l.title === 'Work').length, 1)
    assert.deepEqual(lists.find((l) => l.title === 'Work').cards.map((c) => c.customTitle).sort(), ['A', 'B', 'C', 'Z'])
  },
  /* Left on purpose: from here the two cannot be told from a link that somebody saved twice. Nothing is lost. See docs/notion.md. */
  async 'deleted here, edited on another computer, and brought back by an undo: both stay'() {
    const t = await setup()
    await sync()
    await t.second(async () => { await sync(); const id = (await loadLists('main'))[0].cards[0].id; await edit(editCard(id, { customTitle: 'A theirs' })) })
    const [list] = await loadLists('main')
    await edit(removeCard('a')); await sync()
    await t.second(sync)
    await sync()
    assert.match((await show())[0], /A theirs/)
    await edit(restoreCard(list, list.cards[0], 0))
    await sync(); await t.ok()
    assert.deepEqual((await loadLists('main'))[0].cards.map((c) => c.customTitle).sort(), ['A', 'A theirs', 'B', 'C'])
  },
  async 'a row whose answer got lost, and that got another address in Notion: both stay'() {
    const t = await setup()
    await sync()
    await edit(addCard('l1', card('n', 'N')))
    t.notion.failures.push({ method: 'POST', path: /^\/pages$/, status: 502, after: true, times: 1 })
    await sync()
    t.notion.edit(t.row('N').id, { URL: { url: 'https://other.com/' } })
    await sync(); await sync(); await t.ok()
    assert.deepEqual((await loadLists('main'))[0].cards.map((c) => c.url).filter((u) => /other|n\.com/.test(u)).sort(), ['https://n.com/', 'https://other.com/'])
  },
  async 'a row trashed in Notion while two computers changed its name: both names stay'() {
    const t = await setup()
    await sync()
    await t.second(async () => { await sync(); const id = (await loadLists('main'))[0].cards[0].id; await edit(editCard(id, { customTitle: 'A theirs' })) })
    await edit(editCard('a', { customTitle: 'A mine' }))
    t.notion.trash(t.row('A').id)
    await sync(); await t.second(sync); await sync(); await t.ok()
    assert.deepEqual((await loadLists('main'))[0].cards.map((c) => c.customTitle).sort(), ['A mine', 'A theirs', 'B', 'C'])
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
    assert.equal(usableUrl('view-source:javascript:alert(1)'), '')
    assert.equal(usableUrl('magnet:?xt=1'), 'magnet:?xt=1')
    assert.equal(usableUrl('//x.com/a'), 'https://x.com/a')
    assert.equal(usableUrl('example.com:8080/a'), 'https://example.com:8080/a')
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
