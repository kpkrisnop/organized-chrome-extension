/* What Tabonize reads from the files of other programs, and from its own. Run: npm test */
import assert from 'node:assert/strict'
import { readImportFile } from '../src/utils/importFile.js'

const check = (name, work) => { try { work(); console.log('ok   ' + name) } catch (e) { process.exitCode = 1; console.log('FAIL ' + name + '\n     ' + e.message) } }

const json = (data, file = 'tabonize.json') => readImportFile(JSON.stringify(data), file)
const page = (body) => `<!DOCTYPE NETSCAPE-Bookmark-file-1>\n<!-- This is an automatically generated file. -->\n<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">\n<TITLE>Bookmarks</TITLE>\n<H1>Bookmarks</H1>\n<DL><p>\n${body}</DL><p>\n`
const link = (name, url = `https://${name.toLowerCase()}.example/`, more = '') => `<DT><A HREF="${url}"${more}>${name}</A>\n`
const folder = (name, body, more = '') => `<DT><H3 ADD_DATE="1700000000"${more}>${name}</H3>\n<DL><p>\n${body}</DL><p>\n`
const bar = (body) => folder('Bookmarks bar', body, ' PERSONAL_TOOLBAR_FOLDER="true"')
const bookmarks = (body) => readImportFile(page(body), 'bookmarks.html')
/** [[collection, link, link], …] */
const shape = (lists) => lists.map((l) => [l.title, ...l.cards.map((c) => c.title)])

/* ── Tabonize ── */

const without = ({ id, ...rest }) => rest
const plain = (lists) => lists.map((l) => ({ ...without(l), cards: l.cards.map(without) }))
const card = { title: 'T', url: 'https://t.example/', customTitle: 'Mine', customDescription: 'why', favIconUrl: 'https://t.example/i.png' }

check('files of 1.1.0, 2.0.0 and 2.1.0 are read completely', () => {
  const added = '2026-12-01T10:00:00.000Z'
  const v110 = [{ title: 'Old', cards: [card] }, { title: 'Empty', cards: [] }]
  const v200 = [{ ...v110[0], color: 'green', cards: [{ ...card, site: { name: 'T', description: 'D', image: 'https://t.example/p.png' } }] }]
  const v210 = [{ ...v200[0], added, cards: [{ ...card, starred: true, added, site: { ...v200[0].cards[0].site, author: 'Ann', published: '2026-11-30' } }] }]
  for (const lists of [v110, v200, v210]) {
    const { from, boards, notes } = json({ version: 3, lists })
    assert.deepEqual([from, boards.length, boards[0].skipped, notes], ['Tabonize, one board', 1, [], []])
    assert.deepEqual(plain(boards[0].lists), lists)
  }
})

check('an old file keeps addresses only somebody could have typed', () => {
  const urls = ['https://not an address', 'obsidian://open?vault=a', 'chrome://settings/', 'file:///tmp/a.pdf', 'mailto:a@b.example']
  const [board] = json({ version: 3, lists: [{ title: 'L', cards: urls.map((url) => ({ title: 'T', url })) }] }).boards
  assert.deepEqual([board.lists[0].cards.map((c) => c.url), board.skipped], [urls, []])
})

check('a board is named after its file', () => {
  const name = (file) => json({ version: 3, lists: [{ title: 'L', cards: [card] }] }, file).boards[0].name
  assert.deepEqual(['tabonize-Work.json', 'tabonize-Work (1).json', 'tabonize-งาน.JSON', 'tabonize.json', 'organized (2).json', 'My links.json'].map(name),
    ['Work', 'Work', 'งาน', 'Imported links', 'Imported links', 'My links'])
})

check('a file with all boards gives each board', () => {
  const { from, boards } = json({ version: 3, boards: [{ name: 'A', lists: [{ title: 'L', cards: [card] }] }, { name: 'B', lists: [] }, { name: ' ' }] })
  assert.deepEqual([from, boards.map((b) => [b.name, b.lists.length])], ['Tabonize, all boards', [['A', 1], ['B', 0], ['Imported links', 0]]])
  assert.deepEqual(plain(boards[0].lists), [{ title: 'L', cards: [card] }])
})

/* ── Toby ── */

const toby = { title: 'Gmail', url: 'https://mail.example/', customTitle: '', customDescription: 'note', favIconUrl: 'https://mail.example/i.png' }

check('a Toby workspace: each space is a board, and tags are left out', () => {
  const { from, boards, notes } = json({
    version: 4,
    labels: { a: { title: 'later' } },
    groups: [
      { name: 'Home', type: 'private', lists: [{ title: 'Daily', labelIds: ['a'], cards: [toby] }] },
      { name: 'School', type: 'public', lists: [{ title: 'Maths', labelIds: [], cards: [{ ...toby, customTitle: 'Mail' }, { ...toby, url: '' }] }] },
    ],
  }, 'export.json')
  assert.deepEqual([from, boards.map((b) => b.name), notes.length], ['Toby', ['Home', 'School'], 1])
  const [first] = boards[0].lists[0].cards
  assert.deepEqual(without(first), { ...toby, customTitle: 'Gmail' })
  assert.deepEqual([boards[1].lists[0].cards.length, boards[1].lists[0].cards[0].customTitle], [1, 'Mail'])
  assert.deepEqual(boards[1].skipped, [{ title: 'Gmail', why: 'has no address' }])
})

check('chosen collections of Toby are one board, and without tags there is no note', () => {
  const { from, boards, notes } = json({ version: 3, lists: [{ title: 'Daily', labels: [], cards: [toby] }] }, 'x.json')
  assert.deepEqual([from, boards[0].name, notes], ['Toby, chosen collections', 'From Toby', []])
  assert.equal(json({ version: 3, lists: [{ title: 'Daily', labels: ['a'], cards: [toby] }] }).notes.length, 1)
})

/* ── Bookmarks ── */

check('bookmarks: loose links on top, the bar first, and folders in folders', () => {
  const { from, boards: [board], notes } = bookmarks(
    bar(link('Mail') + folder('Recipes', link('Cake') + folder('Bread', link('Loaf') + folder('Rye', link('Dark'))) + link('Soup')) + link('Drive')) + link('Map'))
  assert.deepEqual([from, board.name, notes], ['Browser bookmarks', 'Bookmarks', []])
  assert.deepEqual(shape(board.lists), [['Untitled', 'Mail', 'Drive', 'Map'], ['Recipes', 'Cake', 'Soup'], ['Recipes / Bread', 'Loaf'], ['Recipes / Bread / Rye', 'Dark']])
  assert.deepEqual(shape(board.joined), [['Untitled', 'Mail', 'Drive', 'Map'], ['Recipes', 'Cake', 'Soup', 'Loaf', 'Dark']])
})

check('bookmarks: only folders, or only loose links', () => {
  const [folders] = bookmarks(bar(folder('A', link('X')))).boards
  assert.deepEqual([shape(folders.lists), folders.joined], [[['A', 'X']], undefined])
  assert.deepEqual(shape(bookmarks(bar('') + link('X') + link('Y')).boards[0].lists), [['Untitled', 'X', 'Y']])
})

check('bookmarks: the other places of Firefox are no folders', () => {
  const [board] = bookmarks(link('Menu') + folder('Other Bookmarks', link('Other') + folder('F', link('X')), ' UNFILED_BOOKMARKS_FOLDER="true"') + bar(link('Bar'))).boards
  assert.deepEqual(shape(board.lists), [['Untitled', 'Bar', 'Menu', 'Other'], ['F', 'X']])
})

check('bookmarks: folders with one name become one collection, with all links', () => {
  const [board] = bookmarks(folder('A', link('X')) + folder('B', folder('A', link('Z'))) + folder('A', link('Y'))).boards
  assert.deepEqual(shape(board.lists), [['A', 'X', 'Y'], ['B / A', 'Z']])
})

check('bookmarks: folders without links are counted and left out', () => {
  const { boards, notes } = bookmarks(folder('Outer', folder('Inner', link('X'))) + folder('Empty', folder('Also empty', '')) + '<DT><H3>No list</H3>\n' + link('Y') + folder('Script', link('S', 'javascript:void(0)')))
  assert.deepEqual(shape(boards[0].lists), [['Untitled', 'Y'], ['Outer / Inner', 'X']])
  assert.deepEqual(notes, ['4 empty folders are left out.'])
})

check('bookmarks: names are plain text, also Thai, and addresses stay as they are', () => {
  const [board] = bookmarks(folder('สูตร &amp; &lt;b&gt;ขนม&lt;/b&gt;', link('A &amp;amp; B &#39;q&#x27; &constructor; &quot;', 'https://a.example/?a=1&lt=2&amp;b=%E0%B8%81') + link('a < b'))).boards
  assert.equal(board.lists[0].title, 'สูตร & <b>ขนม</b>')
  assert.deepEqual(board.lists[0].cards.map((c) => c.title), ['A &amp; B \'q\' &constructor; "', 'a < b'])
  assert.equal(board.lists[0].cards[0].url, 'https://a.example/?a=1&lt=2&b=%E0%B8%81')
})

check('bookmarks: the date and the icon are kept, and only a real one', () => {
  const [board] = bookmarks(folder('F', link('X', undefined, ' ADD_DATE="1700000000" ICON="data:image/png;base64,AAAA"') + link('Y', undefined, ' ADD_DATE="0" ICON="javascript:x"'))).boards
  const [x, y] = board.lists[0].cards
  assert.deepEqual([x.added, x.favIconUrl, board.lists[0].added], ['2023-11-14T22:13:20.000Z', 'data:image/png;base64,AAAA', '2023-11-14T22:13:20.000Z'])
  assert.ok(!('added' in y) && !('favIconUrl' in y))
})

check('a bookmarklet is never saved, however it is written', () => {
  const script = 'runs a script and does not open a page'
  const urls = ['javascript:alert(1)', ' JavaScript:alert(1)', 'java\nscript:alert(1)', '&#106;avascript:alert(1)', '\u0001javascript:alert(1)']
  const { boards: [board] } = bookmarks(urls.map((url) => link('Save', url)).join('') + link('X') + link('Search', 'place:sort=8') + link('Word', 'word'))
  assert.deepEqual(shape(board.lists), [['Untitled', 'X']])
  assert.deepEqual(board.skipped.map((s) => s.why), [...urls.map(() => script), 'is a search in Firefox and not a page', 'is not a web address'])
  const inJson = json({ version: 3, lists: [{ title: 'L', cards: [card, { title: '', url: 'java\tscript:x' }] }] }).boards[0]
  assert.deepEqual([inJson.lists[0].cards.length, inJson.skipped], [1, [{ title: 'Without a name', why: script }]])
})

check('bookmarks written another way: small letters, no quotes, no closing tags', () => {
  const { boards: [board] } = readImportFile("\uFEFF<!doctype netscape-bookmark-file-1>\r\n<dl><dt><h3>F<dl><dt><a href=https://x.example/ >X <b>bold</b><dd>about<dt><a href='https://y.example/'>Y</dl></dl>", 'b.htm')
  assert.deepEqual(shape(board.lists), [['F', 'X bold', 'Y']])
})

/* ── Files that cannot be read ── */

check('every message says that nothing was imported', () => {
  const file = page(bar(link('X')) + folder('F', link('Y')))
  const errors = [
    [/damaged/, readImportFile('{"version":3,"lists":[{"title":"Goo', 'tabonize.json')],
    [/damaged/, readImportFile(file.slice(0, file.length / 2), 'b.html')],
    [/damaged/, readImportFile(file.slice(0, file.indexOf('y.example')), 'b.html')],
    [/not made by/, json({ name: 'package' })],
    [/not made by/, json([1, 2])],
    [/this kind/, readImportFile('<!DOCTYPE html><p>Hello', 'page.html')],
    [/this kind/, readImportFile('', 'empty.json')],
    [/this kind/, readImportFile('PK\u0003\u0004', 'a.zip')],
    [/no links/, json({ version: 3, lists: [] })],
    [/no links/, json({ version: 3, lists: [{ title: 'L', cards: [] }] })],
    [/no links/, json({ version: 4, groups: [] })],
    [/no links/, bookmarks(folder('F', link('S', 'javascript:void(0)')))],
    [/no links/, readImportFile('<!DOCTYPE NETSCAPE-Bookmark-file-1>', 'b.html')],
  ]
  for (const [expected, { error }] of errors) assert.match(error, expected), assert.match(error, /Nothing was imported/)
})

check('strange JSON does not break it', () => {
  const { boards: [board] } = json({ version: 3, lists: [null, 5, { title: {}, cards: 'x' }, { cards: [null, 7, card, { url: {} }] }] })
  assert.deepEqual([board.lists.map((l) => [l.title, l.cards.length]), board.skipped.length], [[['Untitled', 0], ['Untitled', 1]], 1])
})

check('5,000 links with icons in under a second, also when the file is cut off', () => {
  const icon = ` ICON="data:image/png;base64,${'A'.repeat(1500)}"`
  const many = page(Array.from({ length: 100 }, (_, f) => folder(`F${f}`, Array.from({ length: 50 }, (_, i) => link(`L${f}-${i}`, undefined, icon)).join(''))).join(''))
  const start = performance.now()
  const [board] = readImportFile(many, 'b.html').boards
  assert.equal(board.lists.reduce((n, l) => n + l.cards.length, 0), 5000)
  assert.ok(readImportFile(many.slice(0, many.lastIndexOf('AAAA')), 'b.html').error)
  assert.ok(performance.now() - start < 1000, `${performance.now() - start} ms`)
})
