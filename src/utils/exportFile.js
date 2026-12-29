import { MAIN, loadBoards, loadLists } from './storage'

function download(name, data) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  URL.revokeObjectURL(url)
}

/* What is written here must be read by importFile.js: it is the only backup. */

/** One board, as it is stored now, to a file in Downloads. */
export async function exportBoard({ id, name }) {
  download(id === MAIN ? 'tabonize.json' : `tabonize-${name}.json`, { version: 3, lists: (await loadLists(id)) ?? [] })
}

/** Every board in one file. Only names and links: no keys, connections or settings. */
export async function exportAllBoards() {
  const boards = await Promise.all((await loadBoards()).map(async ({ id, name }) => ({ name, lists: (await loadLists(id)) ?? [] })))
  download('tabonize-all-boards.json', { version: 3, boards })
}
