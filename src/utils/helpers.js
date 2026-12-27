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

export function normalizeImportedData(data) {
  if (!data || !Array.isArray(data.lists)) return []
  return data.lists.map((list) => ({
    id: generateId(),
    title: list.title || 'Untitled',
    cards: (list.cards || []).map((card) => ({
      id: generateId(),
      title: card.title || '',
      url: card.url || '',
      customTitle: card.customTitle || card.title || '',
      customDescription: card.customDescription || '',
    })),
  }))
}
