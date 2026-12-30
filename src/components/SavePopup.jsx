import { useEffect, useRef, useState } from 'react'
import { addCard, addList, addSite, moveCard, removeCard, removeList, renameList } from '../utils/boardEdits'
import { generateId, isSamePage, keepAdded, listOfTabs, makeCard, usesHttp } from '../utils/helpers'
import { withoutCount } from '../utils/page'
import { saveText } from '../utils/pageText'
import { canReadSites, pageOfTab, READ_BEFORE_CLOSE_MS } from '../utils/site'
import { loadActiveBoard, loadBoards, loadConnection, loadLists, loadSettings, loadTheme, updateLists, updateSettings } from '../utils/storage'
import { tabsOfWindow, toClose } from '../utils/tabs'
import { findPlace } from './SaveToControl'
import SitePreview from './SitePreview'
import useSystemTheme from './useSystemTheme'
import '../styles/global.css'

/** All that the window shows: { tab, tabs, boards: [{ id, name, lists, isConnected }], settings, theme, place } */
async function load() {
  const [[tab], tabs, boards, active, settings, theme] = await Promise.all([
    chrome.tabs.query({ active: true, currentWindow: true }), tabsOfWindow(), loadBoards(), loadActiveBoard(), loadSettings(), loadTheme(),
  ])
  const all = await Promise.all(boards.map(async (board) => {
    const [lists, connection] = await Promise.all([loadLists(board.id), loadConnection(board.id)])
    // A board without collections gets its first one with the link.
    return { ...board, lists: lists?.length ? lists : [{ id: generateId(), title: 'My links', cards: [] }], isConnected: !!connection }
  }))
  const fixed = settings.saveTo && findPlace(all, settings.saveTo)
  if (fixed) return { tab, tabs, boards: all, settings, theme, place: { boardId: fixed.board.id, listId: fixed.list.id } }
  // The place used last, or what is left of it.
  const board = all.find((b) => b.id === settings.lastTarget?.boardId) ?? all.find((b) => b.id === active) ?? all[0]
  const list = board.lists.find((l) => l.id === settings.lastTarget?.listId) ?? board.lists[0]
  return { tab, tabs, boards: all, settings, theme, place: { boardId: board.id, listId: list.id } }
}

export default function SavePopup() {
  const [data, setData] = useState(null)
  const system = useSystemTheme()

  useEffect(() => { load().then(setData) }, [])
  useEffect(() => {
    if (data) document.documentElement.setAttribute('data-theme', data.theme === 'system' ? system : data.theme)
  }, [data, system])

  return data && <Save {...data} />
}

const count = (tabs) => `${tabs.length} ${tabs.length === 1 ? 'tab' : 'tabs'}`

function Save({ tab, tabs, boards, settings, place: first }) {
  const [site, setSite] = useState(undefined)
  const [title, setTitle] = useState(() => withoutCount(tab.title, tab.url))
  const [note, setNote] = useState('')
  const [place, setPlace] = useState(first)
  const [card, setCard] = useState(null) // the link, once it is saved
  const [saved, setSaved] = useState(null) // the collection, when the whole window was saved
  const [error, setError] = useState('')
  const [isBusy, setIsBusy] = useState(false)
  const textRef = useRef(undefined) // the text of the page; it is only kept when the link is saved
  const savedAt = useRef(null) // { boardId, cardId }: details that come later still go there

  const board = boards.find((b) => b.id === place.boardId)
  const list = board.lists.find((l) => l.id === place.listId)
  const earlier = boards.flatMap((b) => b.lists.map((l) => ({ board: b, list: l })))
    .find((at) => at.list.cards.some((c) => isSamePage(c.url, tab.url)))

  // Chrome does not let us read its own pages, its store and PDFs. Those are saved with title and link only.
  useEffect(() => {
    if (!usesHttp(tab.url)) return
    canReadSites().then((may) => pageOfTab(tab, { mayDownload: settings.siteDetails || settings.pageText, wantsText: may && settings.pageText === true })).then(({ site: found, title: better, text }) => {
      textRef.current = text
      if (savedAt.current) saveText(tab.url, text).catch(() => {})
      setSite(found)
      setTitle((now) => (now === withoutCount(tab.title, tab.url) ? better : now)) // not when it was typed meanwhile
      const at = savedAt.current
      if (found && at) updateLists(at.boardId, (stored) => addSite(at.cardId, tab.url, found)(stored ?? []))
    }).catch(() => {})
  }, [tab])

  async function act(work) {
    setIsBusy(true)
    setError('')
    try {
      await work()
    } catch (e) {
      setError(`This change was not saved. Try again. Chrome says: ${e.message}`)
    }
    setIsBusy(false)
  }

  /* The collection can be new, or deleted since the window opened. The link needs it, so it comes along. */
  const addTo = (to, item, at) => (stored) => {
    const target = boards.find((b) => b.id === to.boardId).lists.find((l) => l.id === to.listId)
    return addCard(target.id, item, at)(addList({ ...target, cards: [] })(stored ?? []))
  }

  const save = (e) => {
    e.preventDefault()
    act(async () => {
      const item = {
        ...makeCard(tab.url, { title, note }),
        title: withoutCount(tab.title, tab.url) || tab.url,
        ...(tab.favIconUrl && { favIconUrl: tab.favIconUrl }),
        ...(site && { site }),
      }
      await updateLists(place.boardId, addTo(place, item, settings.newLinksAt))
      savedAt.current = { boardId: place.boardId, cardId: item.id }
      saveText(tab.url, textRef.current).catch(() => {})
      setCard(item)
      updateSettings({ lastTarget: place }).catch(() => {})
    })
  }

  const move = (to) => act(async () => {
    if (to.boardId === place.boardId) {
      await updateLists(to.boardId, (stored) => moveCard(card.id, to.listId, null)(addTo(to, card)(stored)))
    } else {
      // First there, then away here: when it stops in between, the link is there twice, not gone.
      const stored = (await loadLists(place.boardId))?.flatMap((l) => l.cards).find((c) => c.id === card.id) ?? card
      const moved = { ...stored, ...keepAdded(stored), id: generateId() } // an id belongs to one board, and to one row in its database
      await updateLists(to.boardId, addTo(to, moved))
      await updateLists(place.boardId, (all) => removeCard(card.id)(all ?? []))
      savedAt.current = { boardId: to.boardId, cardId: moved.id }
      setCard(moved)
    }
    setPlace(to)
    updateSettings({ lastTarget: to }).catch(() => {})
  })

  const undo = () => act(async () => {
    savedAt.current = null
    await updateLists(place.boardId, (stored) => removeCard(card.id)(stored ?? []))
    setCard(null)
  })

  /** What the tabs of a saved window say, for those that Chrome lets us read. */
  async function readTabs({ cards }) {
    const wantsText = settings.pageText === true
    if ((!wantsText && !settings.siteDetails) || !(await canReadSites())) return
    // One tab that never finishes loading must not hold up the others.
    const pages = await Promise.all(cards.map((c, i) => Promise.race([
      pageOfTab(tabs[i], { wantsText }).then(async (page) => { await saveText(c.url, page?.text); return page }).catch(() => undefined),
      new Promise((resolve) => { setTimeout(resolve, READ_BEFORE_CLOSE_MS - 1000) }),
    ])))
    if (settings.siteDetails) await updateLists(place.boardId, (stored) => cards.reduce((lists, c, i) => (pages[i]?.site ? addSite(c.id, c.url, pages[i].site)(lists) : lists), stored ?? []))
  }

  const closes = settings.closeSavedTabs && toClose(tabs).length > 0
  const saveWindow = () => act(async () => {
    const item = listOfTabs(tabs)
    await updateLists(place.boardId, (stored) => addList(item, 0)(stored ?? []))
    const reading = readTabs(item).catch(() => {})
    if (closes) {
      await Promise.race([reading, new Promise((resolve) => { setTimeout(resolve, READ_BEFORE_CLOSE_MS) })])
      // The board takes over: it asks for the name and has the Undo. This window goes away with its tab, so both are sent at once.
      const { id } = await chrome.tabs.create({ url: `index.html#${new URLSearchParams({ board: place.boardId, list: item.id, closed: 1 })}`, active: false })
      await Promise.all([chrome.tabs.update(id, { active: true }), chrome.tabs.remove(toClose(tabs))])
      return window.close()
    }
    setSaved(item)
  })

  // Not through act(): that turns the buttons off, and a click on one of them is what often ends the typing.
  const renaming = useRef(null)
  const rename = async (e) => {
    const name = e.target.value.trim()
    if (!name || name === saved.title) return
    try {
      await updateLists(place.boardId, (stored) => renameList(saved.id, name)(stored ?? []))
      setSaved((list) => list && { ...list, title: name })
    } catch (e) {
      setError(`The name was not saved. Chrome says: ${e.message}`)
    }
  }

  const undoWindow = () => act(async () => {
    await updateLists(place.boardId, (stored) => removeList(saved.id)(stored ?? []))
    setSaved(null)
  })

  async function show() {
    await renaming.current // closing the window would cut it off
    const at = saved ? { list: saved.id } : { card: card.id }
    await chrome.tabs.create({ url: `index.html#${new URLSearchParams({ board: place.boardId, ...at })}` })
    window.close()
  }

  const places = (
    <>
      {boards.length > 1 && (
        <select
          className="settings-field"
          aria-label="Board"
          disabled={isBusy}
          value={place.boardId}
          onChange={(e) => {
            const to = { boardId: e.target.value, listId: boards.find((b) => b.id === e.target.value).lists[0].id }
            if (card) move(to)
            else setPlace(to)
          }}
        >
          {boards.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
      )}
      <select
        className="settings-field"
        aria-label="Collection"
        disabled={isBusy}
        value={place.listId}
        onChange={(e) => {
          const to = { ...place, listId: e.target.value }
          if (card) move(to)
          else setPlace(to)
        }}
      >
        {board.lists.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}
      </select>
    </>
  )

  const problem = error && <p className="settings-error" role="alert">{error}</p>

  const later = board.isConnected && <p className="settings-hint">This goes to Notion when a New Tab page shows this board.</p>

  if (saved) {
    return (
      <div className="popup-body">
        <h1 role="status">Saved {count(saved.cards)} to {board.name}</h1>
        <label className="settings-label" htmlFor="popup-name">Collection name</label>
        <input
          id="popup-name"
          className="settings-field"
          defaultValue={saved.title}
          autoFocus
          onFocus={(e) => e.target.select()}
          onBlur={(e) => { renaming.current = rename(e) }}
          onKeyDown={(e) => { if (e.key === 'Enter') e.target.blur() }}
        />
        {later}
        {problem}
        <div className="settings-actions">
          <button className="btn" onClick={undoWindow} disabled={isBusy}>Undo</button>
          <span className="settings-space" />
          <button className="btn btn--main" onClick={show} disabled={isBusy}>Show on board</button>
        </div>
      </div>
    )
  }

  if (card) {
    return (
      <div className="popup-body">
        <h1 role="status">Saved to {list.title}</h1>
        <p className="settings-hint">{card.customTitle}</p>
        <p className="settings-label">Move to</p>
        <div className="popup-places">{places}</div>
        {later}
        {problem}
        <div className="settings-actions">
          <button className="btn" onClick={undo} disabled={isBusy}>Undo</button>
          <span className="settings-space" />
          <button className="btn btn--main" onClick={show} disabled={isBusy} autoFocus>Show on board</button>
        </div>
      </div>
    )
  }

  return (
    <form className="popup-body" onSubmit={save}>
      {site
        ? <SitePreview url={tab.url} site={site} showPicture={settings.showPictures} />
        : <p className="popup-link">{tab.url}</p>}
      {earlier && <p className="link-dialog-saved" role="status">Already saved in {boards.length > 1 ? `${earlier.board.name} › ` : ''}{earlier.list.title}</p>}
      <label className="settings-label" htmlFor="popup-title">Title</label>
      <input id="popup-title" className="settings-field" value={title} onChange={(e) => setTitle(e.target.value)} />
      <label className="settings-label" htmlFor="popup-note">Note</label>
      <textarea id="popup-note" className="settings-field" rows={2} autoFocus value={note} onChange={(e) => setNote(e.target.value)} placeholder="Why did you save this? Search finds it too." />
      <p className="settings-label">Where</p>
      <div className="popup-places">{places}</div>
      {problem}
      <div className="settings-actions">
        <button className="btn btn--main popup-save" disabled={isBusy}>Save to {list.title}</button>
      </div>
      {tabs.length > 1 && (
        <button className="popup-window" type="button" onClick={saveWindow} disabled={isBusy}>
          Save all {count(tabs)} of this window as a collection{closes && ' and close them'}
        </button>
      )}
    </form>
  )
}
