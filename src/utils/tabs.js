const address = (url) => { try { return new URL(url).href } catch { return url } }

/** The open tab that shows this address. One in the window you are in comes first. */
export function findOpenTab(tabs, url, windowId) {
  const same = tabs.filter((t) => t.url && address(t.url) === address(url))
  return same.find((t) => t.windowId === windowId) ?? same[0] ?? null
}

export async function showTab({ id, windowId }) {
  await chrome.tabs.update(id, { active: true })
  await chrome.windows.update(windowId, { focused: true })
}

/** With the search engine that is chosen in Chrome. */
export const searchWeb = (text, { openIn }) =>
  chrome.search.query({ text, disposition: openIn === 'same' ? 'CURRENT_TAB' : 'NEW_TAB' })

/** settings: { openIn, switchToOpenTab }. Gives the tab, unless it is the one of this page. */
export async function openLink(url, { openIn, switchToOpenTab }) {
  if (typeof chrome === 'undefined' || !chrome.tabs) {
    window.open(url, openIn === 'same' ? '_self' : '_blank')
    return
  }
  if (switchToOpenTab) {
    const [tabs, here] = await Promise.all([chrome.tabs.query({}), chrome.windows.getCurrent()])
    const open = findOpenTab(tabs, url, here.id)
    if (open) {
      try {
        await showTab(open)
        return open
      } catch { /* it was closed just now: open the link after all */ }
    }
  }
  if (openIn !== 'same') return chrome.tabs.create({ url })
  await chrome.tabs.update({ url })
}

/** Pages of Chrome itself and of extensions, which nobody wants to save. */
export const isBrowserPage = (url) => !url || /^(chrome|chrome-extension|chrome-search|devtools|about|edge|brave):/i.test(url)

/** The tabs of the window this page is in, without Chrome's own pages. */
export const tabsOfWindow = async () => (await chrome.tabs.query({ currentWindow: true })).filter((t) => !isBrowserPage(t.url))

/** After a window was saved. Pinned tabs are there to stay, so they are not closed. */
export const toClose = (tabs) => tabs.filter((t) => !t.pinned).map((t) => t.id)
export async function closeTabs(tabs) {
  const open = new Set((await chrome.tabs.query({})).map((t) => t.id)) // Chrome refuses the whole list when one is gone
  await chrome.tabs.remove(toClose(tabs).filter((id) => open.has(id)))
}

/** The undo of it: opens what is not open any more. Returns how many did not open. */
export async function reopen(urls) {
  const tabs = await chrome.tabs.query({})
  return openGroup(urls.filter((url) => !findOpenTab(tabs, url)))
}

const GROUPS = { permissions: ['tabGroups'] }
/** The name and colour of a group need a permission. Chrome only asks right after a click, so nothing may be awaited before this. */
export const askToNameGroups = async () => chrome.permissions.request(GROUPS)

/**
 * Opens links behind this page, together in one group, or loose without a title. Returns how many did not open.
 * Without the permission, or without a colour, the group is what Chrome makes of it.
 */
export async function openGroup(urls, { title, color, canName } = {}) {
  const tabIds = []
  for (const url of urls) { // one after the other, so they stay in order
    if (!URL.canParse(url)) continue // Chrome would look for it inside this extension
    try {
      tabIds.push((await chrome.tabs.create({ url, active: false })).id)
    } catch { /* not a link Chrome can open */ }
  }
  if (tabIds.length && title !== undefined) {
    const groupId = await chrome.tabs.group({ tabIds })
    if (canName) await chrome.tabGroups.update(groupId, { title, color: color ?? 'grey' }) // our colours are names Chrome knows too
  }
  return urls.length - tabIds.length
}
