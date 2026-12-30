/*
 * Search in the text of saved pages. Pure, and exact: nothing that has the words is left out, and nothing is guessed.
 * A page here is { text, low, why, sharedAt }: low is what is searched, and a position in it is a position in text.
 * From sharedAt on come the lines that other pages of the website have too. A word found only there counts, but comes last.
 */
import { foldAll, queryWords } from './fuzzy.js'

const SHARED_BY = 3 // pages of one website with the same line: a menu, a cookie notice
const SHORT_LINE = 200
const MOST_PLACES = 30 // of one word in one page. Only the order of the results depends on it
const NEAR = 300
const GOOD = 80 // for each word: whole words within some 50 letters. It cannot get much better, so the rest is not tried
const BEFORE = 60
const PASSAGE = 220

/** Prepares the pages of one website. records: [{ text, why }], as they are stored. The stored text stays whole. */
export function prepareSite(records) {
  const all = records.map(({ text = '' }) => text.split('\n'))
  const count = new Map()
  if (records.length >= SHARED_BY) for (const lines of all) for (const line of new Set(lines)) if (line.length < SHORT_LINE) count.set(line, (count.get(line) ?? 0) + 1)
  const isShared = (line) => count.get(line) >= SHARED_BY
  return records.map(({ why, from }, i) => {
    const own = tidy(all[i].filter((line) => !isShared(line)).join('\n'))
    const shared = tidy([...new Set(all[i].filter(isShared))].join('\n'))
    const text = shared ? `${own}\n${shared}` : own
    return { text, low: foldAll(text), why, from, sharedAt: shared ? own.length : Infinity }
  })
}

/** One way to write what looks the same: signs, ligatures, and Thai vowels. Thai pages often have invisible spaces between words. */
export const tidy = (text) => text
  .replace(/[\u00ad\u200b\u200c\u2060\ufeff]/g, '')
  .replace(/[\u2018\u2019\u02bc]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2010-\u2015]/g, '-')
  .normalize('NFKC')
  .replace(/\u0e4d([\u0e48-\u0e4b]?)\u0e32/g, '$1\u0e33').replace(/\u0e40\u0e40/g, '\u0e41')

const wordsOf = (query) => [...new Set(queryWords(tidy(query)))]

// Thai and Chinese have no spaces, so there every place can be a whole word.
function isLetter(text, at) {
  const code = text.charCodeAt(at) // NaN outside the text
  if (code < 128) return (code > 96 && code < 123) || (code > 47 && code < 58) // the text is in small letters. This runs very often
  return code >= 128 && !(code >= 0x0e00 && code < 0x0e80) && /[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}\p{N}]/u.test(text[at])
}

/** Where a word is: [{ at, weight }], 3 for a whole word, 2 for the start of one, 1 for inside. */
function places(low, word, sharedAt) {
  const found = []
  const startsOpen = !isLetter(word, 0)
  const endsOpen = !isLetter(word, word.length - 1)
  for (let at = low.indexOf(word); at >= 0 && found.length < MOST_PLACES; at = low.indexOf(word, at + word.length)) {
    const starts = startsOpen || !isLetter(low, at - 1)
    const ends = endsOpen || !isLetter(low, at + word.length)
    found.push({ at, weight: at > sharedAt ? 0 : starts ? (ends ? 3 : 2) : 1 })
  }
  return found
}

/** The place where most of the words stand close together, and how good it is. */
function bestPlace(all) {
  const rarest = all.reduce((a, b) => (b.length < a.length ? b : a))
  let best = { score: -Infinity }
  for (const { at } of rarest) {
    let score = 0
    for (const some of all) {
      let nearest = -Infinity
      for (const place of some) {
        const worth = place.weight * 30 - Math.min(NEAR, Math.abs(place.at - at)) / 5
        if (worth > nearest) nearest = worth
      }
      score += nearest
    }
    if (score > best.score) best = { at, score }
    if (score >= GOOD * all.length) break
  }
  return { at: best.at, score: best.score / all.length }
}

/**
 * items: [{ card, page }], card the folded text of the card, page a prepared page or undefined.
 * Returns [{ item, at, score }] for those that have every word, at least one of them only in the page. Best first.
 */
export function searchPages(query, items) {
  const words = wordsOf(query)
  if (!words.length) return []
  const found = []
  for (const item of items) {
    const low = item.page?.low
    if (!low) continue
    let isOnCard = true
    const hasAll = words.every((word) => {
      if (item.card.includes(word)) return true
      isOnCard = false
      return low.includes(word)
    })
    if (!hasAll || isOnCard) continue
    const all = words.map((word) => places(low, word, item.page.sharedAt)).filter((some) => some.length)
    const { at, score } = bestPlace(all)
    const times = Math.min(...all.map((some) => some.length))
    found.push({ item, at, score: score + 8 * Math.log2(times) - (at > item.page.sharedAt ? 1000 : 0) })
  }
  return found.sort((a, b) => b.score - a.score)
}

/** The text around a place, on one line: { text, hits }, with hits the positions to mark. */
export function passageOf({ text, low }, at, query) {
  let from = Math.max(0, at - BEFORE)
  if (from) {
    const space = text.slice(from, at).search(/\s/)
    if (space >= 0) from += space + 1
    while (from < at && /[\p{M}\uDC00-\uDFFF]/u.test(text[from])) from++ // a Thai vowel sign belongs to the letter before it
  }
  const part = low.slice(from, from + PASSAGE)
  const hits = new Set()
  for (const word of wordsOf(query)) {
    for (let i = part.indexOf(word); i >= 0; i = part.indexOf(word, i + word.length)) for (let k = 0; k < word.length; k++) hits.add(i + k + (from ? 1 : 0))
  }
  return { text: (from ? '…' : '') + text.slice(from, from + PASSAGE).replace(/\s/g, ' '), hits: [...hits] }
}
