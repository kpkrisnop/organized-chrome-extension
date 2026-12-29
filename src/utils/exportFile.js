import { MAIN, loadLists } from './storage'

function download(name, data) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  URL.revokeObjectURL(url)
}

/** One board, as it is stored now, to a file in Downloads. */
export async function exportBoard({ id, name }) {
  download(id === MAIN ? 'tabonize.json' : `tabonize-${name}.json`, { version: 3, lists: (await loadLists(id)) ?? [] })
}
