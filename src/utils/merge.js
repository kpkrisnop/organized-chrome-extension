/*
 * The rules of the two-way sync, without any network or storage.
 *
 * One Card is one Notion row. `base` is what Notion held after the last sync,
 * keyed by card id: { page, name, url, desc, coll, order, collOrder } and DETAILS. Comparing the board
 * and the rows with it tells who changed what since:
 *   - merge() brings Notion's changes into the board,
 *   - diff() lists what has to be sent to Notion.
 * There is no queue of unsent edits: whatever differs from the base is unsent.
 */
import { cleanSite, generateId, keepAdded } from './helpers.js'

const MAX_NAME = 2000
const MAX_URL = 2000
const MAX_DESC = 50_000
const FIELDS = ['name', 'url', 'desc']
const SITE_FIELDS = ['image', 'site', 'siteDesc', 'author', 'published']
/** What a link knows about its website, when it was added, and its star. A row has only those its database has a usable column for. */
export const DETAILS = [...SITE_FIELDS, 'added', 'starred']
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

/** To the minute: Notion does not promise more. */
const minute = (date) => { const time = Date.parse(date); return time ? new Date(Math.floor(time / 60_000) * 60_000).toISOString() : '' }
const details = (site, added, starred) => ({
  image: site?.image?.length <= MAX_URL ? site.image : '',
  site: cut(site?.name ?? '', MAX_NAME),
  siteDesc: cut(site?.description ?? '', MAX_NAME),
  author: cut(site?.author ?? '', MAX_NAME),
  published: site?.published ?? '',
  added: minute(added),
  starred: starred === true,
})
const siteOfRow = (row) => cleanSite({ image: row.image, name: row.site, description: row.siteDesc, author: row.author, published: row.published })
/** Both sides through the same cleaning, so that what does not count on a card is not a difference either. */
const detailsOfRow = (row) => details(siteOfRow(row), row.added, row.starred)
const detailsOfCard = (card) => details(cleanSite(card.site), keepAdded(card).added, card.starred)
const withoutDetails = (row) => Object.fromEntries(Object.entries(row).filter(([f]) => !DETAILS.includes(f)))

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
 * colls: { [collection]: number }, the order of the collections after the last sync. Null without a column for it.
 * Returns { lists, rows, colls }.
 */
export function merge(lists, base, rows, options = [], pending = null, colls = null) {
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
  // Such a row can have been edited in Notion before we saw it. It is ours when its name, note or collection differs,
  // and it was added in the same minute at the same place. Only when no other row or link fits as well: two links are
  // never made one. The address must be the same: another one can be another computer's link, and ours would be gone.
  const lost = Object.entries(pending ?? {}).filter(([id, sent]) => !old[id] && sent.added)
  const isEdited = (r, sent) => !known.has(r.page) && r.added === sent.added && r.order === sent.order && usableUrl(r.url) === usableUrl(sent.url)
    && [r.name === sent.name, r.desc === sent.desc, collKey(r.coll || UNSORTED) === collKey(sent.coll)].filter(Boolean).length === 2
  const pairs = lost.flatMap(([id, sent]) => rows.filter((r) => isEdited(r, sent)).map((row) => ({ id, sent, row })))
  for (const { id, sent, row } of pairs) {
    if (pairs.filter((p) => p.id === id || p.row === row).length > 1) continue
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
      return { ...withoutDetails(r), ...Object.fromEntries(FIELDS.map((f) => [f, r[f] ? mine[f] : r[f]])), order: null }
    })
  }
  for (const [id, b] of Object.entries(old)) {
    if (where.has(id) || !byPage.has(b.page)) continue
    // An imported card: the details in the file are restored, and Notion fills in those the file lacks.
    offer(b, false, (card) => {
      delete old[id]
      const inFile = { ...detailsOfCard(card), added: card.added }
      return Object.fromEntries(Object.entries(b).filter(([f]) => !DETAILS.includes(f) || inFile[f]))
    })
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
  const made = new Set() // names that are new here, or on another collection than before
  for (const l of board) {
    const now = l.cards.map((c) => old[c.id] && collKey(old[c.id].coll) === collKey(l.title) && byPage.get(old[c.id].page)?.coll)
    if (!now.length || !now[0] || collKey(now[0]) === collKey(l.title)) continue
    if (now.some((n) => n !== now[0]) || board.some((x) => collKey(x.title) === collKey(now[0]))) continue
    l.title = now[0]
    made.add(collKey(now[0])) // the name can be one that stood elsewhere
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
      if (!edited || !url) continue
      const back = newCard(id, row, url)
      // Another link typed in Notion, and the details in the row are still about the old one.
      const [now, then] = [detailsOfRow(row), detailsOfRow(b)]
      if (url !== usableUrl(b.url) && SITE_FIELDS.every((f) => now[f] === then[f])) delete back.site
      place.push({ row, card: back })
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
    // Details that the base does not know yet: a new column, or a first sync. Then an empty cell is filled in, and any other is kept.
    const [now, then, here] = [detailsOfRow(row), detailsOfRow(b), detailsOfCard(card)]
    // The link was changed here: what the row says about the website is about the old one.
    const isOldSite = !untouched('url') && usableUrl(row.url) !== mine.url
    const news = DETAILS.filter((f) => f in row && !(isOldSite && SITE_FIELDS.includes(f)) && now[f] !== here[f] && (b[f] === undefined ? now[f] : now[f] !== then[f] && here[f] === then[f]))
    if (news.includes('added') && now.added) changes.added = now.added
    const updated = Object.keys(changes).length || news.length ? { ...card, ...changes } : card
    if (news.includes('starred')) {
      if (now.starred) updated.starred = true
      else delete updated.starred
    }
    if (changes.url) {
      delete updated.favIconUrl
      delete updated.site
    }
    // Another link is another website: its details come along, or they are still on their way.
    const site = changes.url
      ? SITE_FIELDS.some((f) => f in row && now[f] !== then[f]) && siteOfRow(row)
      : news.some((f) => SITE_FIELDS.includes(f)) && siteOfRow({ ...here, ...Object.fromEntries(news.map((f) => [f, now[f]])) })
    if (site) updated.site = site
    else if (site === undefined) delete updated.site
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
    if (find(title)) continue
    made.add(collKey(title))
    board.push({ id: generateId(), title, cards: [] })
  }
  const orderOf = (p) => p.row.order ?? Infinity
  place.sort((a, b) => (orderOf(a) === orderOf(b) ? 0 : orderOf(a) - orderOf(b)))
  for (const p of place) {
    const list = p.list ?? find(titleOf(p))
    const at = list.cards.findIndex((c) => (next[c.id]?.order ?? -Infinity) > orderOf(p))
    list.cards.splice(at < 0 ? list.cards.length : at, 0, p.card)
  }

  /* 6. A collection exists in Notion only through its links. */
  const kept = board.filter((l) => l.cards.length || !taken.has(l))

  /* 7. The order of the collections. The number is on every row of a collection; a move there wins. */
  const { lists: result, colls: numbers } = colls ? orderCollections(kept, base, rows, colls, made) : { lists: kept, colls: null }
  return { lists: JSON.stringify(result) === JSON.stringify(lists) ? lists : result, rows: next, colls: numbers }
}

/** made: the collections that are new here or got their name in Notion, by collKey. */
function orderCollections(lists, base, rows, colls, made) {
  const before = new Map(Object.values(base).map((b) => [b.page, b]))
  const told = new Map() // collection → the numbers that are news, with how often they are there
  const numbered = rows.filter((r) => typeof r.collOrder === 'number' && r.coll)
  const stayed = (r) => { const b = before.get(r.page); return !!b?.coll && collKey(b.coll) === collKey(r.coll) }
  // Collections that had rows at the last sync, and now have only others. Without rows then, Notion never held the number we remember.
  const replaced = new Set(Object.values(base).filter((b) => b.coll && typeof b.collOrder === 'number').map((b) => collKey(b.coll)))
  for (const r of rows) if (r.coll && stayed(r)) replaced.delete(collKey(r.coll))
  for (const r of numbered) {
    const key = collKey(r.coll)
    const b = before.get(r.page)
    const changed = typeof b?.collOrder === 'number' && r.collOrder !== b.collOrder
    // A row moved by hand in Notion still has the number of its old collection, so a row that came tells nothing
    // by itself. When no other rows are left it does, if its number was written since and is on no other collection.
    const isNews = !Object.hasOwn(colls, key) || (stayed(r) ? changed
      : replaced.has(key) && (!b || changed) && !numbered.some((x) => x.collOrder === r.collOrder && collKey(x.coll) !== key))
    if (!isNews) continue
    const numbers = told.get(key) ?? new Map()
    told.set(key, numbers.set(r.collOrder, (numbers.get(r.collOrder) ?? 0) + 1))
  }
  const numbers = {}
  const moved = new Map() // list → its new number
  for (const l of lists) {
    const key = collKey(l.title)
    if (Object.hasOwn(numbers, key)) continue // a second one with this name stays where it is
    const news = [...(told.get(key) ?? [])].sort((a, b) => b[1] - a[1])[0]?.[0]
    const number = news ?? colls[key]
    if (number === undefined) continue
    numbers[key] = number
    if (number !== colls[key] || made.has(key)) moved.set(l, number)
  }
  const result = lists.filter((l) => !moved.has(l))
  // A collection that was moved here has an old number until the move is sent. For the comparison it gets one that fits its place.
  const fitting = assignOrders(result.map((l) => numbers[collKey(l.title)] ?? null), result.map((l) => l.cards.length || 0.5))
  const shown = new Map(result.map((l, i) => [l, numbers[collKey(l.title)] === undefined ? undefined : fitting[i]]))
  for (const [l, number] of [...moved].sort((a, b) => a[1] - b[1])) {
    const numberOf = (x) => shown.get(x)
    shown.set(l, number)
    const next = result.findIndex((x) => numberOf(x) > number)
    result.splice(next < 0 ? result.findLastIndex((x) => numberOf(x) !== undefined) + 1 : next, 0, l)
  }
  return { lists: result, colls: numbers }
}

const newCard = (id, row, url) => {
  const site = siteOfRow(row)
  const added = minute(row.added) || row.created
  return {
    id,
    title: row.name || url,
    url,
    customTitle: row.name || url,
    customDescription: row.desc,
    ...(site && { site }),
    ...(added && { added }),
    ...(row.starred === true && { starred: true }),
  }
}

/**
 * What Notion lacks: { create: [{ id, row }], update: [{ id, page, changes }], trash: [{ id, page }] }, and
 * colls: the number of each collection, to remember. columns: which of DETAILS the database can hold.
 */
export function diff(lists, base, { columns = [], colls = null } = {}) {
  const places = new Map(lists.map((l) => [collKey(l.title), 0])) // two collections with one name are one in Notion
  if (colls) {
    const keys = [...places.keys()]
    const sizes = keys.map((key) => lists.reduce((n, l) => n + (collKey(l.title) === key ? l.cards.length : 0), 0) || 0.5)
    assignOrders(keys.map((key) => colls[key] ?? null), sizes).forEach((number, i) => places.set(keys[i], number))
  }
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
      const known = detailsOfCard(card)
      const row = {
        ...toRow(card, l.title), order: orders[i],
        ...(colls && { collOrder: places.get(collKey(l.title)) }), ...Object.fromEntries(columns.map((f) => [f, known[f]])),
      }
      if (!b) return create.push({ id: card.id, row })
      const changes = {}
      for (const f of [...FIELDS, 'order']) if (row[f] !== b[f]) changes[f] = row[f]
      // Notion keeps the old link: an empty one would be filled in again by another computer, and come back here.
      if (card.url && !row.url) delete changes.url
      const there = detailsOfRow(b)
      for (const f of columns) if (row[f] !== there[f]) changes[f] = row[f]
      if (colls && row.collOrder !== b.collOrder) changes.collOrder = row.collOrder
      if (!b.coll || collKey(row.coll) !== collKey(b.coll)) changes.coll = row.coll
      if (Object.keys(changes).length) update.push({ id: card.id, page: b.page, changes })
    })
  }
  const trash = Object.entries(base).filter(([id]) => !here.has(id)).map(([id, b]) => ({ id, page: b.page }))
  return { create, update, trash, colls: colls && Object.fromEntries(places) }
}

/** Numbers that put the cards in this order, keeping as many of the present ones as possible: moving one card changes one row. sizes: how many rows each number is on. */
export function assignOrders(orders, sizes = orders.map(() => 1)) {
  // The increasing run of the present numbers that is on the most rows.
  const best = []
  let end = -1
  orders.forEach((o, i) => {
    if (o === null) return
    best[i] = { length: sizes[i], from: -1 }
    for (let j = 0; j < i; j++) {
      if (best[j] && orders[j] < o && best[j].length + sizes[i] > best[i].length) best[i] = { length: best[j].length + sizes[i], from: j }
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
