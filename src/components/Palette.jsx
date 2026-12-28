import { useEffect, useMemo, useRef, useState } from 'react'
import { getFaviconUrl, getHost } from '../utils/helpers'
import { prepare, search } from '../utils/fuzzy'
import { isFiltering, makeFilter, NO_FILTERS, sitesOf } from '../utils/filters'
import Dialog from './Dialog'
import Icon from './Icon'
import SearchFilters from './SearchFilters'
import useAllBoards from './useAllBoards'
import useRegex from './useRegex'

const MOST_FILTERED = 100 // links on screen with a filter or a regex

/** What can be found: { title, note, detail, url or icon, icons, run }. `other` is searched but not shown. */
const entry = (item, other = '') => ({ ...item, search: { title: prepare(item.title), other: prepare(other) } })

/** Search over everything. commands: [{ title, icon, run }]. Each `on…` gets what was chosen. */
export default function Palette({ boards, boardId, lists, tabs, commands, onOpenLink, onShowTab, onShowList, onSearchWeb, onClose }) {
  const [query, setQuery] = useState('')
  const [chosen, setChosen] = useState(0)
  const [hasFilters, setHasFilters] = useState(false) // the row is open. Closed, it keeps what was chosen but does nothing
  const [chosenFilters, setChosenFilters] = useState(NO_FILTERS)
  const [isRegex, setIsRegex] = useState(false)
  const listRef = useRef(null)
  const inputRef = useRef(null)
  const loaded = useAllBoards(boards, boardId, lists)

  const sites = useMemo(() => sitesOf(loaded.flatMap(({ lists }) => lists.flatMap((list) => list.cards))), [loaded])
  // Another tab or a sync can delete what was chosen while this is open.
  const filters = useMemo(() => ({
    ...chosenFilters,
    list: loaded.some(({ lists }) => lists.some((l) => l.id === chosenFilters.list)) ? chosenFilters.list : '',
    site: sites.includes(chosenFilters.site) ? chosenFilters.site : '',
  }), [chosenFilters, loaded, sites])

  const groups = useMemo(() => {
    const place = (board, list) => (board.id === boardId ? list.title : `${board.name} › ${list.title}`)
    return [
      { name: 'Links', most: 8, items: loaded.flatMap(({ board, lists }) => lists.flatMap((list) => list.cards.map((card) => {
        const title = card.customTitle || card.title || card.url
        const other = [card.customDescription, card.site?.name, card.site?.description, card.site?.author].filter(Boolean)
        return {
          ...entry({ title, detail: place(board, list), url: card.url, image: card.favIconUrl, run: () => onOpenLink(card.url) }, [...other, card.url, list.title].join(' ')),
          texts: { title, url: card.url, other: [...other, list.title].join('\n') },
          listId: list.id,
          card,
        }
      }))) },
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
  const usesRegex = hasFilters && isRegex && Boolean(typed)
  const isFiltered = hasFilters && isFiltering(filters)
  const links = useMemo(() => {
    const all = groups[0].items
    if (!isFiltered) return all
    const isWanted = makeFilter(filters)
    return all.filter((item) => isWanted(item.listId, item.card))
  }, [groups, filters, isFiltered])
  const regex = useRegex(usesRegex ? query : '', links) // a space at the end counts in a regex

  const shown = useMemo(() => {
    const find = (items, most) => search(typed, items.map((item) => ({ ...item.search, item })), most).map((r) => ({ ...r, item: r.item.item }))
    const web = typed && { name: 'Web', found: [{ item: { title: `Search the web for "${typed}"`, icon: 'open', run: () => onSearchWeb(typed) }, hits: [] }] }
    if (usesRegex || isFiltered) {
      const found = usesRegex ? regex.found : typed ? find(links) : links.map((item) => ({ item, hits: [] }))
      const count = `${found.length} ${found.length === 1 ? 'link' : 'links'}`
      const name = found.length > MOST_FILTERED ? `The first ${MOST_FILTERED} of ${count}` : count
      return [{ name, found: found.slice(0, MOST_FILTERED) }, ...(web && !usesRegex ? [web] : [])]
    }
    if (!typed) {
      return groups.filter((g) => g.first).map((g) => ({ name: g.name, found: g.items.slice(0, g.first).map((item) => ({ item, hits: [] })) }))
    }
    const results = groups
      .map((g) => ({ name: g.name, found: find(g.items, g.most) }))
      .filter((g) => g.found.length)
      .sort((a, b) => b.found[0].score - a.found[0].score)
    return [...results, web]
  }, [groups, links, typed, usesRegex, isFiltered, regex.found]) // eslint-disable-line react-hooks/exhaustive-deps
  const hint = regex.error || ((usesRegex || isFiltered) && !regex.isBusy && !shown[0].found.length ? 'No links found' : '')

  const all = shown.flatMap((g) => g.found)
  const current = Math.min(chosen, all.length - 1)

  useEffect(() => {
    listRef.current.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [current, shown])

  function pick(found) {
    if (!found || regex.isBusy) return // what is on screen is not yet what was asked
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
      <div className="palette-search">
        <input
          ref={inputRef}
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
        <button
          className={`icon-btn${hasFilters ? ' icon-btn--on' : ''}`}
          title={hasFilters ? 'Turn filters off' : 'Filter links'}
          aria-label="Filter links"
          aria-expanded={hasFilters}
          aria-controls={hasFilters ? 'palette-filters' : undefined}
          onMouseDown={(e) => e.preventDefault()} // the cursor stays in the search field
          onClick={() => { setHasFilters(!hasFilters); setChosen(0) }}
        >
          <Icon name="filter" />
        </button>
      </div>
      {hasFilters && (
        <SearchFilters
          filters={filters}
          isRegex={isRegex}
          boards={loaded}
          sites={sites}
          onChange={(change) => { setChosenFilters({ ...filters, ...change }); setChosen(0) }}
          onRegex={(on) => { setIsRegex(on); setChosen(0) }}
          onDone={() => inputRef.current.focus()}
        />
      )}
      <p className="palette-hint" role="status">{hint}</p>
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
