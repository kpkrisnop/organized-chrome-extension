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
