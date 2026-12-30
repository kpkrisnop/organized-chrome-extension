/* Reads the website details and the page text of links that were saved without them, on all boards. */
import { addSite } from './boardEdits'
import { usesHttp } from './helpers'
import { saveText, withoutText } from './pageText'
import { loadPage } from './site'
import { loadBoards, loadLists, loadSettings, updateLists } from './storage'

const AT_ONCE = 3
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
