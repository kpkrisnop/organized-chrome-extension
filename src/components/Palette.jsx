import { useEffect, useMemo, useRef, useState } from 'react'
import { getHost } from '../utils/helpers'
import { foldAll, prepare, search } from '../utils/fuzzy'
import { isFiltering, makeFilter, NO_FILTERS, sitesOf } from '../utils/filters'
import { isRisky, WHY } from '../utils/page'
import { passageOf, searchPages, tidy } from '../utils/pageSearch'
import { mayReadInTab, textKey } from '../utils/pageText'
import Dialog from './Dialog'
import Icon from './Icon'
import SearchFilters from './SearchFilters'
import SiteIcon from './SiteIcon'
import { TABS_ABOUT } from './FillIn'
import useAllBoards from './useAllBoards'
import usePages from './usePages'
import useRegex from './useRegex'

const MOST_FILTERED = 100 // links on screen with a filter or a regex, and how many more each time
const count = (n) => `${n} ${n === 1 ? 'link' : 'links'}`
const NAMES = { card: 'On the card', page: 'Only in the page', similar: 'Similar titles' }

/** What can be found: { title, note, detail, url or icon, icons, run }. `other` is searched but not shown. */
const entry = (item, other = '') => ({ ...item, search: { title: prepare(item.title), other: prepare(other) } })

/** Search over everything. searchesText: also in the text of the pages. asksForText: offer that. commands: [{ title, icon, run }]. Each `on…` gets what was chosen. */
export default function Palette({ boards, boardId, lists, tabs, commands, searchesText, asksForText, isReading, isElsewhere, onOfferText, onReadInTabs, onStopReading, onOpenLink, onShowTab, onShowList, onSearchWeb, onClose }) {
  const [query, setQuery] = useState('')
  const [chosen, setChosen] = useState(0)
  const [hasFilters, setHasFilters] = useState(false) // the row is open. Closed, it keeps what was chosen but does nothing
  const [chosenFilters, setChosenFilters] = useState(NO_FILTERS)
  const [isRegex, setIsRegex] = useState(false)
  const [more, setMore] = useState({}) // how many of a group are on screen, by name
  const [showsUnread, setShowsUnread] = useState(false)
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
      { name: 'Links', items: loaded.flatMap(({ board, lists }) => lists.flatMap((list) => list.cards.map((card) => {
        const title = tidy(card.customTitle || card.title || card.url)
        const other = [card.title === title ? '' : card.title, card.customDescription, card.site?.name, card.site?.description, card.site?.author].filter(Boolean)
        return {
          ...entry({ title, detail: place(board, list), url: card.url, image: card.favIconUrl, run: () => onOpenLink(card.url) }, tidy([...other, card.url, list.title, board.name].join('\n'))),
          low: foldAll(tidy([title, ...other, card.url, list.title, board.name].join('\n'))),
          texts: { title, url: card.url, other: [...other, list.title, board.name].join('\n') },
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
  const pages = usePages(useMemo(() => groups[0].items.map((item) => item.url), [groups]), searchesText)
  // Links whose page is not there, or not all of it.
  const unread = useMemo(() => (pages ? links.flatMap((item) => {
    const page = pages.get(textKey(item.url))
    return page && !page.why ? [] : [{ item, why: page ? WHY[page.why] ?? WHY.failed : /^https?:/i.test(item.url) ? 'Not read yet' : WHY.notPage }]
  }) : []), [links, pages])
  const hasForTabs = useMemo(() => unread.some(({ item: { url } }) => mayReadInTab(pages?.get(textKey(url))) && !isRisky(url)), [unread, pages])
  const regex = useRegex(usesRegex ? query : '', links) // a space at the end counts in a regex

  const shown = useMemo(() => {
    const find = (items, most) => search(tidy(typed), items.map((item) => ({ ...item.search, item })), most).map((r) => ({ ...r, item: r.item.item }))
    /** A group that starts with some of what was found, and a line for more. */
    const partOf = (name, found, first) => {
      const most = more[name] ?? first
      const left = found.length - most
      const line = left > 0 && {
        item: { title: left > MOST_FILTERED ? `Show ${MOST_FILTERED} more` : `Show all ${found.length}`, icon: 'down', staysOpen: true, run: () => setMore({ ...more, [name]: most + Math.min(left, MOST_FILTERED) }) },
        hits: [],
      }
      return { name, found: [...found.slice(0, most), ...(line ? [line] : [])] }
    }
    if (usesRegex || (isFiltered && !typed)) {
      const found = usesRegex ? regex.found : links.map((item) => ({ item, hits: [] }))
      return [{ ...partOf('Links', found, MOST_FILTERED), title: count(found.length) }]
    }
    if (!typed) {
      return groups.filter((g) => g.first).map((g) => ({ name: g.name, found: g.items.slice(0, g.first).map((item) => ({ item, hits: [] })) }))
    }

    const byCard = find(links)
    const onCard = byCard.filter((f) => f.isExact)
    const inPage = pages ? searchPages(typed, links.map((item) => ({ card: item.low, page: pages.get(textKey(item.url)), item }))) : []
    const isInPage = new Set(inPage.map((f) => f.item.item))
    const similar = byCard.filter((f) => !f.isExact && !isInPage.has(f.item))
    const part = (name, found) => ({ ...partOf(name, found, 8), title: `${name} (${found.length})`, score: found[0]?.score, isExact: name !== NAMES.similar })
    const passages = part(NAMES.page, inPage.map(({ item, at }) => ({ item: item.item, hits: [], page: item.page, at })))
    const others = isFiltered ? [] : groups.slice(1).map((g) => {
      const found = find(g.items, g.most)
      return { name: g.name, found, score: found[0]?.score, isExact: found.some((f) => f.isExact) }
    })
    const cards = [part(NAMES.card, onCard), part(NAMES.similar, similar), ...others].filter((g) => g.found.length).sort((a, b) => b.score - a.score)
    return [
      ...cards.filter((g) => g.isExact),
      passages,
      ...(onCard.length || inPage.length ? [] : [{ name: 'None', isNone: true, found: [] }]),
      ...cards.filter((g) => !g.isExact), // guesses come after everything that has the words
      { name: 'Web', found: [{ item: { title: `Search the web for "${typed}"`, icon: 'open', run: () => onSearchWeb(typed) }, hits: [] }] },
    ]
  }, [groups, links, pages, typed, usesRegex, isFiltered, regex.found, more]) // eslint-disable-line react-hooks/exhaustive-deps
  const hint = regex.error || ((usesRegex || (isFiltered && !typed)) && !regex.isBusy && !shown[0].found.length ? 'No links found' : '')

  /** What is true when no link has the words: { title, about } */
  function nothing() {
    if (!searchesText) return { title: 'No link found', about: 'Titles, notes, website details and addresses were searched, but not the text of the pages.' }
    if (!pages) return { title: 'No link found yet', about: 'The text of your pages is still loading.' }
    const read = links.length - unread.length
    if (unread.length) return { title: 'No link found', about: `${read ? `${count(read)} ${read === 1 ? 'does' : 'do'} not have it. ` : ''}${read ? `${unread.length} ${unread.length === 1 ? 'other' : 'others'}` : count(unread.length)} could not be searched in full. Click the line below the results to see ${unread.length === 1 ? 'it' : 'them'}.` }
    return { title: `${isFiltered ? 'No link with these filters has' : 'You have no link with'} ${/\s/.test(typed) ? 'these words' : 'this word'}`, about: `${links.length === 1 ? 'The only link was' : `All ${links.length} links were`} searched in full, without the menus of their pages.` }
  }

  const all = shown.flatMap((g) => g.found)
  const current = Math.min(chosen, all.length - 1)

  useEffect(() => {
    listRef.current.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [current, shown])

  function pick(found) {
    if (!found || regex.isBusy) return // what is on screen is not yet what was asked
    if (!found.item.staysOpen) onClose()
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
          onChange={(e) => { setQuery(e.target.value); setChosen(0); setMore({}) }}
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
      {asksForText && (
        <div className="palette-offer">
          <p>
            Search can also look inside your pages. Their text is saved on this computer only. This includes pages you are signed in to, and it is not encrypted.
            Chrome asks for permission first.
          </p>
          <button className="btn btn--main" onClick={() => { onOfferText(true); inputRef.current.focus() }}>Turn on and read my links</button>
          <button className="btn" onClick={() => { onOfferText(false); inputRef.current.focus() }}>No thanks</button>
        </div>
      )}
      <p className="palette-hint" role="status">{hint}</p>
      <div className="palette-results" id="palette-results" role="listbox" aria-label="Results" ref={listRef} onMouseDown={(e) => e.preventDefault()}>
        {shown.map((group) => (group.isNone ? (
          <div key={group.name} className="palette-none" role="status">
            <b>{nothing().title}</b>
            <p>{nothing().about}</p>
          </div>
        ) : group.found.length > 0 && (
          <div key={group.name} role="group" aria-label={group.title ?? group.name}>
            <p className="palette-group">{group.title ?? group.name}</p>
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
                    ? <SiteIcon key={found.item.url} url={found.item.url} saved={found.item.image} />
                    : <Icon name={found.item.icon} size={16} />}
                  <span className="palette-title">
                    <Marked text={found.item.title} hits={found.hits} />
                    {found.page && <span className="palette-passage"><Marked {...passageOf(found.page, found.at, typed)} /></span>}
                  </span>
                  <span className="palette-detail">{found.item.detail}</span>
                </div>
              )
            })}
          </div>
        )))}
      </div>
      {searchesText && !usesRegex && links.length > 0 && (
        <div className="palette-cover">
          {pages ? (
            <button aria-expanded={showsUnread && unread.length > 0} disabled={!unread.length} onMouseDown={(e) => e.preventDefault()} onClick={() => setShowsUnread(!showsUnread)}>
              {unread.length > 0 && <Icon name={showsUnread ? 'down' : 'right'} size={12} />}
              {links.length - unread.length} of {count(links.length)} {typed ? 'searched' : 'can be searched'} in full{isReading ? '. Reading more, keep this tab open' : isElsewhere && '. Another page is reading more'}
            </button>
          ) : <p>Loading the text of your pages</p>}
          {showsUnread && (isReading || (hasForTabs && !isElsewhere)) && (
            <div className="palette-in-tabs">
              {isReading ? (
                <><p>Reading your pages.</p><button className="btn" onClick={onStopReading}>Stop</button></>
              ) : (
                <><p>{TABS_ABOUT}</p><button className="btn" onClick={onReadInTabs}>Read in tabs</button></>
              )}
            </div>
          )}
          {showsUnread && unread.length > 0 && (
            <ul>
              {unread.slice(0, more.Unread ?? MOST_FILTERED).map(({ item, why }) => (
                <li key={item.card.id}>
                  <SiteIcon url={item.url} saved={item.image} />
                  <span className="palette-title">{item.title}</span>
                  <em>{why}</em>
                  <button className="btn" aria-label={`Open ${item.title}`} onClick={item.run}>Open</button>
                </li>
              ))}
              {unread.length > (more.Unread ?? MOST_FILTERED) && (
                <li><button className="btn" onClick={() => setMore({ ...more, Unread: (more.Unread ?? MOST_FILTERED) + MOST_FILTERED })}>Show more</button></li>
              )}
            </ul>
          )}
        </div>
      )}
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
