/* Fuzzy search. Pure. prepare() a text once, then match() every query against it. */

const WHOLE_WORD = 100
const WORD_START = 85
const INSIDE = 70
const IN_ORDER = 50
const TYPO = 30 // for one, and half of it for two
const IN_TITLE = 20 // more when the word is in the title

/* One unit in, one unit out, so a position here is a position in the text. é is found by e. */
const fold = (char) => {
  const base = /[\u00c0-\u024f]/.test(char) ? char.normalize('NFD')[0] : char
  const lower = base.toLowerCase()
  return lower.length === 1 ? lower : base
}
export function foldAll(text) {
  if (text.includes('ς')) return foldAll(text.replaceAll('ς', 'σ')) // the same letter at the end of a Greek word
  const lower = /[\u00c0-\u024fΣ]/.test(text) ? '' : text.toLowerCase() // much faster, for whole pages
  return lower.length === text.length ? lower : Array.from({ length: text.length }, (_, i) => fold(text[i])).join('')
}

/** The words of a text, also the parts of a name like GitHub. A part starts a word but does not end one. */
export function prepare(text) {
  const words = []
  for (const { 0: word, index } of text.matchAll(/[\p{L}\p{N}\p{M}]+/gu)) {
    words.push({ start: index, text: foldAll(word) })
    for (const part of word.matchAll(/(?<=[\p{Ll}\p{N}])\p{Lu}/gu)) {
      words.push({ start: index + part.index, text: foldAll(word.slice(part.index)), isPart: true })
    }
  }
  return { text: foldAll(text), words }
}

const range = (start, length) => Array.from({ length }, (_, i) => start + i)

/** `goclas` in Google Classroom: every piece is the start of a word, in order. */
function acrossWords(query, words, from = 0) {
  if (!query) return []
  for (let w = from; w < words.length; w++) {
    let length = 0
    while (length < query.length && query[length] === words[w].text[length]) length++
    for (; length > 0; length--) {
      const rest = acrossWords(query.slice(length), words, w + 1)
      if (rest) return [...range(words[w].start, length), ...rest]
    }
  }
  return null
}

/** `ggl` in Google: the first letter starts the word, and the others follow in order. */
function insideWord(query, word) {
  if (query.length < 3 || query[0] !== word.text[0] || word.text.length > query.length * 2) return null
  const hits = []
  let at = -1
  for (const char of query) {
    at = word.text.indexOf(char, at + 1)
    if (at < 0) return null
    hits.push(word.start + at)
  }
  return hits
}

/** Typing mistakes between the query and the start of a word: a wrong, missing or extra letter, or two swapped. */
function typos(query, word, most) {
  if (word.length < query.length - most) return null
  const target = word.slice(0, query.length + most)
  let before = null
  let last = range(0, target.length + 1)
  for (let i = 1; i <= query.length; i++) {
    const row = [i]
    for (let j = 1; j <= target.length; j++) {
      const same = query[i - 1] === target[j - 1] ? 0 : 1
      row[j] = Math.min(last[j] + 1, row[j - 1] + 1, last[j - 1] + same)
      if (i > 1 && j > 1 && query[i - 1] === target[j - 2] && query[i - 2] === target[j - 1]) row[j] = Math.min(row[j], before[j - 2] + 1)
    }
    if (Math.min(...row) > most) return null
    before = last
    last = row
  }
  const count = Math.min(...last)
  return count <= most ? { count, length: last.lastIndexOf(count) } : null
}

/** Best first: a whole word, the start of a word, inside a word, and unless isExact, letters in order, one or two typos. */
function matchWord(query, { text, words }, isExact) {
  const at = text.indexOf(query)
  if (at < 0 && isExact) return null
  const starts = words.filter((w) => w.text.startsWith(query))
  const whole = starts.find((w) => w.text.length === query.length)
  if (whole) return { score: whole.isPart ? WORD_START : WHOLE_WORD, hits: range(whole.start, query.length) }
  if (starts.length) return { score: WORD_START, hits: range(starts[0].start, query.length) }
  if (at >= 0) return { score: INSIDE, hits: range(at, query.length) }

  const across = acrossWords(query, words)
  if (across) return { score: IN_ORDER, hits: across }
  for (const word of words) {
    const hits = insideWord(query, word)
    if (hits) return { score: IN_ORDER - 5, hits }
  }

  const most = query.length < 4 ? 0 : query.length < 8 ? 1 : 2
  if (!most) return null
  let best = null
  for (const word of words) {
    const found = typos(query, word.text, best ? best.count - 1 : most)
    if (found) best = { ...found, start: word.start }
    if (best?.count === 1) break
  }
  return best && { score: TYPO / best.count, hits: range(best.start, best.length) }
}

/** The words of a query. Spaces divide them. */
export const queryWords = (query) => foldAll(query).split(/\s+/).filter(Boolean)

/**
 * Every word of the query must be in the title or in the other texts.
 * In long texts, letters in order and typos match almost anything, so they only count in the title.
 * Returns { score, hits, isExact }, with hits the positions in the title to mark, or null. isExact: every word is really there.
 */
export function match(words, title, other) {
  let score = 0
  let isExact = true
  const hits = []
  for (const word of words) {
    const inTitle = matchWord(word, title)
    const titleScore = inTitle ? inTitle.score + IN_TITLE : 0
    const inOther = other && titleScore <= WHOLE_WORD ? matchWord(word, other, true) : null
    if (!inTitle && !inOther) return null
    score += Math.max(titleScore, inOther?.score ?? 0)
    if (inTitle) hits.push(...inTitle.hits)
    if (!inOther && !title.text.includes(word)) isExact = false
  }
  return { score: words.length ? score / words.length : 0, hits, isExact }
}

/** items: [{ title, other }], prepared. Returns [{ item, score, hits, isExact }], best first; equal ones keep their order. */
export function search(query, items, most = Infinity) {
  const words = queryWords(query)
  return items
    .map((item) => ({ item, ...match(words, item.title, item.other) }))
    .filter((found) => found.score !== undefined)
    .sort((a, b) => b.score - a.score)
    .slice(0, most)
}
