/* Reads the website details of links that were saved without them, on all boards. */
import { addSite } from './boardEdits'
import { usesHttp } from './helpers'
import { loadSite } from './site'
import { loadBoards, loadLists, updateLists } from './storage'

const AT_ONCE = 3
const SAVE_EVERY = 8 // each save writes the whole board

/** [{ boardId, id, url }] */
export async function linksWithoutDetails() {
  const all = await Promise.all((await loadBoards()).map(async ({ id: boardId }) =>
    ((await loadLists(boardId)) ?? []).flatMap((l) => l.cards).filter((c) => !c.site && usesHttp(c.url)).map(({ id, url }) => ({ boardId, id, url }))))
  return all.flat()
}

/** onProgress({ done, total, pictures }) after each link. Stops soon after the signal; what was read by then is kept. Returns the ids of the boards that changed. */
export async function fillIn({ signal, onProgress }) {
  const queue = await linksWithoutDetails()
  const total = queue.length
  const changed = new Set()
  let found = []
  let done = 0
  let pictures = 0
  const save = async () => {
    const ready = Map.groupBy(found, (f) => f.boardId)
    found = []
    for (const [boardId, sites] of ready) {
      await updateLists(boardId, (stored) => sites.reduce((lists, { id, url, site }) => addSite(id, url, site)(lists), stored ?? []))
      changed.add(boardId)
    }
  }
  onProgress({ done, total, pictures })
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    while (queue.length && !signal.aborted) {
      const link = queue.shift()
      const site = await loadSite(link.url)
      if (site) found.push({ ...link, site })
      if (site?.image) pictures++
      onProgress({ done: ++done, total, pictures })
      if (found.length >= SAVE_EVERY) await save()
    }
  }))
  await save()
  return changed
}
