import { generateId, pageKey } from './helpers.js'

/* What the preview of an import shows, and what is saved from it. Pure. */

export const NEW = 'new'
const linksOf = (lists) => lists.flatMap((l) => l.cards)
export const countLinks = (lists) => linksOf(lists).length

/**
 * The boards in the files, as the preview starts. files: what readImportFile gave. target: the board to be replaced, or nothing.
 * An item: { id, name, lists, joined, isOn, to, off, folded }. to: NEW or the id of a board. off, folded: ids of collections.
 */
export function startItems(files, target) {
  const items = files.flatMap((file) => file.boards).map((board) => ({ ...board, id: generateId(), isOn: countLinks(board.lists) > 0, to: NEW, off: [], folded: [] }))
  if (!target) return items
  const chosen = items.find((item) => item.isOn && item.name === target.name) ?? items.find((item) => item.isOn)
  return items.map((item) => (item === chosen ? { ...item, to: target.id } : { ...item, isOn: false }))
}

/** The collections of an item, before anything is taken out. */
export const listsOf = (item, isJoined) => (isJoined && item.joined) || item.lists

/**
 * What would be saved now. boards: [{ board, lists }], every board as it is stored.
 * Gives, for each item: { item, target, lists, compared }, and `known`: the pages that are skipped, `duplicates`: how many links that are.
 * target: the entry of `boards` that is replaced, or undefined for a new board.
 */
export function planImport(items, boards, { isJoined, skips }) {
  const planned = items.map((item) => {
    const target = boards.find(({ board }) => board.id === item.to)
    const lists = item.isOn ? listsOf(item, isJoined).filter((l) => !item.off.includes(l.id)) : []
    return { item, target, lists, compared: lists.length && target ? compare(linksOf(target.lists), linksOf(lists)) : null }
  })
  // The boards as they will be: a link that goes away with a replaced board is not there any more.
  const replaced = new Map(planned.filter((p) => p.compared).map((p) => [p.target, p.lists]))
  const known = new Set(boards.flatMap((entry) => linksOf(replaced.get(entry) ?? entry.lists)).map((c) => pageKey(c.url)))
  const isKnown = (card) => known.has(pageKey(card.url))
  const isNew = (p) => p.item.isOn && !p.target
  const duplicates = planned.filter(isNew).reduce((n, p) => n + linksOf(p.lists).filter(isKnown).length, 0)
  if (!skips) return { planned, known, duplicates }
  const rest = (lists) => lists.map((l) => ({ ...l, cards: l.cards.filter((c) => !isKnown(c)) })).filter((l) => l.cards.length)
  return { planned: planned.map((p) => (isNew(p) ? { ...p, lists: rest(p.lists) } : p)), known, duplicates }
}

/** Two boards by the pages of their links: { both, added, removed }. A page that is saved twice counts twice. */
function compare(now, next) {
  const left = new Map()
  for (const { url } of next) left.set(pageKey(url), (left.get(pageKey(url)) ?? 0) + 1)
  const removed = now.filter(({ url }) => {
    const key = pageKey(url)
    if (!left.get(key)) return true
    left.set(key, left.get(key) - 1)
    return false
  })
  const both = now.length - removed.length
  return { both, added: next.length - both, removed }
}

/** A name that no board has yet: "Links", then "Links 2". */
export function freeName(wanted, used) {
  const name = wanted.trim() || 'Imported links'
  let free = name
  for (let n = 2; used.includes(free); n++) free = `${name} ${n}`
  return free
}
