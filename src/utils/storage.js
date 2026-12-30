import { generateId } from './helpers'
import { freeName } from './importPlan'
import { withLook } from './look'
import { withDefaults } from './settings'
import { withSort } from './sort'

const LISTS_KEY = 'organized_lists'
export const THEME_KEY = 'organized_theme'
export const SETTINGS_KEY = 'organized_settings'
const BACKUP_KEY = 'organized_backup'
const BOARDS_KEY = 'organized_boards'
const ACTIVE_KEY = 'organized_active_board'
const KEYS_KEY = 'organized_notion_keys'

export const MAIN = 'main'
const DEFAULT_BOARDS = [{ id: MAIN, name: 'My board' }]

/* The first board keeps the original key, so a board saved before there were
 * several is simply still there, and an older version still finds it. */
const forBoard = (key, boardId) => (boardId === MAIN ? key : `${key}:${boardId}`)
export const listsKey = (boardId) => forBoard(LISTS_KEY, boardId)
export const connectionKey = (boardId) => `organized_notion:${boardId}`
export const statusKey = (boardId) => `organized_notion_status:${boardId}`
export const viewKey = (boardId) => `organized_view:${boardId}`
const baseKey = (boardId) => `organized_notion_base:${boardId}`

function isChromeExtension() {
  return typeof chrome !== 'undefined' && !!chrome.storage?.local
}

async function read(key) {
  if (!isChromeExtension()) return null
  return (await chrome.storage.local.get([key]))[key] ?? null
}

async function store(values) {
  if (isChromeExtension()) await chrome.storage.local.set(values)
}

/** Calls back with the raw changes object. Returns the unsubscribe function. */
export function onStorageChange(callback) {
  if (!isChromeExtension()) return () => {}
  const listener = (changes, area) => { if (area === 'local') callback(changes) }
  chrome.storage.onChanged.addListener(listener)
  return () => chrome.storage.onChanged.removeListener(listener)
}

/* ── Board contents ── */

export const loadLists = (boardId = MAIN) => read(listsKey(boardId))

/* Every change to a board goes through here. Several New Tab pages can be open
 * at once, so the change is applied to what is stored now, never to what one
 * page happens to show. With sync, writing back a stale copy would look like
 * deletions and trash rows in Notion. `change` gets the lists (null if nothing
 * was ever stored) and returns the new ones, or { lists, base } from the sync. */
export async function updateLists(boardId, change) {
  return navigator.locks.request(`organized-write:${boardId}`, async () => {
    const current = await loadLists(boardId)
    const result = change(current)
    const { lists, base } = Array.isArray(result) ? { lists: result } : result
    const values = {}
    if (lists !== current) values[listsKey(boardId)] = lists
    if (base) values[baseKey(boardId)] = base
    if (Object.keys(values).length) await store(values)
    return result
  })
}

/* ── Boards ── */

export async function loadBoards() {
  return (await read(BOARDS_KEY)) ?? DEFAULT_BOARDS
}

export async function updateBoards(change) {
  return navigator.locks.request('organized-boards', async () => {
    const next = change(await loadBoards())
    await store({ [BOARDS_KEY]: next })
    return next
  })
}

/**
 * New boards with their links: [{ name, lists }]. The links are stored first and all boards enter the list in one
 * write after that, so a board is never seen half. A name that exists gets a number. Gives them with their id and name.
 */
export async function addBoards(boards) {
  const made = boards.map((board) => ({ ...board, id: generateId() }))
  try {
    for (const { id, lists } of made) await updateLists(id, () => lists)
    await updateBoards((all) => {
      const used = all.map((b) => b.name)
      for (const board of made) used.push(board.name = freeName(board.name, used))
      return [...all, ...made.map(({ id, name }) => ({ id, name }))]
    })
    return made
  } catch (e) {
    if (isChromeExtension()) await chrome.storage.local.remove(made.map(({ id }) => listsKey(id))).catch(() => {})
    throw e
  }
}

/** Deletes the board from this browser only. Its Notion database is not touched. */
export async function deleteBoard(boardId) {
  const boards = await updateBoards((all) => {
    const left = all.filter((b) => b.id !== boardId)
    if (!left.length) throw new Error('The last board cannot be deleted.')
    return left
  })
  if (isChromeExtension()) {
    // The connection goes before the links: a sync that is still running stops when it is gone.
    await chrome.storage.local.remove(connectionKey(boardId))
    await navigator.locks.request(`organized-write:${boardId}`, () =>
      chrome.storage.local.remove([listsKey(boardId), baseKey(boardId), statusKey(boardId), viewKey(boardId)]))
  }
  return boards
}

export const loadActiveBoard = async () => (await read(ACTIVE_KEY)) ?? MAIN
export const saveActiveBoard = (boardId) => store({ [ACTIVE_KEY]: boardId })

/* ── How a board looks on this computer. Not part of the board, so it never starts a sync. ── */

/** The ids of the collapsed collections. */
export const loadCollapsed = async (boardId) => (await read(viewKey(boardId)))?.collapsed ?? []
export const updateCollapsed = (boardId, change) =>
  navigator.locks.request(`organized-view:${boardId}`, async () =>
    store({ [viewKey(boardId)]: { ...(await read(viewKey(boardId))), collapsed: change(await loadCollapsed(boardId)) } }))
/** { lists, cards, own }: how the collections and the links are sorted, see sort.js. */
export const loadSort = async (boardId) => withSort((await read(viewKey(boardId)))?.sort)
export const updateSort = (boardId, change) =>
  navigator.locks.request(`organized-view:${boardId}`, async () =>
    store({ [viewKey(boardId)]: { ...(await read(viewKey(boardId))), sort: change(await loadSort(boardId)) } }))

/** { own }: the layout and size of single collections, see look.js. */
export const loadLook = async (boardId) => withLook((await read(viewKey(boardId)))?.look)
export const updateLook = (boardId, change) =>
  navigator.locks.request(`organized-view:${boardId}`, async () =>
    store({ [viewKey(boardId)]: { ...(await read(viewKey(boardId))), look: change(await loadLook(boardId)) } }))

/* ── Notion ── */

/** [{ id, name, workspace, token }] — tokens are stored unencrypted. */
export const loadKeys = async () => (await read(KEYS_KEY)) ?? []
export const saveKeys = (keys) => store({ [KEYS_KEY]: keys })
export const updateKeys = (change) =>
  navigator.locks.request('organized-keys', async () => saveKeys(change(await loadKeys())))

/** { conn, keyId, dataSourceId, databaseId, name } or null */
export const loadConnection = (boardId) => read(connectionKey(boardId))
export async function saveConnection(boardId, connection) {
  if (!isChromeExtension()) return
  if (connection) {
    // In one write: what the board knew about the database before does not belong to this connection.
    await store({ [connectionKey(boardId)]: connection, [statusKey(boardId)]: {}, [baseKey(boardId)]: null })
  } else {
    await chrome.storage.local.remove([connectionKey(boardId), baseKey(boardId), statusKey(boardId)])
  }
}

/** [{ board, connection }] of the boards that use this key. */
export async function boardsWithKey(keyId) {
  const all = await Promise.all((await loadBoards()).map(async (board) => ({ board, connection: await loadConnection(board.id) })))
  return all.filter((b) => b.connection?.keyId === keyId)
}

/** What Notion held after the last sync: { conn, rows: { [cardId]: row } } */
export const loadBase = (boardId) => read(baseKey(boardId))
export const saveBase = (boardId, base) => store({ [baseKey(boardId)]: base })

export const loadStatus = async (boardId) => (await read(statusKey(boardId))) ?? {}
export const saveStatus = (boardId, status) => store({ [statusKey(boardId)]: status })

/** What Settings shows about all boards: { keys, boards: [{ id, name, links, connection, status }] } */
export async function loadOverview(boards) {
  const [keys, all] = await Promise.all([
    loadKeys(),
    Promise.all(boards.map(async (b) => {
      const [lists, connection, status] = await Promise.all([loadLists(b.id), loadConnection(b.id), loadStatus(b.id)])
      return { ...b, links: (lists ?? []).reduce((n, l) => n + l.cards.length, 0), connection, status }
    })),
  ])
  return { keys, boards: all }
}
/** True when a change in storage can change what loadOverview gives. */
export const touchesOverview = (changes) =>
  Object.keys(changes).some((k) => k === KEYS_KEY || /^organized_(lists|notion|notion_status)(:|$)/.test(k))

/* ── Settings of this computer ── */

export const loadSettings = async () => withDefaults(await read(SETTINGS_KEY))
/** Only what changes is written, so a default can still change in a later version. */
export const updateSettings = (changes) =>
  navigator.locks.request('organized-settings', async () => store({ [SETTINGS_KEY]: { ...(await read(SETTINGS_KEY)), ...changes } }))

/* ── Theme: light, dark or system ── */

/** A new user follows the computer. Up to 2.1.0 it was light until someone chose, and for them it stays so. The answer is stored, because a new user has boards soon too. */
export async function loadTheme() {
  const saved = await read(THEME_KEY)
  if (saved) return saved
  const theme = (await read(BOARDS_KEY)) || (await read(LISTS_KEY)) ? 'light' : 'system'
  await saveTheme(theme).catch(() => {}) // the next start tries again
  return theme
}
export const saveTheme = (theme) => store({ [THEME_KEY]: theme })

/* ── Removed features ── */

/** 1.x could back up online and kept an access token under this key. The feature is gone, so the token goes too. */
export async function removeOldBackup() {
  if (isChromeExtension()) await chrome.storage.local.remove(BACKUP_KEY)
}
