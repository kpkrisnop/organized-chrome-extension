import { normalizeImportedData, text } from './helpers.js'

/* Reads what other programs and Tabonize itself export. Pure: nothing is saved here. Everything in a file is
 * untrusted text. The formats are in docs/v2.2/PLAN.md, step 3. */

const NO_NAME = 'Imported links'
const TAGS = 'Tags from Toby are left out, because Tabonize has no tags.'

const DAMAGED = 'This file is damaged: it stops in the middle or was changed. Nothing was imported. Export it again, or choose another copy.'
const OTHER_JSON = 'This JSON file was not made by Tabonize or Toby. Nothing was imported. Choose a file that one of them exported.'
const OTHER_KIND = 'Tabonize cannot read this kind of file. Nothing was imported. From Tabonize or Toby, choose the JSON file. From a browser, export the bookmarks as an HTML file.'
const NO_LINKS = 'This file has no links. Nothing was imported. Choose another file.'

const isObject = (value) => Boolean(value) && typeof value === 'object'
const objects = (value) => (Array.isArray(value) ? value.filter(isObject) : [])

/** Why an address cannot be saved, or '' when it can. */
function whyNot(url) {
  if (!url.trim()) return 'has no address'
  let scheme
  try {
    scheme = new URL(url).protocol // as the browser reads it, also with a line break in "javascript:"
  } catch {
    return /^\s*[a-z][a-z\d+.-]*:\/\//i.test(url) ? '' : 'is not a web address' // a typing mistake is still what somebody saved
  }
  if (scheme === 'javascript:' || scheme === 'vbscript:') return 'runs a script and does not open a page'
  return scheme === 'place:' ? 'is a search in Firefox and not a page' : ''
}

/** A board with the links that can be saved, and the others in `skipped`. lists: as they are in the file. */
function toBoard(name, lists) {
  const skipped = []
  const kept = objects(lists).map((list) => ({
    ...list,
    cards: objects(list.cards).filter((card) => {
      const why = whyNot(text(card.url))
      if (why) skipped.push({ title: text(card.customTitle).trim() || text(card.title).trim() || 'Without a name', why })
      return !why
    }),
  }))
  return { name: name.trim() || NO_NAME, lists: normalizeImportedData({ lists: kept }), skipped }
}

/* ── JSON: Tabonize and Toby ── */

const hasTags = (item) => [item.labels, item.labelIds].some((tags) => Array.isArray(tags) && tags.length > 0)
const tagNote = (lists) => (lists.some((list) => hasTags(list) || objects(list.cards).some(hasTags)) ? [TAGS] : [])

/** "tabonize-Work (1).json" is the board Work: Chrome adds the number to a second download. */
const nameOfFile = (file) => file.replace(/\.json$/i, '').replace(/ \(\d+\)$/, '').replace(/^(tabonize|organized)(-|$)/i, '')

function readJson(source, file) {
  let data
  try { data = JSON.parse(source) } catch { return { error: DAMAGED } }
  if (Array.isArray(data?.groups)) {
    const groups = objects(data.groups)
    return {
      from: 'Toby',
      boards: groups.map((group) => toBoard(text(group.name), group.lists)),
      notes: tagNote(groups.flatMap((group) => objects(group.lists))),
    }
  }
  if (Array.isArray(data?.boards)) {
    return { from: 'Tabonize, all boards', boards: objects(data.boards).map((board) => toBoard(text(board.name), board.lists)), notes: [] }
  }
  if (Array.isArray(data?.lists)) {
    const lists = objects(data.lists)
    return lists.some((list) => Array.isArray(list.labels) || Array.isArray(list.labelIds))
      ? { from: 'Toby, chosen collections', boards: [toBoard('From Toby', lists)], notes: tagNote(lists) }
      : { from: 'Tabonize, one board', boards: [toBoard(nameOfFile(file), lists)], notes: [] }
  }
  return { error: OTHER_JSON }
}

/* ── Bookmarks: the HTML file every browser exports ── */

const ENTITIES = new Map([['amp', '&'], ['lt', '<'], ['gt', '>'], ['quot', '"'], ['apos', "'"], ['nbsp', ' ']])
/** Only with the semicolon: Chrome writes the & in an address as it is, so `?a=1&lt=2` is no `<`. */
const decode = (html) => html.replace(/&(?:#(\d+)|#x([\da-f]+)|([a-z]+));/gi, (whole, decimal, hex, name) => {
  if (name) return ENTITIES.get(name.toLowerCase()) ?? whole
  const code = decimal ? parseInt(decimal, 10) : parseInt(hex, 16)
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole
})

/** Calls back with every tag that matters, and with the text after it. Goes through the file once. */
function eachTag(html, onTag, onText) {
  const attribute = /[\s/]*([^\s=>/"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]*)))?/y
  let at = html.indexOf('<')
  while (at >= 0) {
    if (html.startsWith('<!--', at)) {
      const end = html.indexOf('-->', at)
      at = end < 0 ? -1 : html.indexOf('<', end)
      continue
    }
    const [whole, close, name] = /^<(\/?)([a-z][a-z\d]*)/i.exec(html.slice(at, at + 20)) ?? ['<', '', '']
    let end = at + whole.length
    if (!name) onText('<') // a name with a loose < in it
    else {
      const attributes = {}
      for (attribute.lastIndex = end; ; end = attribute.lastIndex) {
        const found = attribute.exec(html)
        if (!found) break
        attributes[found[1].toLowerCase()] = found[2] ?? found[3] ?? found[4] ?? ''
      }
      end = html.indexOf('>', end) + 1
      if (!end) return // cut off inside a tag
      onTag((close + name).toLowerCase(), attributes)
    }
    at = html.indexOf('<', end)
    onText(html.slice(end, at < 0 ? undefined : at))
  }
}

/** The time in seconds, as browsers write it. */
function toDate(seconds) {
  const time = Number(seconds) * 1000
  return time > 0 && time < Date.now() + 86_400_000 ? new Date(time).toISOString() : undefined
}

function readBookmarks(html) {
  const root = { path: [], isBar: false, cards: [], parent: null }
  const folders = [root]
  let folder = null // the one whose list is open
  let depth = 0
  let heading = null // the name of the folder whose list comes next
  let named = null // the link or the heading whose name is being read

  eachTag(html, (tag, attributes) => {
    if (['a', 'h3', 'dl', '/dl', '/a', '/h3', 'dt', 'dd'].includes(tag)) named = null
    if (tag === 'h3') {
      if (heading) folders.push(toFolder(heading, folder)) // an empty one, without a list
      heading = named = { title: '', attributes }
    } else if (tag === 'dl') {
      depth++
      if (heading) folders.push(folder = toFolder(heading, folder))
      else folder = folder ? { ...folder, parent: folder } : root // a list without a name: its links belong to the folder around it
      heading = null
    } else if (tag === '/dl') {
      depth--
      if (heading) folders.push(toFolder(heading, folder))
      heading = null
      folder = folder?.parent ?? null
    } else if (tag === 'a') {
      if (heading) folders.push(toFolder(heading, folder))
      heading = null
      named = { title: '', url: decode(attributes.href ?? '').trim(), favIconUrl: attributes.icon, added: toDate(attributes.add_date) }
      ;(folder ?? root).cards.push(named)
    }
  }, (words) => { if (named) named.title += words })

  if (depth > 0) return { error: DAMAGED }
  const all = folders.flatMap((f) => f.cards)
  for (const card of all) card.title = decode(card.title).replace(/\s+/g, ' ').trim()
  const loose = folders.filter((f) => !f.path.length).sort((a, b) => b.isBar - a.isBar) // the bookmarks bar first
  const inOrder = [...loose, ...folders.filter((f) => f.path.length)]

  // Folders with one name become one collection: in Notion they would be one too.
  const collect = (nameOf) => {
    const lists = new Map()
    for (const { path, cards, added } of inOrder) {
      if (!cards.length) continue
      const title = path.length ? nameOf(path) : 'Untitled'
      if (!lists.has(title)) lists.set(title, { title, added, cards: [] })
      lists.get(title).cards.push(...cards)
    }
    return toBoard('Bookmarks', [...lists.values()])
  }
  const board = collect((path) => path.join(' / '))
  // A folder where every link is left out has nothing to show either.
  board.lists = board.lists.filter((l) => l.cards.length)
  const isNested = folders.some((f) => f.path.length > 1 && f.cards.length)
  if (isNested) board.joined = collect((path) => path[0]).lists.filter((l) => l.cards.length)

  const used = new Set() // the folders with a link in them, or in a folder inside
  for (const f of folders) {
    if (f.cards.some((card) => !whyNot(card.url))) for (let up = f; up; up = up.parent) used.add(up)
  }
  const empty = folders.filter((f) => f.path.length && !used.has(f)).length
  return { from: 'Browser bookmarks', boards: [board], notes: empty ? [`${empty} empty ${empty === 1 ? 'folder is' : 'folders are'} left out.`] : [] }
}

/** The bookmarks bar and "Other bookmarks" are places in the browser, not folders of the user. */
function toFolder({ title, attributes }, parent) {
  const isBar = 'personal_toolbar_folder' in attributes
  const isPlace = isBar || 'unfiled_bookmarks_folder' in attributes
  const name = decode(title).replace(/\s+/g, ' ').trim() || 'Untitled'
  return { path: isPlace ? [] : [...(parent?.path ?? []), name], isBar, added: toDate(attributes.add_date), cards: [], parent }
}

/**
 * source: the text of a file. file: its name.
 * Gives { from, boards: [{ name, lists, skipped: [{ title, why }] }], notes }, or { error } with a message for the user.
 * A board of bookmarks with folders in folders also has `joined`: its lists when those join the outermost folder.
 */
export function readImportFile(source, file) {
  const start = source.slice(0, 1000).trimStart()
  const result = /^<!doctype netscape-bookmark-file-1/i.test(start) ? readBookmarks(source)
    : /^[[{]/.test(start) ? readJson(source.trimStart(), file)
    : { error: OTHER_KIND }
  if (!result.error && !result.boards.some((board) => board.lists.some((list) => list.cards.length))) return { error: NO_LINKS }
  return result
}
