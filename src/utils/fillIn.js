/* Reads the website details and the page text of links that were saved without them, on all boards. By download, or in tabs that it opens and closes. */
import { addSite } from './boardEdits'
import { usesHttp } from './helpers'
import { lacksText, loadTexts, mayReadInTab, saveText, saveTry, textKey, withoutText } from './pageText'
import { isRisky } from './page'
import { closeTab, hasNoPage, openTab } from './reading'
import { canReadSites, loadPage, textOfOpened } from './site'
import { loadBoards, loadLists, loadSettings, updateLists } from './storage'

const AT_ONCE = 3
const TAB_WITHIN_MS = 20_000
const SAVE_EVERY = 8 // each save writes the whole board

const whenAborted = (signal) => new Promise((resolve) => { signal.addEventListener('abort', () => resolve(), { once: true }) })

/** Runs a step again and again, a few beside each other, until it gives false. When one fails the others end first. */
async function runSteps(step) {
  let error
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    try {
      while (!error && (await step())) { /* the step did the work */ }
    } catch (e) { error ??= e }
  }))
  if (error) throw error
}

/** Without the permission or a connection every link would look like one that cannot be read. */
const mayGoOn = async (signal) => !signal.aborted && navigator.onLine && (await canReadSites()) && !signal.aborted

/** The links on all boards that lead to a website: [{ boardId, id, url, site }] */
export const loadLinks = async () => (await Promise.all((await loadBoards()).map(async ({ id: boardId }) =>
  ((await loadLists(boardId)) ?? []).flatMap((l) => l.cards).filter((c) => usesHttp(c.url)).map(({ id, url, site }) => ({ boardId, id, url, site }))))).flat()

/** wants: { details, text }. Gives [{ boardId, id, url, needsSite, needsText }] */
export async function linksToFill(wants) {
  const all = (await loadLinks()).map(({ site, ...link }) => ({ ...link, needsSite: wants.details && !site }))
  const lacking = new Set(wants.text ? await withoutText(all) : [])
  return all.map((link) => ({ ...link, needsText: lacking.has(link) })).filter((link) => link.needsSite || link.needsText)
}

/** onProgress({ done, total, pictures, sites, texts, full }) after each link. sites: links with details, full: texts that are complete. Stops soon after the signal, or when the settings are turned off, in any tab; what was read by then is kept. Returns the ids of the boards that changed. */
export async function fillIn({ wants, signal, onProgress }) {
  const queue = await linksToFill(wants)
  const total = queue.length
  const changed = new Set()
  let found = []
  const count = { done: 0, pictures: 0, sites: 0, texts: 0, full: 0 }
  const save = async () => {
    const ready = Map.groupBy(found, (f) => f.boardId)
    found = []
    for (const [boardId, sites] of ready) {
      await updateLists(boardId, (stored) => sites.reduce((lists, { id, url, site }) => addSite(id, url, site)(lists), stored ?? []))
      changed.add(boardId)
    }
  }
  const aborted = whenAborted(signal)
  onProgress({ ...count, total })
  await runSteps(async () => {
    if (!(await mayGoOn(signal)) || !queue.length) return false
    const { needsSite: lackedSite, needsText: lackedText, ...link } = queue.shift()
    const now = await loadSettings()
    const needsSite = lackedSite && now.siteDetails === true
    const needsText = lackedText && now.pageText === true
    if (!needsSite && !needsText) return true
    let kept = needsText && (await loadTexts([link.url])).get(textKey(link.url)) // it can be read by now, for another link or by opening it
    const stillNeedsText = needsText && lacksText(kept)
    const page = needsSite || stillNeedsText ? await Promise.race([aborted, loadPage(link.url, { wantsText: stillNeedsText })]) : undefined
    if (!(await mayGoOn(signal))) return false
    if (stillNeedsText) kept = await saveText(link.url, page?.text)
    if (kept?.text) count.texts++
    if (kept?.text && !kept.why) count.full++
    if (needsSite && page?.site) {
      found.push({ ...link, site: page.site })
      count.sites++
    }
    if (needsSite && page?.site?.image) count.pictures++
    count.done++
    onProgress({ ...count, total })
    if (found.length >= SAVE_EVERY) await save()
    return true
  })
  await save()
  return changed
}

export const mayOpenInTab = (url) => usesHttp(url) && !isRisky(url)

/** The links that a download could not read and a tab may. */
export async function linksForTabs() {
  const links = (await loadLinks()).filter((link) => mayOpenInTab(link.url))
  const texts = await loadTexts(links.map((link) => link.url))
  return links.filter((link) => mayReadInTab(texts.get(textKey(link.url))))
}

/** Gives what is stored then, or null when the reading has to stop. */
async function readInTab(url, { signal, aborted }) {
  const id = await openTab(url)
  try {
    const found = await Promise.race([aborted, textOfOpened({ id }, url, { within: TAB_WITHIN_MS }).catch(() => undefined)]) // Chrome shows an error page
    if (!(await mayGoOn(signal))) return null
    if (!found) return await saveTry(url, (await hasNoPage(id)) ? 'noPage' : undefined)
    const old = (await loadTexts([url])).get(textKey(url))
    return await saveText(url, found.text ? found : { text: old?.text, ...found, from: 'tab' })
  } finally {
    await closeTab(id)
  }
}

/**
 * Opens those links in tabs behind this one, reads them as the user sees them, and closes them. Only when the user asks: a
 * website sees a visit. onProgress({ done, total, texts }), in links: two with one address are read once. A tab that the user went to stays open.
 */
export async function readInTabs({ signal, onProgress }) {
  const queue = [...Map.groupBy(await linksForTabs(), (link) => textKey(link.url)).values()]
  const total = queue.flat().length
  const count = { done: 0, texts: 0 }
  const aborted = whenAborted(signal)
  onProgress({ ...count, total })
  await runSteps(async () => {
    if (!(await mayGoOn(signal)) || (await loadSettings()).pageText !== true || !queue.length) return false
    const links = queue.shift()
    const { url } = links[0]
    let record = (await loadTexts([url])).get(textKey(url)) // it can be read, or gone, by now
    const isThere = (await loadLinks()).some((link) => textKey(link.url) === textKey(url))
    if (isThere && mayReadInTab(record)) {
      record = await readInTab(url, { signal, aborted })
      if (record === null) return false
    }
    count.done += links.length
    if (isThere && record?.text && !record.why) count.texts += links.length
    onProgress({ ...count, total })
    return true
  })
}
