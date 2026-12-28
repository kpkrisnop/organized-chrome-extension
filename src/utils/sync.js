/*
 * Two-way sync of one Board with one Notion database. The rules are in
 * merge.js, the API in notion.js; this file does things in a safe order.
 *
 * Runs from the New Tab page. A sync that is cut off (the page
 * closed) goes on with the next one: unsent changes are simply what differs
 * from the base. See docs/adr/0002-notion-sync.md.
 */
import { DETAILS, diff, merge, usableUrl } from './merge'
import { NotionError, addColumns, createRow, explain, readRow, readRows, readSource, restoreRow, trashRow, updateRow } from './notion'
import { loadBase, loadConnection, loadKeys, loadLists, loadStatus, saveBase, saveStatus, updateLists } from './storage'

const FRESH_MS = 60_000
const PARALLEL = 3
const SAVE_EVERY = 10
const MAX_PASSES = 5
const LAG_MS = 10_000
const KEEP_TRASHED = 50 // rows that an undo can bring back

class Stopped extends Error {}
/** Most of the board is gone from Notion: nothing is changed until the user answers. */
class AskRemove extends Error {
  constructor(n) {
    super(`${n} links of this board are gone from Notion. Should they be removed here too?`)
    this.askRemove = n
  }
}

/** What diff needs to know about the columns of the database, as the base remembers it. */
const columnsOf = (base) => ({
  columns: DETAILS.filter((f) => base.columns?.[f]),
  colls: base.columns?.collOrder ? base.colls ?? {} : null,
})

const count = (d) => d.create.length + d.update.length + d.trash.length

async function pendingChanges(boardId, connection) {
  const base = await loadBase(boardId)
  if (base?.conn !== connection.conn) return true
  return count(diff((await loadLists(boardId)) ?? [], base.rows, columnsOf(base))) > 0
}

/**
 * force: also when nothing changed here and Notion was read less than a minute ago.
 * mayTrash: the number of rows the user agreed to move to the trash.
 * mayRemove: the number of links the user agreed to remove here.
 * keep: links that are gone from Notion stay here and get new rows. The old rows are left as they are, in the trash or elsewhere.
 * onProgress(done, total), or onProgress(null) at the end.
 */
export async function syncBoard(boardId, { force = false, mayTrash = 0, mayRemove = 0, keep = false, onProgress = () => {} } = {}) {
  await navigator.locks.request(`organized-sync:${boardId}`, async () => {
    const connection = await loadConnection(boardId)
    if (!connection) return
    const status = await loadStatus(boardId)
    const recent = Date.now() - (status.tried ?? 0) < FRESH_MS
    if (!force && recent && (status.error || !(await pendingChanges(boardId, connection)))) return

    const tried = Date.now()
    let result
    onProgress(0, 0)
    try {
      result = { at: tried, ...(await run(boardId, connection, { mayTrash, mayRemove, keep }, onProgress)) }
    } catch (e) {
      if (!(e instanceof Stopped)) result = { error: explain(e), ...(e.askRemove && { askRemove: e.askRemove }) }
    } finally {
      onProgress(null)
    }
    // Disconnected or connected to another database meanwhile: this result is about the old one.
    if (result && (await loadConnection(boardId))?.conn === connection.conn) {
      await saveStatus(boardId, { at: status.at, tried, ...result })
    }
  })
}

async function run(boardId, connection, may, onProgress, again = 0, fresh = new Map(), firstCount) {
  const { conn, dataSourceId } = connection
  const token = (await loadKeys()).find((k) => k.id === connection.keyId)?.token
  if (!token) throw new Error('The Notion key of this board is missing. Disconnect the board and connect it again.')
  const checkConnected = async () => {
    if ((await loadConnection(boardId))?.conn !== conn) throw new Stopped()
  }

  /* Read */
  const stored = await loadBase(boardId)
  // New rows without an answer: were they made? Notion gets some seconds to show them, or they would be made twice.
  if (stored?.conn === conn && Object.keys(stored.pending ?? {}).length) {
    const wait = LAG_MS - (Date.now() - (stored.pendingAt ?? 0))
    if (wait > 0) await new Promise((r) => setTimeout(r, Math.min(wait, LAG_MS)))
  }
  let source = await readSource(token, dataSourceId)
  if (Object.keys(source.lacks).length) {
    await checkConnected()
    await addColumns(token, dataSourceId, source.lacks)
    source = await readSource(token, dataSourceId)
  }
  let rows = await readRows(token, dataSourceId, source.title)
  // A query can lag behind. What was read page by page is newer, and a row we trashed does not come back by a late answer.
  const trashed = new Set(stored?.conn === conn ? Object.values(stored.trashed ?? {}) : [])
  await pool(rows.filter((r) => trashed.has(r.page) && !fresh.has(r.page)), async (r) => {
    fresh.set(r.page, await readRow(token, r.page, dataSourceId, source.title))
  })
  rows = rows.map((r) => (fresh.has(r.page) ? fresh.get(r.page) : r)).filter(Boolean)
  let known = stored?.conn === conn ? stored.rows : {}
  // The board was lost here (site data cleared): it is not a wish to delete everything.
  if ((await loadLists(boardId)) === null) known = {}

  // A query can lag behind, so a missing row is looked up before its link is removed here.
  const present = new Set(rows.map((r) => r.page))
  const pages = new Set(Object.values(known).map((b) => b.page))
  const missing = Object.values(known).filter((b) => !present.has(b.page))
  const alive = (b) => readRow(token, b.page, dataSourceId, source.title)
  if (missing.length && !rows.some((r) => usableUrl(r.url) || pages.has(r.page))
    && !(await Promise.all(missing.slice(0, 3).map(alive))).some(Boolean)) {
    throw new Error('Every link of this board is gone from the Notion database. Nothing was removed here. Restore them from the Notion trash. If they were removed on purpose, disconnect this board and connect it again.')
  }
  const gone = []
  await pool(missing, async (b) => {
    const row = await alive(b)
    if (row) rows.push(row)
    else gone.push(b)
  })
  // Gone because the whole database was trashed or closed to us while it was read? Then this throws.
  if (gone.length) await readSource(token, dataSourceId)

  // A Description column that was deleted and made again is empty. That is not a wish to empty every note here.
  if (stored?.descColumn && stored.descColumn !== source.descColumn) {
    const empty = new Set(rows.filter((r) => !r.desc).map((r) => r.page))
    known = Object.fromEntries(Object.entries(known).map(([id, b]) => [id, empty.has(b.page) ? { ...b, desc: '' } : b]))
  }

  // The same for the columns with website details.
  const remade = DETAILS.filter((f) => stored?.columns?.[f] && stored.columns[f] !== source.columns[f])
  if (remade.length) known = Object.fromEntries(Object.entries(known).map(([id, b]) => [id, Object.fromEntries(Object.entries(b).filter(([f]) => !remade.includes(f)))]))

  // Edits we sent without hearing back. Those that arrived are not Notion's news: an edit made here since would lose to them.
  // Not collOrder: `colls` remembers that one.
  const sent = (stored?.conn === conn && stored.sent) || {}
  const now = new Map(rows.map((r) => [r.page, r]))
  known = Object.fromEntries(Object.entries(known).map(([id, b]) => {
    const row = now.get(b.page)
    return [id, { ...b, ...Object.fromEntries(Object.entries(sent[id] ?? {}).filter(([f, value]) => f !== 'collOrder' && row?.[f] === value)) }]
  }))

  const gonePages = new Set(gone.map((b) => b.page))
  const wasTrashed = { ...(stored?.conn === conn && stored.trashed) }
  // The same for deletions: the row is gone because of us, so a link that is back by an undo is not one that Notion lost.
  for (const [id, page] of Object.entries((stored?.conn === conn && stored.trashing) || {})) {
    if (!gonePages.has(page)) continue
    delete known[id]
    wasTrashed[id] = page
  }

  /* Merge: the board and the base are stored together, or not at all */
  await checkConnected()
  const merged = await updateLists(boardId, (lists) => {
    const ids = new Set((lists ?? []).flatMap((l) => l.cards.map((c) => c.id)))
    // An undo that was cut off: the row is out of the trash, and its link is on the board.
    const back = Object.entries(wasTrashed)
      .map(([id, page]) => [id, rows.find((r) => r.page === page)])
      .filter(([id, r]) => r && ids.has(id))
    const join = (base) => merge(lists ?? [], base, rows, source.options, stored?.conn === conn ? (lists && stored.pending) ?? {} : null,
      source.columns.collOrder ? (lists && stored?.conn === conn && stored.colls) || {} : null)
    const all = { ...Object.fromEntries(back), ...known }
    let m = join(all)
    // Forgotten, so they are sent as new. Not those that another computer made again: they have a row already.
    if (may.keep) m = join(Object.fromEntries(Object.entries(all).filter(([id, b]) => m.rows[id] || !gonePages.has(b.page))))
    // A trashed row that is back belongs to a link already.
    const used = new Set(Object.values(m.rows).map((b) => b.page))
    const stillTrashed = Object.fromEntries(Object.entries(wasTrashed).filter(([, page]) => !used.has(page)))
    // The same question as for the other direction, below: more than half at once is more likely a mistake.
    const left = new Set(m.lists.flatMap((l) => l.cards.map((c) => c.id)))
    const removed = [...ids].filter((id) => !left.has(id)).length
    if (removed > 10 && removed > ids.size / 2 && removed > may.mayRemove) throw new AskRemove(removed)
    return { lists: m.lists, base: { conn, rows: m.rows, descColumn: source.descColumn, columns: source.columns, colls: m.colls, trashed: stillTrashed, asked: stored?.conn === conn && !!stored.asked } }
  })
  const base = merged.base
  const before = firstCount ?? Object.keys(base.rows).length // rows made below do not count: they would hide a mass deletion

  /* Send, and look again for edits made meanwhile */
  const failed = new Map()
  let ask = 0
  let full // Notion takes no new rows
  let held = false // deletions that wait for room in Notion
  let changed = false // somebody edits in Notion right now
  // Looked at just before it is written: what was typed in Notion since we read it is merged first, not overwritten.
  const asRead = async (t) => {
    const row = await readRow(token, t.page, dataSourceId, source.title)
    const same = row && ['name', 'url', 'desc', 'coll', 'order', 'collOrder', ...DETAILS].every((f) => row[f] === base.rows[t.id][f])
    if (!same) {
      changed = true
      fresh.set(t.page, row)
    }
    return same
  }
  const makeRow = async (t) => {
    const page = base.trashed[t.id]
    if (page) {
      try {
        await restoreRow(token, page)
      } catch (e) {
        if (![400, 404].includes(e.status)) throw e
        delete base.trashed[t.id]
      }
      if (base.trashed[t.id]) {
        await updateRow(token, page, source.title, t.row)
        delete base.trashed[t.id]
        fresh.delete(page)
        return page
      }
    }
    return createRow(token, dataSourceId, source.title, t.row)
  }
  for (let pass = 0; pass < MAX_PASSES; pass++) {
    const todo = diff(pass ? (await loadLists(boardId)) ?? [] : merged.lists, base.rows, columnsOf(base))
    const renumbered = JSON.stringify(todo.colls) !== JSON.stringify(base.colls)
    base.colls = todo.colls
    todo.create = todo.create.filter((t) => !failed.has(t.id))
    // Perhaps an Import during this sync: merge again, so that the same links keep their rows.
    if (pass && todo.create.length && todo.trash.length) return run(boardId, connection, may, onProgress, again, fresh, before)
    // Half of a board at once is more likely a mistake than a wish. Asked, not done, and asked until it is answered.
    const many = todo.trash.length > 10 && (base.asked || todo.trash.length > before / 2)
    ask = many && todo.trash.length > may.mayTrash ? todo.trash.length : 0
    if (base.asked !== !!ask) {
      base.asked = !!ask
      await checkConnected()
      await saveBase(boardId, base)
    }
    // Deletions last: if an Import is cut off, another computer must not find an empty database.
    const trash = new Set(todo.trash.map((t) => t.id))
    const jobs = [
      ...todo.update.map((t) => ({ ...t, run: async () => {
        if (!(await asRead(t))) return
        started.add(t.id)
        await updateRow(token, t.page, source.title, t.changes)
        base.rows[t.id] = { ...base.rows[t.id], ...t.changes }
        delete base.sent[t.id]
        fresh.set(t.page, base.rows[t.id])
      } })),
      ...todo.create.map((t) => ({ ...t, run: async () => { if (full) throw full; started.add(t.id); base.rows[t.id] = { ...t.row, page: await makeRow(t) }; delete base.pending[t.id] } })),
      ...(ask ? [] : todo.trash).map((t) => ({ ...t, run: async () => {
        // The new rows of an Import were refused: do not leave Notion empty.
        if (full && trash.size > before / 2) {
          held = true
          return failed.set(t.id, null)
        }
        if (!(await asRead(t))) return
        started.add(t.id)
        await trashRow(token, t.page)
        delete base.rows[t.id]
        delete base.trashing[t.id]
        fresh.set(t.page, null)
        base.trashed = Object.fromEntries([...Object.entries(base.trashed), [t.id, t.page]].slice(-Math.max(KEEP_TRASHED, trash.size))) // all of one deletion
      } })),
    ].filter((job) => !failed.has(job.id))
    if (!jobs.length) {
      // An empty collection has no rows to send, but its new place counts in the next merge.
      if (renumbered) {
        await checkConnected()
        await saveBase(boardId, base)
      }
      break
    }
    // Noted before they are sent: when the page closes before the answer is stored, the next sync knows them again.
    base.pending = Object.fromEntries(todo.create.map((t) => [t.id, t.row]))
    base.pendingAt = Date.now()
    base.sent = Object.fromEntries(todo.update.map((t) => [t.id, t.changes]))
    base.trashing = Object.fromEntries((ask ? [] : todo.trash).map((t) => [t.id, t.page]))
    await checkConnected()
    await saveBase(boardId, base)
    const started = new Set()
    let done = 0
    onProgress(0, jobs.length)
    try {
      const work = async (job) => {
        await checkConnected()
        try {
          await job.run()
        } catch (e) {
          if (job.row && e.status === 403) full = e // edits and deletions are still taken
          else if (!(e instanceof NotionError) || e.stop) throw e
          // Trashed in Notion since it was read: the next sync sees that. Anything else is reported.
          failed.set(job.id, e.status === 404 ? null : e)
          delete base.pending[job.id]
          delete base.sent[job.id]
          delete base.trashing[job.id]
        }
        onProgress(++done, jobs.length)
        if (done % SAVE_EVERY === 0) await saveBase(boardId, base)
      }
      await pool(jobs.filter((job) => !trash.has(job.id)), work)
      await pool(jobs.filter((job) => trash.has(job.id)), work)
    } finally {
      for (const waiting of [base.pending, base.sent, base.trashing]) for (const id of Object.keys(waiting)) if (!started.has(id)) delete waiting[id]
      if ((await loadConnection(boardId))?.conn === conn) await saveBase(boardId, base)
    }
    if (changed && again < 3) return run(boardId, connection, may, onProgress, again + 1, fresh, before)
    if (changed) break // still being edited: the next sync goes on
  }

  const errors = [...failed.values()].filter(Boolean)
  return {
    name: source.name,
    ...(ask && { ask, error: `${ask} links were removed here. Should they go to the trash in Notion too?` }),
    ...(errors.length && { error: `${errors.length} link${errors.length === 1 ? '' : 's'} could not be sent. ${explain(errors[0])}${held ? ' The rows of the removed links were kept. Make room in Notion first.' : ''}` }),
  }
}

/** Runs the jobs a few at a time. After an error no new one starts, and the running ones are awaited. */
async function pool(jobs, work) {
  const queue = [...jobs]
  let error
  await Promise.all(Array.from({ length: PARALLEL }, async () => {
    while (queue.length && !error) {
      try { await work(queue.shift()) } catch (e) { error ??= e }
    }
  }))
  if (error) throw error
}

/** What connecting would join: shown before anything is changed. */
export async function previewConnection(token, dataSourceId, lists) {
  const ds = await readSource(token, dataSourceId)
  const rows = await readRows(token, dataSourceId, ds.title)
  const here = lists.reduce((n, l) => n + l.cards.length, 0)
  const both = Object.keys(merge(lists, {}, rows, ds.options).rows)
  const ids = new Set(lists.flatMap((l) => l.cards.map((c) => c.id)))
  return { there: rows.length, here, both: both.filter((id) => ids.has(id)).length }
}
