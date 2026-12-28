/* The filters of the search, and its regex. Pure. They are about links only. */
import { addedAt, getHost } from './helpers.js'

/** list: the id of a collection. from and to: days as 2026-12-28, both included. */
export const NO_FILTERS = { list: '', site: '', from: '', to: '', starred: false }
export const isFiltering = (filters) => Object.values(filters).some(Boolean)

/** When a day starts on this computer. */
function startOf(day, later = 0) {
  const [year, month, date] = day.split('-').map(Number)
  return new Date(year, month - 1, date + later).getTime()
}

/** Makes the test for a link: (listId, card) => boolean. A link without a date is in no period. */
export function makeFilter({ list, site, from, to, starred }) {
  const first = from ? startOf(from) : -Infinity
  const end = to ? startOf(to, 1) : Infinity
  return (listId, card) => {
    if (list && listId !== list) return false
    if (site && getHost(card.url) !== site) return false
    if (starred && !card.starred) return false
    if (!from && !to) return true
    const added = addedAt(card)
    return added > 0 && added >= first && added < end
  }
}

/** The websites of these links, A to Z. */
export const sitesOf = (cards) => [...new Set(cards.map((card) => getHost(card.url)).filter(Boolean))].sort()

const toRegex = (pattern) => new RegExp(pattern, 'i')

/** What is wrong with a regex, in a few words, or ''. */
export function regexError(pattern) {
  try {
    toRegex(pattern)
    return ''
  } catch (e) {
    return e.message.split(': ').at(-1)
  }
}

/**
 * texts: [{ title, url, other }]. Returns [{ index, hits }] like the fuzzy search, those found by their title first.
 * ^ and $ are the start and the end of the title or the address, so ^[a-c] is every title from A to C.
 * A regex can take forever: only regexWorker.js calls this, because it can be stopped.
 */
export function searchRegex(pattern, texts) {
  const regex = toRegex(pattern)
  const byTitle = []
  const byOther = []
  texts.forEach(({ title, url, other }, index) => {
    const found = regex.exec(title)
    if (found) byTitle.push({ index, hits: Array.from({ length: found[0].length }, (_, i) => found.index + i) })
    else if (regex.test(url) || regex.test(`\n${other}\n`)) byOther.push({ index, hits: [] })
  })
  return [...byTitle, ...byOther]
}
