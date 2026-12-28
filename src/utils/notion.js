/* The Notion API over fetch(). Needs host_permissions for api.notion.com. */

const API = 'https://api.notion.com/v1'
/** Pinned: databases are containers, rows live in a data source. */
const VERSION = '2025-09-03'
const GAP_MS = 340 // Notion allows about 3 requests per second per key
const TIMEOUT_MS = 45_000
const TRIES = 4
const MAX_WAIT_MS = 60_000 // a longer wait is left to a later sync: this one holds the lock of the board

const TITLE_COLUMN = 'Name'
/** Without these there is no sync. */
const COLUMNS = { URL: 'url', Collection: 'select', Description: 'rich_text', 'Link Order': 'number' }
/** Since 2.1.0: { field of a row: [column, type] }. A column with this name but another type is the user's own, and is left alone. */
const MORE = {
  collOrder: ['Collection Order', 'number'],
  image: ['Image', 'url'],
  site: ['Site', 'rich_text'],
  siteDesc: ['Site Description', 'rich_text'],
  author: ['Author', 'rich_text'],
  published: ['Published', 'date'],
  added: ['Added', 'date'],
  starred: ['Favourite', 'checkbox'],
}
const ALL_COLUMNS = { ...COLUMNS, ...Object.fromEntries(Object.values(MORE)) }

export class NotionError extends Error {
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
  /** The next request would fail the same way. */
  get stop() { return [0, 401, 403, 429].includes(this.status) || this.status >= 500 }
}

/** What went wrong and what to do about it. */
export function explain(e) {
  if (!(e instanceof NotionError)) return e?.message ?? String(e)
  if (e.status === 0) return 'Notion cannot be reached. Your changes are kept and sent later. Check your internet connection.'
  if (e.status === 401) return 'Notion does not accept the key. Replace it in Settings > Notion keys. Your changes are kept.'
  if (e.status === 403) return 'Notion does not allow this. Let your connection read, update and insert content in Notion. If it already can, a free workspace may be full.'
  if (e.status === 404) return 'The database is not shared with this key, or it was deleted. In Notion, open the database and add your connection under ••• > Connections. Nothing was removed here.'
  if (e.status === 429 || e.status >= 500) return 'Notion is busy. Tabonize tries again later.'
  return `Notion refused this: ${e.message}`
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const nextSlot = new Map() // per key
async function slot(token) {
  const now = Date.now()
  const at = Math.max(now, nextSlot.get(token) ?? 0)
  nextSlot.set(token, at + GAP_MS)
  if (at > now) await sleep(at - now)
}

/* Reads are repeated. A write is repeated only when Notion said it did nothing:
 * after a lost answer it may have been saved, and the next sync finds out. */
export async function request(token, method, path, body) {
  const isRead = method === 'GET' || path === '/search' || path.endsWith('/query')
  for (let attempt = 1; ; attempt++) {
    await slot(token)
    let error
    let wait = 500 * 2 ** attempt
    try {
      const res = await fetch(API + path, {
        method,
        headers: { Authorization: `Bearer ${token}`, 'Notion-Version': VERSION, 'Content-Type': 'application/json' },
        body: body && JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
        cache: 'no-store',
      })
      if (res.ok) return await res.json()
      const info = await res.json().catch(() => ({}))
      error = new NotionError(res.status, info.code ?? 'error', info.message ?? res.statusText)
      error.saved = info.additional_data?.committed_resource_id // a 503 can come after the row was made
      wait = Number(res.headers.get('Retry-After')) * 1000 || wait
    } catch (e) {
      error = new NotionError(0, 'network', String(e))
    }
    const nothingDone = [409, 429, 529].includes(error.status)
    const again = nothingDone || (isRead && (error.status === 0 || error.status >= 500))
    if (!again || attempt >= TRIES || wait > MAX_WAIT_MS) throw error
    await sleep(wait)
  }
}

const plain = (texts) => (texts ?? []).map((t) => t.plain_text ?? '').join('')

/* ── Setting up ── */

export async function checkKey(token) {
  const me = await request(token, 'GET', '/users/me')
  return { name: me.name || 'Notion key', workspace: me.bot?.workspace_name ?? '' }
}

/** Databases, or pages a new database can go into. Rows are pages too, and are left out. */
export async function findTargets(token, kind) {
  const found = []
  let cursor
  do {
    const r = await request(token, 'POST', '/search', {
      filter: { property: 'object', value: kind }, page_size: 100, ...(cursor && { start_cursor: cursor }),
    })
    for (const o of r.results) {
      if (kind === 'page' && /^(database|data_source)_id$/.test(o.parent?.type)) continue
      const title = o.title ?? Object.values(o.properties ?? {}).find((p) => p.type === 'title')?.title
      found.push({ id: o.id, title: plain(title) || '(untitled)' })
    }
    cursor = r.has_more ? r.next_cursor : null
  } while (cursor && found.length < 300)
  return found
}

const definition = (type, collections) =>
  type === 'select' ? { select: { options: collections.map((name) => ({ name })) } } : { [type]: {} }

/** collections: their names in board order, so that the column and another computer get them in that order. */
export async function createDatabase(token, pageId, name, collections) {
  const db = await request(token, 'POST', '/databases', {
    parent: { type: 'page_id', page_id: pageId },
    title: [{ type: 'text', text: { content: name } }],
    initial_data_source: {
      properties: {
        [TITLE_COLUMN]: { title: {} },
        ...Object.fromEntries(Object.entries(ALL_COLUMNS).map(([c, type]) => [c, definition(type, collections)])),
      },
    },
  })
  return { dataSourceId: db.data_sources[0].id, databaseId: db.id, name }
}

/** Up to 2.0.0 Link Order was called Order. Renamed, it keeps its numbers. */
const oldOrder = (properties) => !properties['Link Order'] && properties.Order?.type === 'number' && { Order: { name: 'Link Order' } }

/** Uses a database that exists: adds the columns it lacks, refuses a column of another type. */
export async function adoptDatabase(token, dataSourceId, collections) {
  const ds = await request(token, 'GET', `/data_sources/${dataSourceId}`)
  const renamed = oldOrder(ds.properties)
  const add = { ...renamed }
  for (const [column, type] of Object.entries(ALL_COLUMNS)) {
    const has = ds.properties[column]
    if (!has && column === 'Link Order' && renamed) continue
    if (!has) add[column] = definition(type, collections)
    else if (column in COLUMNS && has.type !== type) throw new Error(`The column "${column}" of this database is of type ${has.type}, but Tabonize needs ${type}. Rename it or choose another database.`)
  }
  if (Object.keys(add).length) await request(token, 'PATCH', `/data_sources/${dataSourceId}`, { properties: add })
  return { dataSourceId, databaseId: ds.parent?.database_id ?? '', name: plain(ds.title) || '(untitled)' }
}

/* ── Rows ── */

/** Everything the sync needs to know about the database. Throws when it cannot be used now. lacks: the columns to add, for addColumns. */
export async function readSource(token, dataSourceId) {
  const ds = await request(token, 'GET', `/data_sources/${dataSourceId}`)
  const db = ds.parent?.database_id && await request(token, 'GET', `/databases/${ds.parent.database_id}`)
  if (ds.in_trash || db?.in_trash) throw new Error('The Notion database is in the trash. Restore it there, or disconnect this board. Nothing was removed here.')
  const renamed = oldOrder(ds.properties)
  for (const [column, type] of Object.entries(COLUMNS)) {
    if (column === 'Link Order' && renamed) continue
    if (ds.properties[column]?.type !== type) throw new Error(`The Notion column "${column}" was renamed, deleted or changed. Change it back to type ${type}. Nothing was removed here.`)
  }
  return {
    name: plain(ds.title) || '(untitled)',
    descColumn: ds.properties.Description.id,
    columns: Object.fromEntries(Object.entries(MORE).filter(([, [column, type]]) => ds.properties[column]?.type === type).map(([field, [column]]) => [field, ds.properties[column].id])),
    lacks: { ...renamed, ...Object.fromEntries(Object.values(MORE).filter(([column]) => !ds.properties[column]).map(([column, type]) => [column, { [type]: {} }])) },
    title: Object.keys(ds.properties).find((p) => ds.properties[p].type === 'title'),
    options: (ds.properties.Collection.select?.options ?? []).map((o) => o.name),
  }
}

/** For a database that was connected before 2.1.0, or lost one of the columns. */
export const addColumns = (token, dataSourceId, lacks) => request(token, 'PATCH', `/data_sources/${dataSourceId}`, { properties: lacks })

const minute = (date) => { const time = Date.parse(date); return time ? new Date(Math.floor(time / 60_000) * 60_000).toISOString() : '' }
const READ = {
  number: (cell) => cell.number ?? null,
  url: (cell) => cell.url ?? '',
  rich_text: (cell) => plain(cell.rich_text),
  checkbox: (cell) => cell.checkbox === true,
}

function readPage(page, titleColumn) {
  const p = page.properties
  const more = {}
  for (const [field, [column, type]] of Object.entries(MORE)) {
    if (p[column]?.type !== type) continue
    const start = p[column].date?.start ?? ''
    more[field] = field === 'added' ? minute(start.length === 10 ? `${start}T00:00` : start) : // a day without a time starts here, not in Greenwich
       field === 'published' ? start.slice(0, 10) : READ[type](p[column])
  }
  return {
    page: page.id,
    name: plain(p[titleColumn]?.title),
    url: p.URL?.url ?? '',
    desc: plain(p.Description?.rich_text),
    coll: p.Collection?.select?.name ?? '',
    order: p['Link Order']?.number ?? null,
    created: page.created_time,
    ...more,
  }
}

export async function readRows(token, dataSourceId, titleColumn) {
  const rows = []
  let cursor
  do {
    const r = await request(token, 'POST', `/data_sources/${dataSourceId}/query`, { page_size: 100, ...(cursor && { start_cursor: cursor }) })
    rows.push(...r.results.map((p) => readPage(p, titleColumn)))
    cursor = r.has_more ? r.next_cursor : null
  } while (cursor)
  // A row can move to a later page while we read, and come twice.
  return [...new Map(rows.map((r) => [r.page, r])).values()]
}

/** One row that was missing from the query. Null when it is trashed, deleted or moved to another database. */
export async function readRow(token, pageId, dataSourceId, titleColumn) {
  try {
    const page = await request(token, 'GET', `/pages/${pageId}`)
    return page.in_trash || page.parent?.data_source_id !== dataSourceId ? null : readPage(page, titleColumn)
  } catch (e) {
    if (e.status === 404) return null
    throw e
  }
}

/** Notion takes at most 2000 characters per piece of text. Never cuts an emoji in half. */
function texts(value) {
  const pieces = []
  for (let i = 0; i < value.length;) {
    let end = Math.min(i + 2000, value.length)
    if (end < value.length && /[\uD800-\uDBFF]/.test(value[end - 1])) end--
    pieces.push({ type: 'text', text: { content: value.slice(i, end) } })
    i = end
  }
  return pieces
}

function cells(row, titleColumn) {
  const out = {}
  if ('name' in row) out[titleColumn] = { title: texts(row.name) }
  if ('url' in row) out.URL = { url: row.url || null }
  if ('desc' in row) out.Description = { rich_text: texts(row.desc) }
  if ('coll' in row) out.Collection = { select: { name: row.coll } }
  if ('order' in row) out['Link Order'] = { number: row.order }
  for (const [field, [column, type]] of Object.entries(MORE)) {
    if (!(field in row)) continue
    const value = row[field]
    out[column] = { [type]: type === 'rich_text' ? texts(value) : type === 'date' ? (value ? { start: value } : null) : type === 'url' ? value || null : value }
  }
  return out
}

export async function createRow(token, dataSourceId, titleColumn, row) {
  try {
    return (await request(token, 'POST', '/pages', { parent: { type: 'data_source_id', data_source_id: dataSourceId }, properties: cells(row, titleColumn) })).id
  } catch (e) {
    if (e.saved) return e.saved
    throw e
  }
}
export const updateRow = (token, pageId, titleColumn, changes) =>
  request(token, 'PATCH', `/pages/${pageId}`, { properties: cells(changes, titleColumn) })
/** Undo of trashRow: the same row, with whatever the user keeps in other columns. */
export const restoreRow = (token, pageId) => request(token, 'PATCH', `/pages/${pageId}`, { in_trash: false })
export const trashRow = (token, pageId) => request(token, 'PATCH', `/pages/${pageId}`, { in_trash: true })
