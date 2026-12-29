/* How a board is shown on this computer. Pure, and it never changes the board: the manual order stays as it was. */
import { addedAt } from './helpers.js'

const BOTH = { az: 'A to Z', za: 'Z to A', newest: 'Newest first', oldest: 'Oldest first' }
/** The collections, and the links inside each of them. */
export const SORTS = {
  lists: { manual: 'Manual order', ...BOTH },
  cards: { manual: 'Manual order', starred: 'Favourites first', ...BOTH },
}
/** own: { [id of a collection]: how }, for the collections whose links do not follow `cards`. */
export const MANUAL = { lists: 'manual', cards: 'manual', own: {} }
export const isByDate = (how) => how === 'newest' || how === 'oldest'

/** What is missing, or was written by a version that knows other sorts, is the manual order. */
export const withSort = (stored) => ({
  ...Object.fromEntries(Object.keys(SORTS).map((part) => [part, Object.hasOwn(SORTS[part], stored?.[part]) ? stored[part] : 'manual'])),
  own: Object.fromEntries(Object.entries(stored?.own ?? {}).filter(([, how]) => Object.hasOwn(SORTS.cards, how))),
})

/** How the links of this collection are sorted. */
export const sortOf = (sort, listId) => sort.own?.[listId] ?? sort.cards

/**
 * The sort of the whole board. A new one for the links also counts for the collections in manual order;
 * a collection with another sort of its own keeps it.
 */
export const chooseSort = (sort, part, how) => ({
  ...sort,
  [part]: how,
  ...(part === 'cards' && { own: Object.fromEntries(Object.entries(sort.own).filter(([, own]) => own !== 'manual')) }),
})

/** The sort of one collection. how: null to follow the board again. */
export const chooseOwnSort = (sort, listId, how) => {
  const { [listId]: _, ...own } = sort.own
  return { ...sort, own: how ? { ...own, [listId]: how } : own }
}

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
    lists.every((l) => sortOf(sort, l.id) === 'manual') ? lists : lists.map((l) => ({ ...l, cards: sorted(l.cards, sortOf(sort, l.id), (c) => c.customTitle || c.title || c.url) })),
    sort.lists,
    (l) => l.title,
  )
