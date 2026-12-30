/*
 * Only one page of Tabonize reads links at a time, and this knows the tabs it opened for that. A tab the user went to is
 * theirs from then on: it is never closed, also not when they leave it again.
 */
import { usesHttp } from './helpers'

const LOCK = 'organized-reading'
const KEY = 'organized_reading' // in chrome.storage.session, while a page reads: { tabs: [{ id, seenAt }] }, for when that page is closed

const area = () => (typeof chrome === 'undefined' ? undefined : chrome.storage?.session)
const own = new Map() // tab id: lastAccessed from when it was opened
const visited = new Set() // ids of all tabs the user went to meanwhile
const withPage = new Set() // ids of the tabs that got as far as a page
let isMine = false

let saving = Promise.resolve()
function keepTabs() {
  const tabs = [...own].map(([id, seenAt]) => ({ id, seenAt }))
  saving = saving.then(() => area().set({ [KEY]: { tabs } })).catch(() => {})
}

const unmute = (id) => chrome.tabs.update(id, { muted: false }).catch(() => {})
const handleVisit = ({ tabId }) => {
  visited.add(tabId)
  if (!own.delete(tabId)) return
  keepTabs()
  unmute(tabId)
}
const handleUpdate = (id, { url }) => { if (url && usesHttp(url)) withPage.add(id) }
const handleLeave = () => { for (const id of own.keys()) chrome.tabs.remove(id).catch(() => {}) }

/** The tabs of a page that was closed while it read. Nobody listened since, but Chrome knows when a tab was last looked at. */
async function closeLeftTabs() {
  for (const { id, seenAt } of (await area().get(KEY))[KEY]?.tabs ?? []) {
    const tab = await chrome.tabs.get(id).catch(() => null)
    if (!tab) continue
    if (tab.active || !seenAt || tab.lastAccessed !== seenAt) await unmute(id)
    else await chrome.tabs.remove(id).catch(() => {})
  }
  await area().remove(KEY)
}
const cleanUp = async () => {
  if ((await area().get(KEY))[KEY]) await navigator.locks.request(LOCK, { ifAvailable: true }, (lock) => lock && closeLeftTabs())
}

/** Does the work when no other page reads. Gives false when one does. */
export const readAlone = (work) => navigator.locks.request(LOCK, { ifAvailable: true }, async (lock) => {
  if (!lock) return false
  isMine = true
  try {
    await closeLeftTabs()
    keepTabs()
    chrome.tabs.onActivated.addListener(handleVisit)
    chrome.tabs.onUpdated.addListener(handleUpdate)
    window.addEventListener('pagehide', handleLeave)
    await work()
  } finally {
    chrome.tabs.onActivated.removeListener(handleVisit)
    chrome.tabs.onUpdated.removeListener(handleUpdate)
    window.removeEventListener('pagehide', handleLeave)
    for (const ids of [own, visited, withPage]) ids.clear()
    await saving
    await area().remove(KEY).catch(() => {})
    isMine = false
  }
  return true
})

/** Calls back with true while another page reads, and with false when it is done. Returns the function that ends it. */
export function onOtherReading(callback) {
  if (!area()) return () => {}
  const end = new AbortController()
  let isWaiting = false
  async function look() {
    if (isMine || isWaiting || !(await area().get(KEY))[KEY]) return
    const { held } = await navigator.locks.query()
    if (isMine || isWaiting || end.signal.aborted || !held.some((lock) => lock.name === LOCK)) return
    isWaiting = true
    callback(true)
    await navigator.locks.request(LOCK, { mode: 'shared', signal: end.signal }, () => {}) // it is given when the other page is done, or closed
    isWaiting = false
    callback(false)
    await cleanUp()
  }
  const follow = (changes) => { if (changes[KEY]?.newValue) look().catch(() => {}) }
  area().onChanged.addListener(follow)
  cleanUp().then(look).catch(() => {})
  return () => { end.abort(); area().onChanged.removeListener(follow) }
}

/** Opens a tab behind this one, without sound. Gives its id. */
export async function openTab(url) {
  const { id: windowId } = await chrome.windows.getCurrent() // this page can be dragged to another window
  const tab = await chrome.tabs.create({ url, windowId, active: false })
  if (visited.has(tab.id)) return tab.id
  own.set(tab.id, tab.lastAccessed)
  keepTabs()
  await chrome.tabs.update(tab.id, { muted: true }).catch(() => {}) // it can be closed already
  return tab.id
}

export async function closeTab(id) {
  const tab = own.has(id) && (await chrome.tabs.get(id).catch(() => null))
  if (tab?.active) handleVisit({ tabId: id })
  else if (own.delete(id)) { // not when they went to it just now
    if (tab) await chrome.tabs.remove(id).catch(() => {})
    keepTabs()
  }
}

/** True when a tab opened no page at all, as with a file: Chrome closes the tab then, or leaves it empty. */
export async function hasNoPage(id) {
  if (withPage.has(id)) return false
  const tab = await chrome.tabs.get(id).catch(() => null)
  return !tab || (tab.status === 'complete' && !usesHttp(tab.url))
}
