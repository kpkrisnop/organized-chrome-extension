import { useEffect, useMemo, useRef, useState } from 'react'
import { getFaviconUrl, getHost } from '../utils/helpers'
import { prepare, search } from '../utils/fuzzy'
import { loadLists } from '../utils/storage'
import Dialog from './Dialog'
import Icon from './Icon'

/** What can be found: { title, note, detail, url or icon, icons, run }. `other` is searched but not shown. */
const entry = (item, other = '') => ({ ...item, search: { title: prepare(item.title), other: prepare(other) } })

/* The links of all boards. The open board is given, because its newest edits may still be on their way to storage. */
function useBoards(boards, boardId, lists) {
  const [all, setAll] = useState([])
  useEffect(() => {
    let isOpen = true
    Promise.all(boards.map(async (board) => ({ board, lists: board.id === boardId ? lists : (await loadLists(board.id)) ?? [] })))
      .then((loaded) => { if (isOpen) setAll(loaded) })
    return () => { isOpen = false }
  }, [boards, boardId, lists])
  return all
}

/** Search over everything. commands: [{ title, icon, run }]. Each `on…` gets what was chosen. */
export default function Palette({ boards, boardId, lists, tabs, commands, onOpenLink, onShowTab, onShowList, onSearchWeb, onClose }) {
  const [query, setQuery] = useState('')
  const [chosen, setChosen] = useState(0)
  const listRef = useRef(null)
  const loaded = useBoards(boards, boardId, lists)

  const groups = useMemo(() => {
    const place = (board, list) => (board.id === boardId ? list.title : `${board.name} › ${list.title}`)
    return [
      { name: 'Links', most: 8, items: loaded.flatMap(({ board, lists }) => lists.flatMap((list) => list.cards.map((card) => entry({
        title: card.customTitle || card.title || card.url,
        detail: place(board, list),
        url: card.url,
        image: card.favIconUrl,
        run: () => onOpenLink(card.url),
      }, [card.customDescription, card.site?.name, card.site?.description, card.url, list.title].filter(Boolean).join(' '))))) },
      { name: 'Open tabs', most: 4, first: 3, items: tabs.map((tab) => entry({
        title: tab.title || tab.url, detail: getHost(tab.url), url: tab.url, image: tab.favIconUrl, run: () => onShowTab(tab),
      }, tab.url)) },
      { name: 'Collections', most: 3, items: loaded.flatMap(({ board, lists }) => lists.map((list) => entry({
        title: list.title,
        detail: `${board.id === boardId ? '' : `${board.name}, `}${list.cards.length} ${list.cards.length === 1 ? 'link' : 'links'}`,
        icon: 'list',
        run: () => onShowList(board.id, list.id),
      }))) },
      { name: 'Commands', most: 4, first: 7, items: commands.map((command) => entry(command)) },
    ]
    // The rest are new functions on every render, and do the same.
  }, [loaded, tabs]) // eslint-disable-line react-hooks/exhaustive-deps

  const typed = query.trim()
  const shown = useMemo(() => {
    if (!typed) {
      return groups.filter((g) => g.first).map((g) => ({ name: g.name, found: g.items.slice(0, g.first).map((item) => ({ item, hits: [] })) }))
    }
    const results = groups
      .map((g) => ({
        name: g.name,
        found: search(typed, g.items.map((item) => ({ ...item.search, item })), g.most).map((r) => ({ ...r, item: r.item.item })),
      }))
      .filter((g) => g.found.length)
      .sort((a, b) => b.found[0].score - a.found[0].score)
    const web = { title: `Search the web for “${typed}”`, icon: 'open', run: () => onSearchWeb(typed) }
    return [...results, { name: 'Web', found: [{ item: web, hits: [] }] }]
  }, [groups, typed]) // eslint-disable-line react-hooks/exhaustive-deps

  const all = shown.flatMap((g) => g.found)
  const current = Math.min(chosen, all.length - 1)

  useEffect(() => {
    listRef.current.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [current, shown])

  function pick(found) {
    if (!found) return
    onClose()
    found.item.run()
  }

  function handleKeyDown(e) {
    if (e.nativeEvent.isComposing) return
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key]
    if (step && all.length) {
      e.preventDefault()
      setChosen((current + step + all.length) % all.length)
    }
    if (e.key === 'Enter') {
      e.preventDefault()
      pick(all[current])
    }
  }

  let index = -1
  return (
    <Dialog className="palette" label="Search" onClose={onClose}>
      <input
        className="palette-input"
        type="text"
        role="combobox"
        aria-label="Search links, tabs and commands"
        aria-expanded="true"
        aria-controls="palette-results"
        aria-activedescendant={all.length ? `palette-${current}` : undefined}
        placeholder="Search links, tabs and commands"
        spellCheck={false}
        value={query}
        onChange={(e) => { setQuery(e.target.value); setChosen(0) }}
        onKeyDown={handleKeyDown}
      />
      <div className="palette-results" id="palette-results" role="listbox" aria-label="Results" ref={listRef}>
        {shown.map((group) => group.found.length > 0 && (
          <div key={group.name} role="group" aria-label={group.name}>
            <p className="palette-group">{group.name}</p>
            {group.found.map((found) => {
              const at = ++index
              return (
                <div
                  key={at}
                  id={`palette-${at}`}
                  className="palette-item"
                  role="option"
                  aria-selected={at === current}
                  onMouseMove={() => { if (at !== current) setChosen(at) }}
                  onClick={() => pick(found)}
                >
                  {found.item.url
                    ? <img key={found.item.url} src={found.item.image || getFaviconUrl(found.item.url)} alt="" onError={(e) => { e.target.style.visibility = 'hidden' }} />
                    : <Icon name={found.item.icon} size={16} />}
                  <span className="palette-title"><Marked text={found.item.title} hits={found.hits} /></span>
                  <span className="palette-detail">{found.item.detail}</span>
                </div>
              )
            })}
          </div>
        ))}
      </div>
      <p className="palette-keys"><span><kbd>↑</kbd><kbd>↓</kbd> choose</span><span><kbd>↵</kbd> open</span><span><kbd>esc</kbd> close</span></p>
    </Dialog>
  )
}

/* Letters next to each other share one mark: a Thai vowel sign must stay with its letter. */
function Marked({ text, hits }) {
  if (!hits.length) return text
  const marked = new Set(hits)
  const pieces = []
  for (let i = 0; i < text.length; i++) {
    const isHit = marked.has(i)
    if (pieces.length && (pieces.at(-1).isHit === isHit || /\p{M}/u.test(text[i]))) pieces.at(-1).text += text[i]
    else pieces.push({ isHit, text: text[i] })
  }
  return pieces.map((piece, i) => (piece.isHit ? <mark key={i}>{piece.text}</mark> : piece.text))
}
