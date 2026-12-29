export function generateId() {
  return Math.random().toString(36).slice(2, 9) + Date.now().toString(36)
}

const FIRST = Date.UTC(2020, 0) // nothing was saved before that
/** When an id was made: generateId ends with it. 0 for any other id. */
function timeOfId(id) {
  const time = parseInt(String(id ?? '').slice(-8), 36)
  return String(id).length > 8 && time > FIRST && time < Date.now() + 86_400_000 ? time : 0
}
/** When a link or a collection was added, in milliseconds. Those from before 2.1.0 have no date, but their id tells. 0 when unknown. */
export const addedAt = (item) => Date.parse(item.added) || timeOfId(item.id)
/** The same as it is stored: { added }, or nothing. */
export const keepAdded = (item) => { const time = addedAt(item); return time ? { added: new Date(time).toISOString() } : {} }
export const showDay = (time, timeZone) => new Date(time).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone })
/** Who made a page and when, as far as the page says so. */
export const byline = (site) => [site?.author, site?.published && showDay(site.published, 'UTC')].filter(Boolean).join(' · ')

export function getFaviconUrl(url, size = 32) {
  if (!url) return ''
  try {
    const { hostname } = new URL(url)
    return `https://www.google.com/s2/favicons?domain=${hostname}&sz=${size}`
  } catch {
    return ''
  }
}

export const isMac = /Mac/.test(globalThis.navigator?.platform)

/** The website of a link, as it is shown: without `www.` */
export function getHost(url) {
  try { return new URL(url).hostname.replace(/^www\./, '') } catch { return '' }
}

/** A link as it is typed or pasted: `example.com` works too. */
export function toUrl(link) {
  const typed = link.trim()
  return /^[a-z][a-z\d+.-]*:\/\//i.test(typed) ? typed : `https://${typed}`
}

export function makeCard(link, { title = '', note = '' } = {}) {
  const url = toUrl(link)
  let name = url
  try { name = new URL(url).hostname || url } catch { /* kept as it was typed */ }
  return { id: generateId(), title: name, url, customTitle: title.trim() || name, customDescription: note.trim(), added: new Date().toISOString() }
}

/** An open tab as a card. */
export const cardOfTab = (tab) => ({
  id: generateId(),
  title: tab.title || tab.url,
  url: tab.url,
  customTitle: tab.title || tab.url,
  customDescription: '',
  favIconUrl: tab.favIconUrl || '',
  added: new Date().toISOString(),
})

/** All tabs of a window as a collection, named after this moment: in Notion two collections with one name are one. */
export const listOfTabs = (tabs) => ({
  id: generateId(),
  title: `Window, ${new Date().toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })}`,
  cards: tabs.map(cardOfTab),
})

/** One text for every way to write the address of a page. The query and the # part stay: they can be other pages. */
export function pageKey(url) {
  const [, host, path, rest] = url.trim().match(/^https?:\/\/(?:www\.)?([^/?#]*)([^?#]*)(.*)$/i) ?? []
  return host === undefined ? url.trim() : host.toLowerCase() + path.replace(/\/$/, '') + rest
}
/** The same page, also when only http, www. or the last slash differ. */
export const isSamePage = (a, b) => pageKey(a) === pageKey(b)

export const usesHttp = (url) => /^https?:\/\//i.test(url)

const short = (value, most) => (typeof value === 'string' ? value.trim().slice(0, most).replace(/[\uD800-\uDBFF]$/, '').trim() : '')
/** The day of a date in any notation, as 2026-12-28, or ''. */
export function toDay(value) {
  const typed = short(value, 60)
  const day = /^\d{4}-\d{2}-\d{2}/.exec(typed)?.[0]
  if (day) { // Date.parse takes 31 February, Notion does not
    const parsed = new Date(day)
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(day) ? day : ''
  }
  const time = new Date(/\d{4}/.test(typed) ? typed : NaN) // "March 5, 2024" is that day here, not in Greenwich
  // "202403" is read as the year 202403, which Notion refuses.
  return Number.isNaN(time.getTime()) || time.getFullYear() > 9999 ? '' : new Date(Date.UTC(time.getFullYear(), time.getMonth(), time.getDate())).toISOString().slice(0, 10)
}
const MAX_IMAGE = 2000 // more does not fit in Notion
/** What is kept of a website's details: text, a day, and only an https picture. Undefined when nothing is left. */
export function cleanSite(raw, pageUrl) {
  const site = {}
  const name = short(raw?.name, 100)
  const description = short(raw?.description, 500)
  if (name) site.name = name
  if (description) site.description = description
  const author = short(raw?.author, 100)
  const published = toDay(raw?.published)
  if (author && !usesHttp(author)) site.author = author // some pages give the address of a profile
  if (published) site.published = published
  try {
    const typed = typeof raw?.image === 'string' && raw.image.trim()
    const image = typed && new URL(typed, pageUrl)
    // Never cut: half an address is a broken picture. Thai letters get nine times as long in it.
    if (image && image.protocol === 'https:' && image.href.length <= MAX_IMAGE) site.image = image.href
  } catch { /* no picture */ }
  return Object.keys(site).length ? site : undefined
}

// Rejects with a user-facing message string.
export function parseTabonizeFile(file) {
  return new Promise((resolve, reject) => {
    if (!file) return reject('No file was chosen. Choose a file that Tabonize exported.')
    if (!file.name.endsWith('.json')) return reject('This is not a .json file. Choose a file that Tabonize exported.')
    const reader = new FileReader()
    reader.onerror = () => reject('The file could not be read. Try again, or choose another copy.')
    reader.onload = (e) => {
      try {
        const lists = normalizeImportedData(JSON.parse(e.target.result))
        if (lists.length === 0) return reject('This file has no collections, so nothing was imported. Choose a file that Tabonize exported.')
        resolve(lists)
      } catch {
        reject('This file is damaged or was not exported by Tabonize. Nothing was imported. Choose another file.')
      }
    }
    reader.readAsText(file)
  })
}

/** What a file says, when it is text or a number. */
export const text = (value) => (value && typeof value !== 'object' ? String(value) : '')
const icon = (value) => (/^(data:image\/|https?:)/.test(text(value)) ? { favIconUrl: value } : {})

/** The colours a collection can have. The hex values are in global.css. */
export const COLORS = ['red', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink']
/** A colour this version does not know counts as none. */
export const knownColor = (color) => (COLORS.includes(color) ? color : undefined)

export function normalizeImportedData(data) {
  if (!data || !Array.isArray(data.lists)) return []
  const site = (value) => { const kept = cleanSite(value); return kept && { site: kept } }
  return data.lists.map((list) => ({
    id: generateId(),
    title: text(list.title) || 'Untitled',
    ...(knownColor(list.color) && { color: list.color }),
    ...keepAdded({ id: text(list.id), added: text(list.added) }),
    cards: (list.cards || []).map((card) => ({
      id: generateId(),
      title: text(card.title),
      url: text(card.url),
      customTitle: text(card.customTitle) || text(card.title),
      customDescription: text(card.customDescription),
      ...icon(card.favIconUrl),
      ...site(card.site),
      ...(card.starred === true && { starred: true }),
      ...keepAdded({ id: text(card.id), added: text(card.added) }),
    })),
  }))
}
