export function generateId() {
  return Math.random().toString(36).slice(2, 9) + Date.now().toString(36)
}

export function getFaviconUrl(url) {
  if (!url) return ''
  try {
    const { hostname } = new URL(url)
    return `https://www.google.com/s2/favicons?domain=${hostname}&sz=32`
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
export function makeCard(link, title = '') {
  const typed = link.trim()
  const url = /^[a-z][a-z\d+.-]*:\/\//i.test(typed) ? typed : `https://${typed}`
  let name = url
  try { name = new URL(url).hostname || url } catch { /* kept as it was typed */ }
  return { id: generateId(), title: name, url, customTitle: title.trim() || name, customDescription: '' }
}

// Rejects with a user-facing message string.
export function parseOrganizedFile(file) {
  return new Promise((resolve, reject) => {
    if (!file) return reject('No file selected.')
    if (!file.name.endsWith('.json')) return reject('Please upload a .json file.')
    const reader = new FileReader()
    reader.onerror = () => reject('Could not read the file.')
    reader.onload = (e) => {
      try {
        const lists = normalizeImportedData(JSON.parse(e.target.result))
        if (lists.length === 0) return reject('No collections found in the file.')
        resolve(lists)
      } catch {
        reject('Could not parse the file. Make sure it is a valid organized.json.')
      }
    }
    reader.readAsText(file)
  })
}

const text = (value) => (value && typeof value !== 'object' ? String(value) : '')
const icon = (value) => (/^(data:image\/|https?:)/.test(text(value)) ? { favIconUrl: value } : {})

/** The colours a collection can have. The hex values are in global.css. */
export const COLORS = ['red', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink']
/** A colour this version does not know counts as none. */
export const knownColor = (color) => (COLORS.includes(color) ? color : undefined)

export function normalizeImportedData(data) {
  if (!data || !Array.isArray(data.lists)) return []
  return data.lists.map((list) => ({
    id: generateId(),
    title: text(list.title) || 'Untitled',
    ...(knownColor(list.color) && { color: list.color }),
    cards: (list.cards || []).map((card) => ({
      id: generateId(),
      title: text(card.title),
      url: text(card.url),
      customTitle: text(card.customTitle) || text(card.title),
      customDescription: text(card.customDescription),
      ...icon(card.favIconUrl),
    })),
  }))
}
