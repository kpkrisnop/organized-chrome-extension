/*
 * Two-way sync of one Board with one Notion database. The rules are in
 * merge.js, the API in notion.js; this file does things in a safe order.
 *
 * Runs from the New Tab page, like the backup. A sync that is cut off (the page
 * closed) goes on with the next one: unsent changes are simply what differs
 * from the base. See docs/adr/0002-notion-sync.md.
 */
import { diff, merge } from './merge'
import { NotionError, createRow, explain, readRow, readRows, readSource, trashRow, updateRow } from './notion'
import { loadBase, loadConnection, loadKeys, loadLists, loadStatus, saveBase, saveStatus, updateLists } from './storage'

const FRESH_MS = 60_000
const PARALLEL = 3
const SAVE_EVERY = 10
const MAX_PASSES = 5

class Stopped extends Error {}

const count = (d) => d.create.length + d.update.length + d.trash.length

async function pendingChanges(boardId, connection) {
  const base = await loadBase(boardId)
  if (base?.conn !== connection.conn) return true
  return count(diff((await loadLists(boardId)) ?? [], base.rows)) > 0
}

/**
 * force: also when nothing changed here and Notion was read less than a minute ago.
 * mayTrash: the number of rows the user agreed to move to the trash.
 * onProgress(done, total), or onProgress(null) at the end.
 */
export async function syncBoard(boardId, { force = false, mayTrash = 0, onProgress = () => {} } = {}) {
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
      result = { at: tried, ...(await run(boardId, connection, mayTrash, onProgress)) }
    } catch (e) {
      if (!(e instanceof Stopped)) result = { error: explain(e) }
    } finally {
      onProgress(null)
    }
    // Disconnected or connected to another database meanwhile: this result is about the old one.
    if (result && (await loadConnection(boardId))?.conn === connection.conn) {
      await saveStatus(boardId, { at: status.at, tried, ...result })
    }
  })
}

async function run(boardId, connection, mayTrash, onProgress) {
  const { conn, dataSourceId } = connection
  const token = (await loadKeys()).find((k) => k.id === connection.keyId)?.token
  if (!token) throw new Error('The key of this board is gone. Disconnect the board and connect it again.')
  const checkConnected = async () => {
    if ((await loadConnection(boardId))?.conn !== conn) throw new Stopped()
  }

  /* Read */
  const source = await readSource(token, dataSourceId)
  const rows = await readRows(token, dataSourceId, source.title)
  const stored = await loadBase(boardId)
  let known = stored?.conn === conn ? stored.rows : {}
  // The board was lost here (site data cleared): it is not a wish to delete everything.
  if ((await loadLists(boardId)) === null) known = {}

  // A query can lag behind, so a missing row is looked up before its link is removed here.
  const present = new Set(rows.map((r) => r.page))
  const missing = Object.values(known).filter((b) => !present.has(b.page))
  const alive = (b) => readRow(token, b.page, dataSourceId, source.title)
  if (missing.length > 1 && missing.length === Object.keys(known).length
    && !(await Promise.all(missing.slice(0, 3).map(alive))).some(Boolean)) {
    throw new Error('Every link of this board is gone from the Notion database. Nothing was removed here. Restore them from the Notion trash, or disconnect this board.')
  }
  await pool(missing, async (b) => {
    const row = await alive(b)
    if (row) rows.push(row)
  })

  /* Merge: the board and the base are stored together, or not at all */
  await checkConnected()
  const merged = await updateLists(boardId, (lists) => {
    const m = merge(lists ?? [], known, rows, source.options)
    return { lists: m.lists, base: { conn, rows: m.rows, asked: stored?.conn === conn && !!stored.asked } }
  })
  const base = merged.base
  const before = Object.keys(base.rows).length // rows made below do not count: they would hide a mass deletion

  /* Send, and look again for edits made meanwhile */
  const failed = new Map()
  let ask = 0
  for (let pass = 0; pass < MAX_PASSES; pass++) {
    const todo = diff(pass ? (await loadLists(boardId)) ?? [] : merged.lists, base.rows)
    todo.create = todo.create.filter((t) => !failed.has(t.id))
    // Perhaps an Import during this sync: merge again, so that the same links keep their rows.
    if (pass && todo.create.length && todo.trash.length) return run(boardId, connection, mayTrash, onProgress)
    // Half of a board at once is more likely a mistake than a wish. Asked, not done, and asked until it is answered.
    const many = todo.trash.length > 10 && (base.asked || todo.trash.length > before / 2)
    ask = many && todo.trash.length > mayTrash ? todo.trash.length : 0
    if (base.asked !== !!ask) {
      base.asked = !!ask
      await checkConnected()
      await saveBase(boardId, base)
    }
    const jobs = [
      ...todo.create.map((t) => ({ ...t, run: async () => { base.rows[t.id] = { ...t.row, page: await createRow(token, dataSourceId, source.title, t.row) } } })),
      ...todo.update.map((t) => ({ ...t, run: async () => { await updateRow(token, t.page, source.title, t.changes); base.rows[t.id] = { ...base.rows[t.id], ...t.changes } } })),
      ...(ask ? [] : todo.trash).map((t) => ({ ...t, run: async () => { await trashRow(token, t.page); delete base.rows[t.id] } })),
    ].filter((job) => !failed.has(job.id))
    if (!jobs.length) break
    let done = 0
    onProgress(0, jobs.length)
    try {
      await pool(jobs, async (job) => {
        await checkConnected()
        try {
          await job.run()
        } catch (e) {
          if (!(e instanceof NotionError) || e.stop) throw e
          // Trashed in Notion since it was read: the next sync sees that. Anything else is reported.
          failed.set(job.id, e.status === 404 ? null : e)
        }
        onProgress(++done, jobs.length)
        if (done % SAVE_EVERY === 0) await saveBase(boardId, base)
      })
    } finally {
      if ((await loadConnection(boardId))?.conn === conn) await saveBase(boardId, base)
    }
  }

  const errors = [...failed.values()].filter(Boolean)
  return {
    name: source.name,
    ...(ask && { ask, error: `${ask} links were removed here. Should they go to the trash in Notion too?` }),
    ...(errors.length && { error: `${errors.length} link${errors.length === 1 ? '' : 's'} could not be sent. ${explain(errors[0])}` }),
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
