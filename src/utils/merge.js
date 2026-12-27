/*
 * The rules of the two-way sync, without any network or storage.
 *
 * One Card is one Notion row. `base` is what Notion held after the last sync,
 * keyed by card id: { page, name, url, desc, coll, order }. Comparing the board
 * and the rows with it tells who changed what since:
 *   - merge() brings Notion's changes into the board,
 *   - diff() lists what has to be sent to Notion.
 * There is no queue of unsent edits: whatever differs from the base is unsent.
 */
import { generateId } from './helpers.js'

const MAX_NAME = 2000
const MAX_URL = 2000
const MAX_DESC = 50_000
const FIELDS = ['name', 'url', 'desc']
const UNSORTED = 'Unsorted'
/** Never ends in half an emoji, which is not valid text. */
const cut = (text, max) => text.slice(0, max).replace(/[\uD800-\uDBFF]$/, '').toWellFormed()

/** A collection title the way a Notion select option can hold it: no commas, at most 100 characters. */
export const collectionName = (title) =>
  cut((title ?? '').replace(/,/g, ' ').replace(/\s+/g, ' ').trim(), 100).trim() || 'Untitled'
/** Notion's options ignore case, so two titles that differ only by case are one collection. */
const collKey = (title) => collectionName(title).toLowerCase()

/** The card as Notion would hold it. A link that is too long, or that another computer would refuse, is left empty there. */
export function toRow(card, title) {
  const url = card.url ?? ''
  return {
    name: cut(card.customTitle || card.title || url, MAX_NAME),
    url: url.length > MAX_URL || !usableUrl(url) ? '' : url,
    desc: cut(card.customDescription ?? '', MAX_DESC),
    coll: collectionName(title),
  }
}

/** A link typed in Notion: "example.com" is accepted, anything that could run code is not. '' if unusable. */
export function usableUrl(raw) {
  const text = (raw ?? '').trim()
  if (!text || /^(javascript|data|vbscript|blob|view-source|filesystem):/i.test(text)) return ''
  // "localhost:3000" is a bare address, though it would parse as a protocol called "localhost:".
  const url = /^([a-z][a-z0-9+.-]*:(?!\d)|tel:)/i.test(text) ? text : `https://${text.replace(/^\/\//, '')}`
  try {
    new URL(url)
    return url
  } catch {
    return ''
  }
}

/** A row the way its card shows it: that Notion holds no name, or a bare address, is not an edit made here. */
const canon = (row) => {
  const url = usableUrl(row.url)
  return { name: row.name || url, url: url || row.url, desc: row.desc }
}

/**
 * lists: the board. base: { [cardId]: row }. rows: every row Notion has now.
 * options: collection names in the order of the Notion column, for new collections.
 * pending: { [cardId]: row } sent as new rows, but perhaps cut off before the answer came. Null on the first sync of a connection.
 */
export function merge(lists, base, rows, options = [], pending = null) {
  const board = lists.map((l) => ({ ...l, cards: [...l.cards] }))
  const byPage = new Map(rows.map((r) => [r.page, r]))
  const old = { ...base }
  const next = {}
  const where = new Map() // card id → its list
  for (const l of board) for (const c of l.cards) where.set(c.id, l)
  const cardOf = (id) => where.get(id)?.cards.find((c) => c.id === id)

  /* 1. Cards and rows that do not know each other yet, but are the same link in
   * the same collection, become one: on the first sync and after an Import. */
  const known = new Set(Object.values(old).map((b) => b.page))
  const free = new Map()
  // A link that Notion does not hold (none, or too long) is known by its name.
  const sameLink = (row) => `${collKey(row.coll || UNSORTED)}\n${usableUrl(row.url) || `name ${row.name}`}`
  // Rows we made without hearing back. What was sent is the base: an edit, a move or a deletion made here since is a change.
  for (const [id, sent] of Object.entries(pending ?? {})) {
    const row = !old[id] && rows.find((r) => !known.has(r.page) && r.name === sent.name && r.desc === sent.desc && sameLink(r) === sameLink(sent))
    if (!row) continue
    old[id] = { ...sent, page: row.page }
    known.add(row.page)
  }
  // The row is gone, but another computer made the link again with its own edit: go on with that row, unless both changed one field.
  for (const [id, b] of Object.entries(old)) {
    const card = cardOf(id)
    if (!card || byPage.has(b.page)) continue
    const mine = toRow(card, where.get(id).title)
    const row = rows.find((r) => !known.has(r.page) && sameLink(r) === sameLink(b)
      && FIELDS.every((f) => r[f] === b[f] || mine[f] === b[f] || r[f] === mine[f]))
    if (!row) continue
    old[id] = { ...b, page: row.page }
    known.add(row.page)
  }
  const offer = (row, strict, take) => {
    const key = sameLink(row)
    free.set(key, [...(free.get(key) ?? []), { ...row, strict, take }])
  }
  for (const r of rows) {
    if (known.has(r.page)) continue
    // After the first sync it may be another computer's: with another name or note both stay.
    offer(r, !!pending, (card, title) => {
      // Notion wins where the two differ, but an empty cell never clears anything here.
      const mine = toRow(card, title)
      known.add(r.page)
      return { ...r, ...Object.fromEntries(FIELDS.map((f) => [f, r[f] ? mine[f] : r[f]])), order: null }
    })
  }
  for (const [id, b] of Object.entries(old)) {
    if (where.has(id) || !byPage.has(b.page)) continue
    offer(b, false, () => { delete old[id]; return b })
  }
  // The same link can be there twice: first those with the same name and note, then the rest.
  for (const exact of [true, false]) {
    for (const l of board) {
      for (const c of l.cards) {
        if (old[c.id]) continue
        const row = toRow(c, l.title)
        const same = free.get(sameLink(row)) ?? []
        const at = same.findIndex((o) => (o.name === row.name && (!o.desc || !row.desc || o.desc === row.desc)) || (!exact && !o.strict))
        if (at >= 0) old[c.id] = same.splice(at, 1)[0].take(c, l.title)
      }
    }
  }

  /* 2. A whole collection that got one new name in Notion was renamed there. */
  for (const l of board) {
    const now = l.cards.map((c) => old[c.id] && collKey(old[c.id].coll) === collKey(l.title) && byPage.get(old[c.id].page)?.coll)
    if (!now.length || !now[0] || collKey(now[0]) === collKey(l.title)) continue
    if (now.some((n) => n !== now[0]) || board.some((x) => collKey(x.title) === collKey(now[0]))) continue
    l.title = now[0]
    for (const c of l.cards) old[c.id] = { ...old[c.id], coll: now[0] }
  }

  /* 3. Links both sides know. An edit always beats a deletion. */
  const place = [] // { card, row }: to be put where Notion says
  const taken = new Set() // lists that lost a card to a change in Notion
  const takeOut = (id) => {
    const l = where.get(id)
    if (!l) return
    l.cards = l.cards.filter((c) => c.id !== id)
    where.delete(id)
    taken.add(l)
  }
  for (const [id, b] of Object.entries(old)) {
    const row = byPage.get(b.page)
    const card = cardOf(id)
    if (!card) {
      if (!row) continue
      next[id] = row
      const url = usableUrl(row.url)
      // An emptied name, link or collection does not count.
      const edited = FIELDS.some((f) => (row[f] || f === 'desc') && canon(row)[f] !== canon(b)[f]) || (row.coll && collKey(row.coll) !== collKey(b.coll))
      if (edited && url) place.push({ row, card: newCard(id, row, url) })
      continue
    }
    const list = where.get(id)
    const mine = toRow(card, list.title)
    const moved = collKey(mine.coll) !== collKey(b.coll)
    const untouched = (f) => mine[f] === b[f] || mine[f] === canon(b)[f]
    if (!row) {
      if (!moved && FIELDS.every(untouched)) takeOut(id)
      continue // changed here since: it gets a new row
    }
    next[id] = row
    // Both changed the same field: the change made here wins. An emptied name or link is filled in again.
    const theirs = (f) => row[f] !== b[f] && untouched(f)
    const changes = {}
    if (row.name && theirs('name')) changes.customTitle = row.name
    if (theirs('url') && usableUrl(row.url)) changes.url = usableUrl(row.url)
    if (theirs('desc')) changes.customDescription = row.desc
    const updated = Object.keys(changes).length ? { ...card, ...changes } : card
    if (changes.url) {
      delete updated.favIconUrl
      delete updated.site
    }
    if (updated !== card) list.cards = list.cards.map((c) => (c.id === id ? updated : c))

    const movedThere = row.coll && !moved && collKey(row.coll) !== collKey(b.coll)
    const reordered = !moved && row.order !== null && row.order !== b.order
    if (movedThere) takeOut(id)
    else if (reordered) list.cards = list.cards.filter((c) => c.id !== id)
    if (movedThere || reordered) place.push({ card: updated, row, list: movedThere ? null : list })
  }

  /* 4. Rows made in Notion. One without a usable link is left alone. */
  for (const r of rows) {
    const url = usableUrl(r.url)
    if (known.has(r.page) || !url) continue
    const id = generateId()
    next[id] = r
    place.push({ row: r, card: newCard(id, r, url) })
  }

  /* 5. Put them where Notion says; new collections go to the end, in Notion's order. */
  const titleOf = (p) => p.row.coll || UNSORTED
  const find = (title) => board.find((l) => collKey(l.title) === collKey(title))
  const rank = (title) => { const i = options.findIndex((o) => collKey(o) === collKey(title)); return i < 0 ? Infinity : i }
  const missing = place.filter((p) => !p.list && !find(titleOf(p))).map(titleOf)
  for (const title of missing.sort((a, b) => (rank(a) === rank(b) ? 0 : rank(a) - rank(b)))) {
    if (!find(title)) board.push({ id: generateId(), title, cards: [] })
  }
  const orderOf = (p) => p.row.order ?? Infinity
  place.sort((a, b) => (orderOf(a) === orderOf(b) ? 0 : orderOf(a) - orderOf(b)))
  for (const p of place) {
    const list = p.list ?? find(titleOf(p))
    const at = list.cards.findIndex((c) => (next[c.id]?.order ?? -Infinity) > orderOf(p))
    list.cards.splice(at < 0 ? list.cards.length : at, 0, p.card)
  }

  /* 6. A collection exists in Notion only through its links. */
  const result = board.filter((l) => l.cards.length || !taken.has(l))
  return { lists: JSON.stringify(result) === JSON.stringify(lists) ? lists : result, rows: next }
}

const newCard = (id, row, url) => ({
  id,
  title: row.name || url,
  url,
  customTitle: row.name || url,
  customDescription: row.desc,
})

/** What Notion lacks: { create: [{ id, row }], update: [{ id, page, changes }], trash: [{ id, page }] } */
export function diff(lists, base) {
  const create = []
  const update = []
  const here = new Set()
  for (const l of lists) {
    const orders = assignOrders(l.cards.map((c) => {
      const b = base[c.id]
      return b && collKey(b.coll) === collKey(l.title) ? b.order : null
    }))
    l.cards.forEach((card, i) => {
      here.add(card.id)
      const b = base[card.id]
      const row = { ...toRow(card, l.title), order: orders[i] }
      if (!b) return create.push({ id: card.id, row })
      const changes = {}
      for (const f of [...FIELDS, 'order']) if (row[f] !== b[f]) changes[f] = row[f]
      // Notion keeps the old link: an empty one would be filled in again by another computer, and come back here.
      if (card.url && !row.url) delete changes.url
      if (!b.coll || collKey(row.coll) !== collKey(b.coll)) changes.coll = row.coll
      if (Object.keys(changes).length) update.push({ id: card.id, page: b.page, changes })
    })
  }
  const trash = Object.entries(base).filter(([id]) => !here.has(id)).map(([id, b]) => ({ id, page: b.page }))
  return { create, update, trash }
}

/** Numbers that put the cards in this order, keeping as many of the present ones as possible: moving one card changes one row. */
export function assignOrders(orders) {
  // Longest increasing run of the present numbers.
  const best = []
  let end = -1
  orders.forEach((o, i) => {
    if (o === null) return
    best[i] = { length: 1, from: -1 }
    for (let j = 0; j < i; j++) {
      if (best[j] && orders[j] < o && best[j].length + 1 > best[i].length) best[i] = { length: best[j].length + 1, from: j }
    }
    if (end < 0 || best[i].length > best[end].length) end = i
  })
  const keep = new Set()
  for (let i = end; i >= 0; i = best[i].from) keep.add(i)

  const result = orders.map((o, i) => (keep.has(i) ? o : null))
  for (let i = 0; i < result.length; i++) {
    if (result[i] !== null) continue
    let stop = i
    while (stop < result.length && result[stop] === null) stop++
    const count = stop - i
    const after = stop < result.length ? result[stop] : null
    const before = i > 0 ? result[i - 1] : after === null ? 0 : after - count - 1
    const step = after === null ? 1 : (after - before) / (count + 1)
    if (step < 1e-6) return orders.map((_, n) => n + 1) // no room left between two numbers
    for (let n = 0; n < count; n++) result[i + n] = before + step * (n + 1)
    i = stop
  }
  return result
}
