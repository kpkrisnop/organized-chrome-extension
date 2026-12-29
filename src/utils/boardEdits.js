/*
 * Every edit to a board, as a pure function of the current lists. They find
 * things by id instead of carrying a copy of the board, so they stay correct
 * when another tab or a Notion sync changed the board in the meantime.
 */
import { arrayMove } from '@dnd-kit/sortable'
import { collectionName } from './merge.js'

const mapList = (lists, listId, change) => lists.map((l) => (l.id === listId ? change(l) : l))
const insertAt = (items, index, item) => [...items.slice(0, index), item, ...items.slice(index)]
/** Where an undo puts a link: its collection, or the one that has this name now, because a sync made it again. */
const homeOf = (lists, list) =>
  lists.find((l) => l.id === list.id) ?? lists.find((l) => collectionName(l.title).toLowerCase() === collectionName(list.title).toLowerCase())
const hasCard = (lists, cardId) => lists.some((l) => l.cards.some((c) => c.id === cardId))

export const renameList = (listId, title) => (lists) => mapList(lists, listId, (l) => ({ ...l, title }))

/** color: a name from COLORS, or null for none */
export const colorList = (listId, color) => (lists) =>
  mapList(lists, listId, ({ color: _, ...l }) => (color ? { ...l, color } : l))

/** place: 'bottom', 'top', or the id of the card it lands in front of. One that is gone is the bottom. */
export const addCard = (listId, card, place = 'bottom') => (lists) =>
  hasCard(lists, card.id) ? lists : mapList(lists, listId, (l) => {
    const at = place === 'top' ? 0 : l.cards.findIndex((c) => c.id === place)
    return { ...l, cards: insertAt(l.cards, at < 0 ? l.cards.length : at, card) }
  })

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

/** The title of the page arrives after the save. from: the name it got instead; one that was typed meanwhile stays. */
export const nameCard = (cardId, url, from, title) => (lists) =>
  lists.some((l) => l.cards.some((c) => c.id === cardId && c.url === url && c.customTitle === from)) ? editCard(cardId, { title, customTitle: title })(lists) : lists

/** The details arrive after the save. The link can be gone or changed by then. */
export const addSite = (cardId, url, site) => (lists) =>
  lists.some((l) => l.cards.some((c) => c.id === cardId && c.url === url)) ? editCard(cardId, { site })(lists) : lists

export const removeCard = (cardId) => (lists) =>
  lists.map((l) => (l.cards.some((c) => c.id === cardId) ? { ...l, cards: l.cards.filter((c) => c.id !== cardId) } : l))

export const removeList = (listId) => (lists) => lists.filter((l) => l.id !== listId)

/** A card that is on the board already is not added a second time. */
export const addList = (list, index = Infinity) => (lists) =>
  lists.some((l) => l.id === list.id)
    ? lists
    : insertAt(lists, index, { ...list, cards: list.cards.filter((c) => !hasCard(lists, c.id)) })

/**
 * Undo of removeList. ids: the collections there were before it. When a sync made the collection again meanwhile, under the
 * same name, the links go in there: Notion sees two collections with one name as one. One that was there before stays apart.
 */
export const restoreList = (list, index, ids) => (lists) => {
  const again = lists.find((l) => !ids.includes(l.id) && collectionName(l.title).toLowerCase() === collectionName(list.title).toLowerCase())
  if (!again || lists.some((l) => l.id === list.id)) return addList(list, index)(lists)
  const cards = list.cards.filter((c) => !hasCard(lists, c.id))
  return mapList(lists, again.id, (l) => ({ ...list, ...l, cards: [...cards, ...l.cards] }))
}

/** Undo of removeCard: only the card comes back, everything else stays as it is now. */
export const restoreCard = (list, card, index) => (lists) => {
  if (hasCard(lists, card.id)) return lists
  const home = homeOf(lists, list)
  if (!home) return [...lists, { ...list, cards: [card] }]
  return mapList(lists, home.id, (l) => ({ ...l, cards: insertAt(l.cards, index, card) }))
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

/* Several links at once: one edit, and one Undo. */
export const removeCards = (ids) => (lists) =>
  lists.map((l) => (l.cards.some((c) => ids.includes(c.id)) ? { ...l, cards: l.cards.filter((c) => !ids.includes(c.id)) } : l))

/** To the end of a collection, in the order of the board. Those that are in it already keep their place. */
export const moveCards = (ids, toListId) => (lists) => {
  if (!lists.some((l) => l.id === toListId)) return lists
  const cards = lists.filter((l) => l.id !== toListId).flatMap((l) => l.cards).filter((c) => ids.includes(c.id))
  return mapList(removeCards(cards.map((c) => c.id))(lists), toListId, (l) => ({ ...l, cards: [...l.cards, ...cards] }))
}

/** Where these links are now, for the Undo: { card, list, before }, with the ids of the links in front of it, the nearest first. */
export const placesOf = (lists, ids) => lists.flatMap((list) =>
  list.cards.flatMap((card, i) => (ids.includes(card.id) ? [{ card, list, before: list.cards.slice(0, i).map((c) => c.id).reverse() }] : [])))

/** Behind the nearest link that is still in front of it. A collection that is gone comes back with only these links. */
const putAt = (lists, { list, before }, card) => {
  const home = homeOf(lists, list)
  if (!home) return [...lists, { ...list, cards: [card] }]
  return mapList(lists, home.id, (l) => {
    const front = before.find((id) => l.cards.some((c) => c.id === id))
    return { ...l, cards: insertAt(l.cards, l.cards.findIndex((c) => c.id === front) + 1, card) }
  })
}

/** Undo of removeCards. A link that a sync brought back meanwhile is left alone. */
export const restoreCards = (places) => (lists) =>
  places.reduce((now, place) => (hasCard(now, place.card.id) ? now : putAt(now, place, place.card)), lists)

/** Undo of moveCards. The links go back as they are now. One that was deleted or moved on meanwhile is left alone. */
export const moveCardsBack = (places, toListId) => (lists) => {
  const now = new Map(lists.find((l) => l.id === toListId)?.cards.map((c) => [c.id, c]))
  const left = places.filter((p) => now.has(p.card.id))
  return left.reduce((all, place) => putAt(all, place, now.get(place.card.id)), removeCards(left.map((p) => p.card.id))(lists))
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

/** Only the order: what is not in `ids` keeps its place. */
const inOrder = (items, ids) => {
  const known = ids.map((id) => items.find((item) => item.id === id)).filter(Boolean)
  return items.map((item) => (ids.includes(item.id) ? known.shift() : item))
}

/** The collections in this order, also as the undo of a move. */
export const orderLists = (ids) => (lists) => inOrder(lists, ids)

/** The links of one collection in this order. */
export const orderCards = (listId, ids) => (lists) => mapList(lists, listId, (l) => ({ ...l, cards: inOrder(l.cards, ids) }))
