/*
 * Every edit to a board, as a pure function of the current lists. They find
 * things by id instead of carrying a copy of the board, so they stay correct
 * when another tab or a Notion sync changed the board in the meantime.
 */
import { arrayMove } from '@dnd-kit/sortable'
import { collectionName } from './merge.js'

const mapList = (lists, listId, change) => lists.map((l) => (l.id === listId ? change(l) : l))
const insertAt = (items, index, item) => [...items.slice(0, index), item, ...items.slice(index)]
const hasCard = (lists, cardId) => lists.some((l) => l.cards.some((c) => c.id === cardId))

export const renameList = (listId, title) => (lists) => mapList(lists, listId, (l) => ({ ...l, title }))

/** color: a name from COLORS, or null for none */
export const colorList = (listId, color) => (lists) =>
  mapList(lists, listId, ({ color: _, ...l }) => (color ? { ...l, color } : l))

export const addCard = (listId, card) => (lists) =>
  hasCard(lists, card.id) ? lists : mapList(lists, listId, (l) => ({ ...l, cards: [...l.cards, card] }))

/** Another link is another website: its icon and details go. */
const editOne = (card, changes) => {
  if (!('url' in changes) || changes.url === card.url) return { ...card, ...changes }
  const { favIconUrl: _, site: __, ...rest } = card
  return { ...rest, ...changes }
}

export const editCard = (cardId, changes) => (lists) =>
  lists.map((l) => (l.cards.some((c) => c.id === cardId)
    ? { ...l, cards: l.cards.map((c) => (c.id === cardId ? editOne(c, changes) : c)) }
    : l))

/** A favourite has `starred: true`, any other card has nothing. */
export const starCard = (cardId, isStarred) => (lists) =>
  lists.map((l) => (l.cards.some((c) => c.id === cardId)
    ? { ...l, cards: l.cards.map(({ starred: _, ...c }, i) => (c.id !== cardId ? l.cards[i] : isStarred ? { ...c, starred: true } : c)) }
    : l))

/** The details arrive after the save. The link can be gone or changed by then. */
export const addSite = (cardId, url, site) => (lists) =>
  lists.some((l) => l.cards.some((c) => c.id === cardId && c.url === url)) ? editCard(cardId, { site })(lists) : lists

export const removeCard = (cardId) => (lists) =>
  lists.map((l) => (l.cards.some((c) => c.id === cardId) ? { ...l, cards: l.cards.filter((c) => c.id !== cardId) } : l))

export const removeList = (listId) => (lists) => lists.filter((l) => l.id !== listId)

/** Also the undo of removeList. A card that a sync brought back meanwhile is not added a second time. */
export const addList = (list, index = Infinity) => (lists) =>
  lists.some((l) => l.id === list.id)
    ? lists
    : insertAt(lists, index, { ...list, cards: list.cards.filter((c) => !hasCard(lists, c.id)) })

/** Undo of removeCard: only the card comes back, everything else stays as it is now. */
export const restoreCard = (list, card, index) => (lists) => {
  if (hasCard(lists, card.id)) return lists
  if (!lists.some((l) => l.id === list.id)) return [...lists, { ...list, cards: [card] }]
  return mapList(lists, list.id, (l) => ({ ...l, cards: insertAt(l.cards, index, card) }))
}

/** beforeId: the card it lands in front of, or null for the end. */
export const moveCard = (cardId, toListId, beforeId) => (lists) => {
  const card = lists.flatMap((l) => l.cards).find((c) => c.id === cardId)
  if (!card || !lists.some((l) => l.id === toListId)) return lists
  return mapList(removeCard(cardId)(lists), toListId, (l) => {
    const at = l.cards.findIndex((c) => c.id === beforeId)
    return { ...l, cards: insertAt(l.cards, at < 0 ? l.cards.length : at, card) }
  })
}

export const moveList = (listId, overListId) => (lists) => {
  const from = lists.findIndex((l) => l.id === listId)
  const to = lists.findIndex((l) => l.id === overListId)
  return from < 0 || to < 0 || from === to ? lists : arrayMove(lists, from, to)
}

/** beforeId: the collection it lands in front of, or null for the end. */
export const insertList = (list, beforeId) => (lists) => {
  const at = lists.findIndex((l) => l.id === beforeId)
  return addList(list, at < 0 ? lists.length : at)(lists)
}

export const moveListToEdge = (listId, edge) => (lists) => {
  const list = lists.find((l) => l.id === listId)
  if (!list) return lists
  const rest = removeList(listId)(lists)
  return edge === 'top' ? [list, ...rest] : [...rest, list]
}

/** Collections in the order of these names, without regard to case. The others follow, in the order they have. */
export const orderByNames = (names) => (lists) => {
  const place = new Map(names.map((name, i) => [collectionName(name).toLowerCase(), i]))
  const of = (l) => place.get(collectionName(l.title).toLowerCase()) ?? Infinity
  return lists.toSorted((a, b) => (of(a) === of(b) ? 0 : of(a) - of(b)))
}

/** Undo of a move. Only the order: collections that are not in `ids` keep their place. */
export const orderLists = (ids) => (lists) => {
  const known = ids.map((id) => lists.find((l) => l.id === id)).filter(Boolean)
  return lists.map((l) => (ids.includes(l.id) ? known.shift() : l))
}
