/* How a board is shown on this computer. Pure, and it never changes the board: the manual order stays as it was. */
import { addedAt } from './helpers.js'

const BOTH = { az: 'A to Z', za: 'Z to A', newest: 'Newest first', oldest: 'Oldest first' }
/** The collections, and the links inside each of them. */
export const SORTS = {
  lists: { manual: 'Manual order', ...BOTH },
  cards: { manual: 'Manual order', starred: 'Favourites first', ...BOTH },
}
export const MANUAL = { lists: 'manual', cards: 'manual' }
export const isByDate = (how) => how === 'newest' || how === 'oldest'

/** What is missing, or was written by a version that knows other sorts, is the manual order. */
export const withSort = (stored) =>
  Object.fromEntries(Object.keys(MANUAL).map((part) => [part, Object.hasOwn(SORTS[part], stored?.[part]) ? stored[part] : 'manual']))

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

/** Equal ones keep their manual order. */
function sorted(items, how, nameOf) {
  if (how === 'manual') return items
  if (how === 'starred') return [...items.filter((item) => item.starred), ...items.filter((item) => !item.starred)]
  const sign = how === 'za' || how === 'newest' ? -1 : 1
  const valueOf = isByDate(how) ? addedAt : nameOf
  const compare = isByDate(how) ? (a, b) => a - b : collator.compare
  return items
    .map((item) => ({ item, value: valueOf(item) }))
    .sort((a, b) => sign * compare(a.value, b.value))
    .map(({ item }) => item)
}

export const sortBoard = (lists, sort) =>
  sorted(
    sort.cards === 'manual' ? lists : lists.map((l) => ({ ...l, cards: sorted(l.cards, sort.cards, (c) => c.customTitle || c.title || c.url) })),
    sort.lists,
    (l) => l.title,
  )
