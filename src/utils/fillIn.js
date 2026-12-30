/* Reads the website details and the page text of links that were saved without them, on all boards. By download, or in tabs that it opens and closes. */
import { addSite } from './boardEdits'
import { usesHttp } from './helpers'
import { loadTexts, mayReadInTab, saveText, textKey, withoutText } from './pageText'
import { isRisky } from './page'
import { loadPage, textOfOpened } from './site'
import { loadBoards, loadLists, loadSettings, updateLists } from './storage'

const AT_ONCE = 3
const TAB_WITHIN_MS = 20_000
const SAVE_EVERY = 8 // each save writes the whole board

/** wants: { details, text }. Gives [{ boardId, id, url, needsSite, needsText }] */
export async function linksToFill(wants) {
  const all = (await Promise.all((await loadBoards()).map(async ({ id: boardId }) =>
    ((await loadLists(boardId)) ?? []).flatMap((l) => l.cards).filter((c) => usesHttp(c.url)).map(({ id, url, site }) => ({ boardId, id, url, needsSite: wants.details && !site }))))).flat()
  const lacking = new Set(wants.text ? await withoutText(all) : [])
  return all.map((link) => ({ ...link, needsText: lacking.has(link) })).filter((link) => link.needsSite || link.needsText)
}

/** onProgress({ done, total, pictures, texts }) after each link. Stops soon after the signal, or when the settings are turned off, in any tab; what was read by then is kept. Returns the ids of the boards that changed. */
export async function fillIn({ wants, signal, onProgress }) {
  const queue = await linksToFill(wants)
  const total = queue.length
  const changed = new Set()
  let found = []
  const count = { done: 0, pictures: 0, texts: 0 }
  const save = async () => {
    const ready = Map.groupBy(found, (f) => f.boardId)
    found = []
    for (const [boardId, sites] of ready) {
      await updateLists(boardId, (stored) => sites.reduce((lists, { id, url, site }) => addSite(id, url, site)(lists), stored ?? []))
      changed.add(boardId)
    }
  }
  onProgress({ ...count, total })
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    while (queue.length && !signal.aborted) {
      const { needsSite: lacksSite, needsText: lacksText, ...link } = queue.shift()
      const now = await loadSettings()
      const needsSite = lacksSite && now.siteDetails === true
      const needsText = lacksText && now.pageText === true
      if (!needsSite && !needsText) continue
      const page = await loadPage(link.url, { wantsText: needsText })
      if (page?.text) {
        const kept = await saveText(link.url, page.text)
        if (kept?.text) count.texts++
      }
      if (needsSite && page?.site) found.push({ ...link, site: page.site })
      if (needsSite && page?.site?.image) count.pictures++
      count.done++
      onProgress({ ...count, total })
      if (found.length >= SAVE_EVERY) await save()
    }
  }))
  await save()
  return changed
}

/** The addresses that a download could not read and a tab may, each once. */
export async function linksForTabs() {
  const boards = await Promise.all((await loadBoards()).map(({ id }) => loadLists(id)))
  const urls = boards.flatMap((lists) => lists ?? []).flatMap((l) => l.cards).map((c) => c.url).filter((url) => usesHttp(url) && !isRisky(url))
  const texts = await loadTexts(urls)
  return [...new Map(urls.filter((url) => mayReadInTab(texts.get(textKey(url)))).map((url) => [textKey(url), url])).values()]
}

/**
 * Opens those links in tabs behind this one, reads them as the user sees them, and closes them. Only when the user asks: a
 * website sees a visit. onProgress({ done, total, texts }). A tab that the user went to stays open.
 */
export async function readInTabs({ signal, onProgress }) {
  const queue = await linksForTabs()
  const total = queue.length
  const count = { done: 0, texts: 0 }
  const { id: windowId } = await chrome.windows.getCurrent()
  onProgress({ ...count, total })
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    while (!signal.aborted && (await loadSettings()).pageText === true && queue.length) {
      const url = queue.shift()
      let tab
      const close = async () => {
        const id = tab?.id
        tab = undefined
        if (id !== undefined && !(await chrome.tabs.get(id)).active) await chrome.tabs.remove(id)
      }
      const stop = () => { close().catch(() => {}) } // so Stop does not wait for a slow page
      signal.addEventListener('abort', stop)
      try {
        tab = await chrome.tabs.create({ url, windowId, active: false })
        await chrome.tabs.update(tab.id, { muted: true })
        const found = await textOfOpened(tab, url, TAB_WITHIN_MS).catch(() => undefined) // Chrome shows an error page
        await chrome.tabs.get(tab.id)
        if (!signal.aborted && (found || navigator.onLine)) {
          const old = (await loadTexts([url])).get(textKey(url))
          const kept = await saveText(url, found?.text ? found : { text: old?.text, why: found?.why ?? old?.why ?? 'failed', from: 'tab' })
          if (kept?.text && !kept.why) count.texts++
        }
      } catch { /* the tab was closed: the link can be tried again */ }
      signal.removeEventListener('abort', stop)
      await close().catch(() => {})
      if (signal.aborted) return
      count.done++
      onProgress({ ...count, total })
    }
  }))
}
