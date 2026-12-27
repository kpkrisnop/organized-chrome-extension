const LISTS_KEY = 'organized_lists'
const THEME_KEY = 'organized_theme'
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

/** Deletes the board from this browser only. Its Notion database is not touched. */
export async function deleteBoard(boardId) {
  if (boardId === MAIN) throw new Error('The first board cannot be removed.')
  // The connection goes first: a sync that is still running stops when it is gone.
  if (isChromeExtension()) await chrome.storage.local.remove(connectionKey(boardId))
  const boards = await updateBoards((all) => all.filter((b) => b.id !== boardId))
  if (isChromeExtension()) {
    await navigator.locks.request(`organized-write:${boardId}`, () =>
      chrome.storage.local.remove([listsKey(boardId), baseKey(boardId), statusKey(boardId)]))
  }
  return boards
}

/** [{ id, lists }], lists null if nothing was ever stored. */
export const loadAllLists = async () =>
  Promise.all((await loadBoards()).map(async ({ id }) => ({ id, lists: await loadLists(id) })))

export const loadActiveBoard = async () => (await read(ACTIVE_KEY)) ?? MAIN
export const saveActiveBoard = (boardId) => store({ [ACTIVE_KEY]: boardId })

/* ── Notion ── */

/** [{ id, name, workspace, token }] — tokens are stored unencrypted, like the GitHub one. */
export const loadKeys = async () => (await read(KEYS_KEY)) ?? []
export const saveKeys = (keys) => store({ [KEYS_KEY]: keys })

/** { conn, keyId, dataSourceId, databaseId, name } or null */
export const loadConnection = (boardId) => read(connectionKey(boardId))
export async function saveConnection(boardId, connection) {
  if (!isChromeExtension()) return
  if (connection) {
    await store({ [connectionKey(boardId)]: connection, [statusKey(boardId)]: {} })
  } else {
    await chrome.storage.local.remove([connectionKey(boardId), baseKey(boardId), statusKey(boardId)])
  }
}

/** What Notion held after the last sync: { conn, rows: { [cardId]: row } } */
export const loadBase = (boardId) => read(baseKey(boardId))
export const saveBase = (boardId, base) => store({ [baseKey(boardId)]: base })

export const loadStatus = async (boardId) => (await read(statusKey(boardId))) ?? {}
export const saveStatus = (boardId, status) => store({ [statusKey(boardId)]: status })

/* ── Theme and GitHub backup ── */

export const loadTheme = async () => (await read(THEME_KEY)) ?? 'light'
export const saveTheme = (theme) => store({ [THEME_KEY]: theme })

// Holds the GitHub backup settings, including the token. See CLAUDE.md.
export const loadBackup = () => read(BACKUP_KEY)
export const saveBackup = (config) => store({ [BACKUP_KEY]: config })
