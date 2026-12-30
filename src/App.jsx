import { useState, useEffect, useMemo, useRef, useCallback } from 'react'
import {
  DndContext,
  DragOverlay,
  MeasuringStrategy,
  PointerSensor,
  useSensor,
  useSensors,
  pointerWithin,
  closestCorners,
} from '@dnd-kit/core'
import { arrayMove } from '@dnd-kit/sortable'
import Icon from './components/Icon'
import Navbar from './components/Navbar'
import Board from './components/Board'
import Sidebar, { CANCEL } from './components/Sidebar'
import ImportScreen from './components/ImportScreen'
import Offer from './components/Offer'
import UndoToast from './components/UndoToast'
import OrderDialog from './components/OrderDialog'
import TabsDialog from './components/TabsDialog'
import TopNote from './components/TopNote'
import useLinkCounts from './components/useLinkCounts'
import SelectionBar from './components/SelectionBar'
import Palette from './components/Palette'
import LinkDialog from './components/LinkDialog'
import useSystemTheme from './components/useSystemTheme'
import Settings from './components/Settings'
import SiteIcon, { GoogleIcons } from './components/SiteIcon'
import { cardOfTab, generateId, isMac, knownColor, listOfTabs, makeCard, usesHttp } from './utils/helpers'
import {
  addBoards, connectionKey, deleteBoard, listsKey, loadActiveBoard, loadBoards, loadConnection, loadLists,
  loadSettings, loadCollapsed, loadLook, loadSort, loadStatus, loadTheme, onStorageChange, removeOldBackup, saveActiveBoard, saveTheme, SETTINGS_KEY, statusKey, THEME_KEY,
  updateBoards, updateCollapsed, updateLists, updateLook, updateSettings, updateSort, viewKey,
} from './utils/storage'
import {
  addCard, addList, addSite, colorList, editCard, insertList, moveCard, moveCards, moveCardsBack, moveList, moveListToEdge, nameCard, orderCards, orderLists, placesOf,
  removeCard, removeCards, removeList, renameList, restoreCard, restoreCards, restoreList, starCard,
} from './utils/boardEdits'
import { DEFAULTS, LAYOUTS, SIZES, withDefaults } from './utils/settings'
import { chooseOwnLook, NO_LOOK, withLook } from './utils/look'
import { chooseOwnSort, chooseSort, MANUAL, SORTS, sortBoard, sortOf, withSort } from './utils/sort'
import { syncBoard } from './utils/sync'
import { fillIn, readInTabs } from './utils/fillIn'
import { countLinks } from './utils/importPlan'
import { titleOf, WHY } from './utils/page'
import { onOtherReading, readAlone } from './utils/reading'
import { noteOf } from './utils/topNote'
import { lacksText, loadTexts, removeText, saveText, textKey, sweepTexts } from './utils/pageText'
import { askToReadSites, canReadSites, loadPage, onSitePermission, pageOfTab, READ_BEFORE_CLOSE_MS, stopReadingSites, textOfOpened, titleOfOpenTab } from './utils/site'
import { askToNameGroups, closeTabs, isBrowserPage, openGroup, openLink, reopen, searchWeb, showTab, tabsOfWindow } from './utils/tabs'
import './styles/global.css'

const SYNC_DEBOUNCE_MS = 3_000
const ASK_ABOVE = 15 // links to open at once
const SYNC_EVERY_MS = 60_000
const SWEEP_AFTER_MS = 10_000
const READS = ['siteDetails', 'pageText'] // the settings that read websites
// The collections become one line when one of them is dragged, so their places are measured again.
const MEASURING = { droppable: { strategy: MeasuringStrategy.Always } }
const AUTO_SCROLL = { layoutShiftCompensation: false } // Board does this, also where it cannot scroll

/** A key by what it types, or by its place when the keyboard types no Latin letters there, such as a Thai one. */
const isKey = (e, key, code) => e.key.toLowerCase() === key || (e.code === code && !/^[ -~]$/.test(e.key))

const listElement = (listId) => document.getElementById(`list-${listId}`)

/** Scrolls to a collection, or to one card in it, and lights it up, once React has drawn it. */
function reveal(listId, block = 'nearest', cardId) {
  setTimeout(() => {
    const element = cardId ? document.getElementById(`card-${cardId}`) : listElement(listId)
    element?.scrollIntoView({ block })
    element?.animate([{ borderColor: 'var(--accent)' }, { borderColor: 'var(--accent)', offset: 0.5 }], 1600)
  })
}

/** The collections can be scrolled behind the top bar, where nobody means to drop on them. */
function isOverBoard(at) {
  const { left, right, top, bottom } = document.querySelector('.board').getBoundingClientRect()
  return Boolean(at) && at.x >= left && at.x <= right && at.y >= top && at.y <= bottom
}

/** The first collection of which more than the header can be seen. */
function topmostList(lists) {
  const top = document.querySelector('.board').getBoundingClientRect().top + 60
  return lists.find((l) => listElement(l.id)?.getBoundingClientRect().bottom > top) ?? lists[0]
}

export default function App() {
  const [boards, setBoards] = useState([])
  const [boardId, setBoardId] = useState(null)
  const [lists, setLists] = useState(null) // null while a board is loading
  const [collapsed, setCollapsed] = useState([]) // ids of collections, kept on this computer only
  const [sort, setSort] = useState(MANUAL) // how it is shown on this computer; `lists` is always in the manual order
  const [look, setLook] = useState(NO_LOOK) // the collections with a layout or size of their own, also on this computer only
  const [preview, setPreview] = useState(null) // the board as it looks during a card drag; not saved
  const [asked, setAsked] = useState(null) // an order made by hand in something sorted, while its question is open; see changeOrder
  const [activeTabs, setActiveTabs] = useState([])
  const [windowId, setWindowId] = useState(null) // the window this page is in
  const [theme, setTheme] = useState(() => localStorage.getItem(THEME_KEY) ?? 'system') // light, dark or system
  const systemTheme = useSystemTheme()
  const shownTheme = theme === 'system' ? systemTheme : theme
  const [preferences, setPreferences] = useState(DEFAULTS) // see utils/settings.js
  const [activeItem, setActiveItem] = useState(null) // { type, label, url, icon }, and { id, top } for a collection
  const [undoAction, setUndoAction] = useState(null) // { message, undo }, { message, label, run }, or { message, label, closed } after the tabs of a new collection were closed
  const [newListId, setNewListId] = useState(null) // the collection that was just made: its name is typed first
  const [link, setLink] = useState(null) // { listId, card, focus } while its dialog is open; without a card for a new link
  const [picked, setPicked] = useState([]) // ids of the selected cards, also of those that are gone by now
  const [isSearching, setIsSearching] = useState(false)
  const [settings, setSettings] = useState(null) // { topic, boardId, isNew } while the window is open
  const [connection, setConnection] = useState(null)
  const [syncStatus, setSyncStatus] = useState({})
  const [progress, setProgress] = useState({}) // by board id: { done, total } while this tab syncs it

  const shownLists = useMemo(
    () => lists && (asked ? sortBoard(asked.edit(lists), asked.changeSort(sort)) : sortBoard(preview ?? lists, sort)),
    [preview, lists, sort, asked],
  )

  // Another tab or a sync can delete a selected card.
  const selected = useMemo(() => (picked.length && lists ? lists.flatMap((l) => l.cards).filter((c) => picked.includes(c.id)).map((c) => c.id) : []), [picked, lists])
  const lastPicked = useRef(null) // where a Shift-click starts

  const boardRef = useRef(null)
  const unsaved = useRef({ edits: 0 }) // edits of this tab on their way to storage; a new object per opened board

  /* ── Init ───────────────────────────────────────────────────────────────── */
  useEffect(() => {
    async function init() {
      removeOldBackup().catch(() => {}) // the board opens all the same; the next start tries again
      const [savedBoards, active, savedTheme, savedPreferences] = await Promise.all([
        loadBoards(),
        loadActiveBoard(),
        loadTheme(),
        loadSettings(),
      ])
      setTheme(savedTheme)
      setPreferences(savedPreferences)
      setBoards(savedBoards)
      // The save window links to a card: index.html#board=…&card=… (or list=…)
      const asked = new URLSearchParams(location.hash.slice(1))
      const id = [asked.get('board'), active].find((id) => savedBoards.some((b) => b.id === id)) ?? savedBoards[0].id
      const list = location.hash && (await loadLists(id))?.find((l) => l.id === asked.get('list') || l.cards.some((c) => c.id === asked.get('card')))
      if (location.hash) history.replaceState(null, '', location.pathname) // a reload does not jump again
      if (list) await updateCollapsed(id, (old) => old.filter((l) => l !== list.id))
      await openBoard(id)
      if (list) reveal(list.id, asked.has('card') ? 'center' : 'start', asked.get('card'))
      if (list && asked.has('closed')) { // the save window closed the tabs, and itself with them
        setNewListId(list.id)
        setUndoAction(savedAndClosed(list))
      }
    }
    init()
  }, [])

  async function openBoard(id, { leavesDeleted = false } = {}) {
    if (!leavesDeleted && boardRef.current && boardRef.current !== id) sync(boardRef.current) // edits that still waited for the debounce
    boardRef.current = id
    unsaved.current = { edits: 0 }
    setBoardId(id)
    setLists(null)
    setPreview(null)
    setAsked(null)
    setUndoAction(null)
    setLink(null)
    setPicked([])
    setNewListId(null) // coming back to a board does not ask for the name again
    saveActiveBoard(id)
    const [savedLists, savedCollapsed, savedSort, savedLook, savedConnection, savedStatus] =
      await Promise.all([loadLists(id), loadCollapsed(id), loadSort(id), loadLook(id), loadConnection(id), loadStatus(id)])
    if (boardRef.current !== id) return
    setLists(savedLists ?? [])
    setCollapsed(savedCollapsed)
    setSort(savedSort)
    setLook(savedLook)
    setConnection(savedConnection)
    setSyncStatus(savedStatus)
  }

  /* Storage is the truth: another tab or a sync can change the board too. */
  useEffect(() => onStorageChange((changes) => {
    if (changes[THEME_KEY]) setTheme(changes[THEME_KEY].newValue ?? 'light')
    if (changes[SETTINGS_KEY]) setPreferences(withDefaults(changes[SETTINGS_KEY].newValue))
    const id = boardRef.current
    if (!id) return
    if (changes.organized_boards) {
      const all = changes.organized_boards.newValue
      setBoards(all)
      if (!all.some((b) => b.id === id)) return openBoard(all[0].id, { leavesDeleted: true })
    }
    if (changes[viewKey(id)]) {
      setCollapsed(changes[viewKey(id)].newValue?.collapsed ?? [])
      setSort(withSort(changes[viewKey(id)].newValue?.sort))
      setLook(withLook(changes[viewKey(id)].newValue?.look))
    }
    if (changes[connectionKey(id)]) setConnection(changes[connectionKey(id)].newValue ?? null)
    if (changes[statusKey(id)]) setSyncStatus(changes[statusKey(id)].newValue ?? {})
    if (changes[listsKey(id)] && !unsaved.current.edits) setLists(changes[listsKey(id)].newValue ?? [])
  }), [])

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', shownTheme)
    localStorage.setItem(THEME_KEY, theme) // a copy for public/theme.js, which cannot wait for chrome.storage
  }, [theme, shownTheme])

  useEffect(() => {
    if (typeof chrome === 'undefined' || !chrome.tabs) return

    function refreshTabs() {
      chrome.windows.getCurrent().then((here) => setWindowId(here.id)) // this page can be dragged to another one
      chrome.tabs.query({}, (tabs) => {
        setActiveTabs(
          tabs.filter((t) => !isBrowserPage(t.url))
        )
      })
    }

    refreshTabs()

    chrome.tabs.onCreated.addListener(refreshTabs)
    chrome.tabs.onRemoved.addListener(refreshTabs)
    chrome.tabs.onAttached.addListener(refreshTabs)
    chrome.tabs.onUpdated.addListener((_, changeInfo) => {
      if (changeInfo.status === 'complete' || changeInfo.title !== undefined) refreshTabs()
    })

    return () => {
      chrome.tabs.onCreated.removeListener(refreshTabs)
      chrome.tabs.onRemoved.removeListener(refreshTabs)
      chrome.tabs.onAttached.removeListener(refreshTabs)
      chrome.tabs.onUpdated.removeListener(refreshTabs)
    }
  }, [])

  /* ── Notion ──────────────────────────────────────────────────────────────── */
  const sync = useCallback(async (id, options) => {
    await syncBoard(id, {
      ...options,
      onProgress: (done, total) => {
        setProgress((all) => ({ ...all, [id]: done === null ? null : { done, total } }))
      },
    })
  }, [])

  /* For an edit of a board that may not be the open one. The open board does this by itself, see below. */
  const waiting = useRef({})
  function syncSoon(id) {
    clearTimeout(waiting.current[id])
    waiting.current[id] = setTimeout(() => sync(id), SYNC_DEBOUNCE_MS)
  }

  const conn = connection?.conn
  const isLoaded = lists !== null

  // Read Notion when the board opens, when the tab is shown again, and every minute while it is visible.
  useEffect(() => {
    if (!conn || !isLoaded) return
    const run = () => { if (document.visibilityState === 'visible') sync(boardId) }
    run()
    const timer = setInterval(run, SYNC_EVERY_MS)
    document.addEventListener('visibilitychange', run)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', run)
    }
  }, [conn, isLoaded, boardId, sync])

  // Send edits once they settle. What a sync itself brought in leaves nothing to send, so this does not loop.
  useEffect(() => {
    if (!conn || !lists) return
    const timer = setTimeout(() => sync(boardId), SYNC_DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [conn, lists, boardId, sync])

  /* ── Helpers ─────────────────────────────────────────────────────────────── */
  /* Shows the edit at once, then applies the same edit to what is stored. Gives true once it is. */
  async function commit(edit) {
    const id = boardId
    const mine = unsaved.current
    setLists(edit)
    mine.edits++
    try {
      await updateLists(id, (stored) => edit(stored ?? []))
      return true
    } catch (e) {
      alert(`This change was not saved. Chrome says: ${e.message}\n\nThe board goes back to what was saved last.`)
      if (unsaved.current === mine) setLists((await loadLists(id)) ?? [])
    } finally {
      if (--mine.edits === 0) {
        const stored = await loadLists(id)
        if (stored && unsaved.current === mine && !mine.edits) setLists(stored)
      }
    }
  }

  function findListIdByCardId(cardId) {
    for (const list of lists) {
      if (list.cards.some((c) => c.id === cardId)) return list.id
    }
    return null
  }

  /* ── Handlers ────────────────────────────────────────────────────────────── */
  /**
   * boards: [{ name, lists, to }]. to: the id of the board it replaces, or null for a new one.
   * Gives { done: [{ id, name, links, isNew }], error }. A new board is not sent anywhere, because it has no connection.
   */
  async function handleImport(imported) {
    const done = []
    const finish = (result) => { noteImport(done.map((d) => d.id)); return result }
    const add = ({ id, name, lists }, isNew) => done.push({ id, name, links: countLinks(lists), isNew })
    try {
      const fresh = imported.filter((b) => !b.to)
      if (fresh.length) for (const board of await addBoards(fresh)) add(board, true)
      for (const { to, lists } of imported.filter((b) => b.to)) {
        const board = (await loadBoards()).find((b) => b.id === to)
        if (!board) throw new Error('The board to replace was deleted meanwhile.')
        await updateLists(to, () => lists)
        add({ ...board, lists }, false)
        if (to === boardRef.current) setUndoAction(null) // it belongs to the board as it was. The change shows, and that sends it
        else sync(to)
      }
      return finish({ done })
    } catch (e) {
      const missed = imported.filter((b) => !done.some((d) => (b.to ? d.id === b.to : d.isNew))).map((b) => `“${b.name}”`).join(', ')
      return finish({ done, error: `Not saved: ${missed}. The reason: ${e.message}` })
    }
  }

  /** The line about tabs in the top bar was closed. It may come back for the links of these boards, see topNote.js. */
  async function noteImport(ids) {
    try {
      const { tabsNote, importedSince } = await loadSettings()
      if (!tabsNote && ids.length) await updateSettings({ importedSince: [...importedSince.filter((i) => !ids.includes(i.board)), ...ids.map((board) => ({ board, at: Date.now() }))] })
    } catch { /* the line stays closed */ }
  }

  /** On the welcome page: the first board fills the empty one that is open, and the others are new. */
  async function handleFirstImport(imported) {
    const id = boardId
    if (preferences.pageText === null) setOffer({ count: imported.reduce((sum, b) => sum + countLinks(b.lists), 0) }) // it shows when the board is no longer empty
    const [first, ...rest] = imported
    let isEmpty
    try {
      await updateLists(id, (stored) => {
        isEmpty = !stored?.length // another tab can have filled it meanwhile
        return isEmpty ? first.lists : stored
      })
      if (isEmpty) await noteImport([id])
      if (isEmpty && !(await loadConnection(id))) await handleRenameBoard(id, first.name.trim() || 'Imported links')
    } catch (e) {
      if (!isEmpty || !(await loadLists(id))?.length) return { done: [], error: `Chrome says: ${e.message}` }
      alert(`The links are imported, but the board did not get its name. Chrome says: ${e.message}`)
    }
    const others = isEmpty ? rest : imported
    const { error } = others.length ? await handleImport(others) : {}
    if (error) alert(`Not everything was imported. ${error}`)
    else setUndoAction({ message: imported.length === 1 ? `Imported ${someLinks(countLinks(first.lists))}` : `Imported ${imported.length} boards. Switch between them at the top` })
    return { done: [], error }
  }

  function handleStartEmpty() {
    if (preferences.pageText === null) setOffer({ count: 0 })
    commit(() => [{ id: generateId(), title: 'My links', cards: [] }])
  }

  async function handleOpenBoard(id) {
    closeSettings()
    if (id !== boardRef.current) await openBoard(id)
  }

  async function handleAddBoard() {
    const names = new Set(boards.map((b) => b.name))
    let name = 'New board'
    for (let n = 2; names.has(name); n++) name = `New board ${n}`
    const board = { id: generateId(), name }
    const list = { id: generateId(), title: 'Untitled', cards: [] }
    setBoards(await updateBoards((all) => [...all, board]))
    await updateLists(board.id, () => [list])
    await openBoard(board.id)
    // Made in Settings, the board is named there. Anywhere else the first thing to name is its collection.
    if (settings) setSettings({ topic: 'boards', boardId: board.id, isNew: true })
    else setNewListId(list.id)
  }

  async function handleRenameBoard(id, name) {
    const rename = (all) => all.map((b) => (b.id === id ? { ...b, name } : b))
    setBoards(rename)
    await updateBoards(rename)
  }

  async function handleDeleteBoard(id) {
    try {
      const left = await deleteBoard(id)
      setBoards(left)
      if (boardRef.current === id) await openBoard(left[0].id, { leavesDeleted: true })
    } catch (e) {
      alert(`The board was not deleted. ${e.message}`)
    }
  }

  /* Website details need a permission, which can also be taken away on Chrome's own page. */
  const [maySites, setMaySites] = useState(false)
  useEffect(() => {
    canReadSites().then(setMaySites)
    return onSitePermission(setMaySites)
  }, [])
  const shownSettings = { ...preferences }
  for (const name of READS) if (preferences[name] === true) shownSettings[name] = maySites
  const wantsText = shownSettings.pageText === true

  // Texts of links that are gone. Not at once: the board comes first.
  useEffect(() => {
    const timer = setTimeout(async () => {
      try {
        const all = await Promise.all((await loadBoards()).map((b) => loadLists(b.id)))
        await sweepTexts(all.flatMap((lists) => lists ?? []).flatMap((l) => l.cards).map((c) => c.url))
      } catch { /* the next start tries again */ }
    }, SWEEP_AFTER_MS)
    return () => clearTimeout(timer)
  }, [])

  /** names: from READS. They share one permission, which goes when the last of them is turned off. Gives true when they are on. */
  async function handleReading(names, isOn) {
    try {
      const others = READS.filter((name) => !names.includes(name) && preferences[name] === true)
      const given = isOn && (await askToReadSites())
      if (!isOn && !others.length) await stopReadingSites()
      setMaySites(given || (!isOn && others.length > 0 && maySites))
      const changes = Object.fromEntries(names.map((name) => [name, given]))
      if (!maySites) for (const name of others) changes[name] = false // it was off on screen, and this permission is not for it
      setPreferences((all) => ({ ...all, ...changes }))
      await updateSettings(changes)
      return given
    } catch (e) {
      alert(`This setting was not changed. Chrome says: ${e.message}`)
    }
  }

  /* Details for links that were saved without them. It goes on when Settings is closed. */
  const [fill, setFill] = useState(null) // { done, total, pictures, sites, texts, full, inTabs, wantsText, isRunning, isStopping, error }
  const [seenFill, setSeenFill] = useState(null) // the `fill` whose result was closed in the top bar
  const [offer, setOffer] = useState(null) // { count, isReading, isLater }: the page after the welcome page, isLater when it is opened from the top bar
  const stopFill = useRef(null)
  function stopReading() {
    stopFill.current?.abort()
    setFill((last) => (last?.isRunning ? { ...last, isStopping: true } : last)) // its tabs still have to close
  }

  const [isElsewhere, setIsElsewhere] = useState(false) // another page of Tabonize is reading
  useEffect(() => onOtherReading(setIsElsewhere), [])

  /* The line in the top bar. The count waits until the board is there, and rests while something is read. */
  const [asksTabs, setAsksTabs] = useState(0) // how many links, while it is asked if they may open in tabs
  const wasLoaded = useRef(false)
  if (isLoaded) wasLoaded.current = true
  const wantsCount = preferences.pageText === null ? preferences.offerNote : wantsText && (preferences.tabsNote || preferences.importedSince.length > 0)
  const counts = useLinkCounts(wasLoaded.current && !fill?.isRunning && !isElsewhere && wantsCount, wantsText)
  const note = useMemo(
    () => noteOf({ fill, isSeen: seenFill === fill, isElsewhere, settings: preferences, mayRead: wantsText, counts }),
    [fill, seenFill, isElsewhere, preferences, wantsText, counts],
  )
  const closeNote = useCallback(() => {
    if (note?.kind === 'done') return setSeenFill(fill)
    const changes = note?.kind === 'offer' ? { offerNote: false } : { tabsNote: false, importedSince: [] }
    setPreferences((all) => ({ ...all, ...changes }))
    updateSettings(changes).catch((e) => alert(`This setting was not saved. Chrome says: ${e.message}`))
  }, [note, fill])

  async function handleFillIn() {
    const wants = { details: Boolean(shownSettings.siteDetails), text: wantsText }
    // Right after the click, so Chrome may ask.
    if (!wants.details && !wants.text) wants.details = await handleReading(['siteDetails'], true)
    await readOldLinks(wants)
  }

  /** The answer to the page after the welcome page. names: what is turned on. The others are answered too, so nothing asks again. */
  async function handleOffer(names) {
    const isOn = names.length > 0 && (await handleReading(names, true)) // first, because Chrome only asks right after the click
    const others = Object.fromEntries(READS.filter((name) => (isOn ? !names.includes(name) : preferences[name] === null)).map((name) => [name, false]))
    setPreferences((all) => ({ ...all, ...others }))
    updateSettings(others).catch(() => {}) // then it asks once more
    if (names.length && !isOn) setUndoAction({ message: 'Nothing was turned on. You can do it later in Settings' })
    if (!isOn || !offer.count) return setOffer(null)
    setOffer({ ...offer, isReading: true })
    await readOldLinks({ details: names.includes('siteDetails'), text: names.includes('pageText') })
  }

  /** From the search. Turns page text on and reads the links that are there. */
  async function handleOfferText(isOn) {
    if (await handleReading(['pageText'], isOn)) await readOldLinks({ details: shownSettings.siteDetails === true, text: true })
  }

  /** Not when a page of Tabonize is reading already: that one goes on. kind: what stays the same in `fill`. work gets { signal, onProgress }. */
  async function startReading(kind, work) {
    if (fill?.isRunning || !(await canReadSites())) return
    const stop = new AbortController()
    const show = (now) => setFill({ ...now, ...kind, isRunning: true, isStopping: stop.signal.aborted })
    const isDone = await readAlone(async () => {
      stopFill.current = stop
      show({ done: 0, total: 0, pictures: 0, texts: 0 }) // at once: finding the links takes a moment
      try {
        await work({ signal: stop.signal, onProgress: show })
        setFill((last) => ({ ...last, isRunning: false }))
      } catch (e) {
        stop.abort()
        setFill((last) => ({ ...last, isRunning: false, error: e.message }))
      }
    })
    if (!isDone) setOffer(null) // the top bar says that another page reads
  }

  const readOldLinks = (wants) => startReading({ wantsText: wants.text }, async (options) => {
    const changed = await fillIn({ wants, ...options })
    for (const id of changed) if (id !== boardRef.current) syncSoon(id) // the open board notices by itself
  })

  /** The links that a download could not read, in tabs behind this one. */
  const handleReadInTabs = () => startReading({ inTabs: true }, readInTabs)

  /** A setting of this computer. The theme has its own key, older than the others. */
  async function handleSetting(name, value) {
    if (READS.includes(name)) return handleReading([name], value)
    try {
      if (name === 'theme') {
        setTheme(value)
        await saveTheme(value)
      } else {
        setPreferences((all) => ({ ...all, [name]: value }))
        await updateSettings({ [name]: value })
      }
    } catch (e) {
      alert(`This setting was not saved. Chrome says: ${e.message}`)
    }
  }

  /** The text of a link that has none yet, or only a downloaded one, once the tab it was opened in shows the page. */
  async function readOpened(tab, url) {
    const old = (await loadTexts([url])).get(textKey(url))
    const hasText = !lacksText(old)
    if (hasText && old.from === 'tab') return
    const text = await textOfOpened(tab, url, { hasText })
    if (!hasText || (!text?.why && text?.text?.length > (old.text?.length ?? Infinity))) await saveText(url, text) // more than what a stranger sees
  }

  function handleOpenLink(url) {
    openLink(url, preferences)
      .then((tab) => { if (tab && wantsText) readOpened(tab, url).catch(() => {}) })
      .catch((e) => alert(`The link was not opened. Chrome says: ${e.message}`))
  }

  /** Shows a collection of any board, unfolded. */
  async function handleShowList(id, listId) {
    await updateCollapsed(id, (old) => old.filter((l) => l !== listId))
    if (id !== boardRef.current) await openBoard(id)
    reveal(listId, 'start')
  }

  const commands = () => [
    { title: 'New link', icon: 'link', run: handleNewLink },
    { title: 'New collection', icon: 'list', run: () => handleNewList(lists[0]?.id ?? null) },
    { title: 'New board', icon: 'board', run: handleAddBoard },
    { title: 'Save window as collection', icon: 'window', run: handleSaveWindow },
    { title: 'Find duplicate links', icon: 'link', run: () => setSettings({ topic: 'boards', pane: 'duplicates' }) },
    { title: 'Collapse all collections', icon: 'collapse', run: collapseAll },
    { title: 'Expand all collections', icon: 'expand', run: expandAll },
    { title: 'Open settings', icon: 'settings', run: () => setSettings({ topic: 'boards' }) },
    { title: 'Check for updates', icon: 'sync', run: () => setSettings({ topic: 'updates' }) },
    connection
      ? { title: 'Sync now', icon: 'sync', run: () => sync(boardId, { force: true }) }
      : { title: 'Connect this board to Notion', icon: 'sync', run: () => showSettingsOf(boardId) },
    ...[['light', 'sun'], ['dark', 'moon'], ['system', 'system']].map(([name, icon]) => ({ title: `Theme: ${name}`, icon, run: () => handleSetting('theme', name) })),
    ...Object.entries(SORTS.lists).map(([how, name]) => ({ title: `Sort collections: ${name}`, icon: 'sort', run: () => handleSort('lists', how) })),
    ...Object.entries(SORTS.cards).map(([how, name]) => ({ title: `Sort links: ${name}`, icon: 'sort', run: () => handleSort('cards', how) })),
    ...LAYOUTS.map((name) => ({ title: `Card layout: ${name}`, icon: 'look', run: () => handleSetting('layout', name) })),
    ...SIZES.map((name) => ({ title: `Card size: ${name}`, icon: 'look', run: () => handleSetting('size', name) })),
    ...boards.filter((b) => b.id !== boardId).map((b) => ({ title: `Go to board: ${b.name}`, icon: 'board', run: () => openBoard(b.id) })),
  ]

  /** beforeId: the collection it is put in front of, or null for the end of the board. */
  function handleNewList(beforeId) {
    const list = { id: generateId(), title: 'New collection', cards: [] }
    commit(insertList(list, beforeId))
    setNewListId(list.id)
    reveal(list.id)
  }

  function handleNewLink() {
    if (lists.length) setLink({ listId: topmostList(shownLists).id })
    else handleNewList(null)
  }

  /** change: from the old ids to the new ones */
  function changeCollapsed(change) {
    setCollapsed(change)
    updateCollapsed(boardId, change).catch(() => {}) // it is only the look, and the next click tries again
  }

  const isAllCollapsed = Boolean(lists?.length) && lists.every((l) => collapsed.includes(l.id))
  const collapseAll = () => changeCollapsed(() => lists.map((l) => l.id))
  const expandAll = () => changeCollapsed(() => [])

  function handleListToggle(listId, { all }) {
    const opens = collapsed.includes(listId)
    const ids = lists.map((l) => l.id)
    changeCollapsed((old) => {
      if (all) return opens ? [] : ids
      const rest = old.filter((id) => id !== listId && ids.includes(id))
      return opens ? rest : [...rest, listId]
    })
  }

  /** change: from the old sort to the new one */
  function changeSort(change) {
    setSort(change)
    updateSort(boardId, change).catch(() => {}) // it is only the look
  }

  /** part: 'lists' or 'cards' */
  const handleSort = (part, how) => changeSort((old) => chooseSort(old, part, how))
  const handleListSort = (listId, how) => changeSort((old) => chooseOwnSort(old, listId, how))

  /** part: 'layout' or 'size'. value: null to follow the board. */
  function handleListLook(listId, part, value) {
    const change = (old) => chooseOwnLook(old, listId, part, value)
    setLook(change)
    updateLook(boardId, change).catch(() => {}) // it is only the look
  }

  /**
   * Something sorted was moved by hand: the order on screen, `ids`, becomes the manual one, and it is not sorted any more.
   * listId: the collection of these links, or nothing for the collections themselves.
   */
  function changeOrder({ ids, listId, message }) {
    const list = lists.find((l) => l.id === listId)
    const own = sort.own[listId]
    const order = {
      title: list?.title,
      sortName: list ? SORTS.cards[sortOf(sort, listId)] : SORTS.lists[sort.lists],
      message,
      edit: list ? orderCards(listId, ids) : orderLists(ids),
      changeSort: (old) => (list ? chooseOwnSort(old, listId, old.cards === 'manual' ? null : 'manual') : chooseSort(old, 'lists', 'manual')),
      undoEdit: list ? orderCards(listId, list.cards.map((c) => c.id)) : orderLists(lists.map((l) => l.id)),
      undoSort: (old) => (list ? chooseOwnSort(old, listId, own) : chooseSort(old, 'lists', sort.lists)),
    }
    if (preferences.askBeforeOrder) setAsked(order)
    else keepOrder(order)
  }

  function keepOrder({ edit, changeSort: change, undoEdit, undoSort, message }) {
    setAsked(null)
    commit(edit)
    changeSort(change)
    setUndoAction({ message, label: 'Undo', run: () => { commit(undoEdit); changeSort(undoSort) } })
  }

  const handleListExpand = (listId) => changeCollapsed((old) => old.filter((id) => id !== listId))

  /** An edit that only changes the order of the collections. */
  function reorder(edit, message) {
    const before = shownLists.map((l) => l.id)
    const ids = edit(shownLists).map((l) => l.id)
    if (ids.every((id, i) => id === before[i])) return
    if (sort.lists !== 'manual') return changeOrder({ ids, message })
    commit(edit)
    setUndoAction({ message, undo: orderLists(before) })
  }

  function handleListMove(listId, edge) {
    const { title } = lists.find((l) => l.id === listId)
    reorder(moveListToEdge(listId, edge), `Moved "${title}" to the ${edge}`)
    reveal(listId)
  }

  /** The link is saved first. What its website says comes later, as an edit of its own. place: see addCard. */
  async function handleCardAdd(listId, card, tab, place = preferences.newLinksAt) {
    commit(addCard(listId, card, place))
    fillSite(boardId, card, tab)
  }

  /** The details, when that is on, and the title for a link that was saved without one: makeCard then gives it the name of the website. */
  async function fillSite(id, { id: cardId, url, title: host, customTitle }, tab) {
    const needsTitle = !tab && host && customTitle === host
    const openTitle = needsTitle && (await titleOfOpenTab(url).catch(() => ''))
    const wantsPage = shownSettings.siteDetails || wantsText
    const open = wantsPage && tab && (await pageOfTab(tab, { mayDownload: true, wantsText }).catch(() => undefined))
    const page = open?.site || open?.text?.text ? open : wantsPage ? await loadPage(url, { wantsText }) : undefined
    if (page?.text) await saveText(url, page.text).catch(() => {}) // the link is there all the same
    const site = shownSettings.siteDetails ? page?.site : undefined
    const better = titleOf(needsTitle ? openTitle || page?.plainTitle : customTitle, site, url)
    const title = (needsTitle || tab) && better !== customTitle && better
    if (!site && !title) return
    const edit = (lists) => {
      const named = title ? nameCard(cardId, url, customTitle, title)(lists) : lists
      return site ? addSite(cardId, url, site)(named) : named
    }
    if (boardRef.current === id) commit(edit)
    else updateLists(id, (stored) => edit(stored ?? [])).catch(() => {}) // another board is open by now
  }

  async function handleSaveWindow() {
    const tabs = await tabsOfWindow()
    if (!tabs.length) return setUndoAction({ message: 'This window has no tabs to save' })
    const list = listOfTabs(tabs)
    const saving = commit(addList(list, 0))
    setNewListId(list.id)
    reveal(list.id)
    setUndoAction({ message: `Saved ${someTabs(tabs.length)}`, undo: removeList(list.id) })
    const reading = Promise.all(list.cards.map((card, i) => fillSite(boardId, card, tabs[i])))
    if (!preferences.closeSavedTabs || !(await saving)) return
    await Promise.race([reading, new Promise((resolve) => { setTimeout(resolve, READ_BEFORE_CLOSE_MS) })])
    // Undo, or another tab, can have taken the collection away meanwhile. Then the tabs are all there is.
    if (!(await loadLists(boardId))?.some((l) => l.id === list.id)) return
    try {
      await closeTabs(tabs)
      if (boardRef.current === boardId) setUndoAction(savedAndClosed(list))
    } catch (e) {
      alert(`The tabs are saved, but not all of them were closed. Chrome says: ${e.message}`)
    }
  }

  const someTabs = (count) => `${count} ${count === 1 ? 'tab' : 'tabs'}`
  const savedAndClosed = (list) => ({ message: `Saved ${someTabs(list.cards.length)} and closed them`, label: 'Undo', closed: list })

  /** The tabs first: when one does not open, its link must stay. */
  async function undoClosed({ id, cards }) {
    try {
      const failed = await reopen(cards.map((c) => c.url))
      if (failed) setUndoAction({ message: `${someTabs(failed)} could not be opened, so the collection stays` })
      else commit(removeList(id))
    } catch (e) {
      alert(`The tabs were not opened, so the collection stays. Chrome says: ${e.message}`)
    }
  }

  const someLinks = (count) => `${count} ${count === 1 ? 'link' : 'links'}`

  /** group: { title, color }, or nothing for loose tabs. Returns false when the user said no. */
  async function openMany(cards, group) {
    try {
      const canName = group && await askToNameGroups() // the first time only, and a no is fine
      if (cards.length > ASK_ABOVE && !confirm(`Open ${cards.length} links at once?`)) return false
      const failed = await openGroup(cards.map((c) => c.url), group && { ...group, canName })
      if (failed) setUndoAction({ message: `${someLinks(failed)} could not be opened` })
    } catch (e) {
      alert(`Not everything was opened. Chrome says: ${e.message}`)
    }
    return true
  }

  const handleOpenAll = ({ title, color, cards }) => openMany(cards, { title, color: knownColor(color) })

  function handleSaveLink({ listId, url, title, note }) {
    const { card } = link
    setLink(null)
    if (!card) {
      handleCardAdd(listId, makeCard(url, { title, note }))
      return reveal(listId)
    }
    const changes = {
      ...(url !== undefined && { url }),
      ...(title !== undefined && { customTitle: title }),
      ...(note !== undefined && { customDescription: note }),
    }
    if (Object.keys(changes).length) commit(editCard(card.id, changes))
    if (url !== undefined) fillSite(boardId, { id: card.id, url })
    if (listId) handleCardMove(card, listId)
  }

  function handleCardMove(card, toListId) {
    const from = lists.find((l) => l.cards.some((c) => c.id === card.id))
    if (!from) return
    const next = from.cards[from.cards.findIndex((c) => c.id === card.id) + 1]
    commit(moveCard(card.id, toListId, null))
    setUndoAction({ message: `Moved to "${lists.find((l) => l.id === toListId)?.title}"`, undo: moveCard(card.id, from.id, next?.id ?? null) })
  }

  async function handleCopy(url) {
    try {
      await navigator.clipboard.writeText(url)
      setUndoAction({ message: 'Link copied' })
    } catch (e) {
      alert(`The link was not copied. Chrome says: ${e.message}`)
    }
  }

  const handleCardStar = (card) => commit(starCard(card.id, !card.starred))

  async function handleReadAgain(url) {
    setUndoAction({ message: 'Reading the page' })
    const page = await loadPage(url, { wantsText: true, isFresh: true })
    const read = page?.text
    const kept = await saveText(url, read, { isAsked: Boolean(read?.text) })
    if (read?.text && kept?.text !== read.text) return setUndoAction({ message: 'Saved text kept. Open the page and try again' })
    setUndoAction({ message: read?.text ? 'The page was read again' : `Page not read. ${WHY[read?.why] ?? WHY.failed}` })
  }

  async function handleRemoveText(url) {
    await removeText(url)
    setUndoAction({ message: 'Page text removed' })
  }
  const notDone = (e) => alert(`This was not saved. Chrome says: ${e.message}`)

  const cardMenu = (card, listId) => [
    { label: 'Edit', icon: 'edit', onSelect: () => setLink({ listId, card, focus: 'title' }) },
    { label: card.starred ? 'Remove from favourites' : 'Add to favourites', icon: 'star', onSelect: () => handleCardStar(card) },
    { label: 'Copy link', icon: 'copy', onSelect: () => handleCopy(card.url) },
    ...(lists.length > 1 ? [{
      label: 'Move to', icon: 'move',
      items: lists.filter((l) => l.id !== listId).map((l) => ({ label: l.title, icon: 'list', onSelect: () => handleCardMove(card, l.id) })),
    }] : []),
    ...(wantsText && usesHttp(card.url) ? [
      null,
      { label: 'Read page again', icon: 'sync', onSelect: () => handleReadAgain(card.url).catch(notDone) },
      { label: 'Remove page text', icon: 'close', onSelect: () => handleRemoveText(card.url).catch(notDone) },
    ] : []),
    null,
    { label: 'Delete', icon: 'trash', isDanger: true, onSelect: () => handleCardDelete(listId, card.id) },
  ]

  function handleListDelete(listId) {
    const index = lists.findIndex((l) => l.id === listId)
    const list = lists[index]
    commit(removeList(listId))
    setUndoAction({ message: `Deleted "${list.title || 'collection'}"`, undo: restoreList(list, index, lists.map((l) => l.id)) })
  }

  function handleCardDelete(listId, cardId) {
    const list = lists.find((l) => l.id === listId)
    const index = list.cards.findIndex((c) => c.id === cardId)
    const card = list.cards[index]
    commit(removeCard(cardId))
    setUndoAction({
      message: `Deleted "${card.customTitle || card.title || 'link'}"`,
      undo: restoreCard(list, card, index),
    })
  }

  /* ── Several links at once ── */
  /** withRange: from the card that was clicked last to this one, as they are on screen. */
  function handleSelect(cardId, withRange) {
    const cards = shownLists.find((l) => l.cards.some((c) => c.id === cardId))?.cards.map((c) => c.id) ?? []
    const from = withRange && selected.length ? cards.indexOf(lastPicked.current) : -1
    const to = cards.indexOf(cardId)
    lastPicked.current = cardId
    if (from >= 0) setPicked([...new Set([...selected, ...cards.slice(Math.min(from, to), Math.max(from, to) + 1)])])
    else setPicked(selected.includes(cardId) ? selected.filter((id) => id !== cardId) : [...selected, cardId])
  }

  /** The bar with the focused button goes away. For the keyboard, the focus moves to the link that was selected last, or beside it when that one goes too. */
  function leaveSelection({ stays }) {
    const focused = document.activeElement
    if (focused?.closest('.selection-bar') && focused.matches(':focus-visible')) {
      const lastId = selected.includes(lastPicked.current) ? lastPicked.current : selected[0]
      const list = shownLists.find((l) => l.cards.some((c) => c.id === lastId))
      const ids = list.cards.map((c) => c.id)
      const at = ids.indexOf(lastId)
      const isLeft = (id) => stays || !selected.includes(id)
      const id = ids.slice(at).find(isLeft) ?? ids.slice(0, at).findLast(isLeft)
      const link = id && document.querySelector(`#card-${CSS.escape(id)} .card-link`)
      const target = link || listElement(list.id)?.querySelector('.list-toggle') // no link is left, or the collection is collapsed
      target?.focus()
    }
    setPicked([])
  }

  function handleSelectedMove(toListId) {
    const { title, cards } = lists.find((l) => l.id === toListId)
    const ids = selected.filter((id) => !cards.some((c) => c.id === id))
    commit(moveCards(ids, toListId))
    leaveSelection({ stays: false })
    setUndoAction({ message: `Moved ${someLinks(ids.length)} to "${title}"`, undo: moveCardsBack(placesOf(lists, ids), toListId) })
  }

  function handleSelectedDelete() {
    commit(removeCards(selected))
    leaveSelection({ stays: false })
    setUndoAction({ message: `Deleted ${someLinks(selected.length)}`, undo: restoreCards(placesOf(lists, selected)) })
  }

  async function handleSelectedOpen() {
    const cards = shownLists.flatMap((l) => l.cards).filter((c) => selected.includes(c.id))
    if (await openMany(cards)) leaveSelection({ stays: true })
  }

  useEffect(() => {
    if (!selected.length || activeItem) return // Esc then only stops the drag
    function handleEscape(e) {
      if (e.key !== 'Escape' || document.querySelector('dialog[open]') || e.target.closest('input:not([type="checkbox"])')) return
      leaveSelection({ stays: true })
    }
    document.addEventListener('keydown', handleEscape)
    return () => document.removeEventListener('keydown', handleEscape)
  }) // after every render: it reads what is selected and shown now

  function handleUndo() {
    if (!undoAction) return
    setUndoAction(null)
    if (undoAction.undo) commit(undoAction.undo)
    else if (undoAction.closed) undoClosed(undoAction.closed)
    else undoAction.run()
  }

  const handleDismissUndo = useCallback(() => setUndoAction(null), [])

  const closeSettings = useCallback(() => setSettings(null), [])

  useEffect(() => {
    function handleKeyDown(e) {
      if (e.altKey || e.shiftKey) return
      if (isMac ? e.metaKey : e.ctrlKey) {
        if (isKey(e, ',', 'Comma')) {
          e.preventDefault()
          setIsSearching(false)
          setSettings((open) => open ?? { topic: 'boards' })
        } else if (isKey(e, 'k', 'KeyK')) {
          e.preventDefault()
          if (document.querySelector('dialog[open]:not(.palette)')) return
          setIsSearching((open) => !open)
        }
      } else if (isKey(e, '/', 'Slash') && !e.metaKey && !e.ctrlKey) {
        if (e.target.closest('input, textarea, select, dialog')) return
        e.preventDefault()
        setIsSearching(true)
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [])

  /* ── Drag and Drop ───────────────────────────────────────────────────────── */
  const dragType = useRef(null) // kept after the drag: the overlay asks for its animation then
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } })
  )

  // A collection goes where the pointer is. A tab is saved only where it is dropped on a collection you can see.
  // Otherwise prefer an exact hit, and fall back to the closest corners.
  function collisionDetection(args) {
    if (args.active.data.current?.type === 'list') {
      const y = args.pointerCoordinates?.y ?? 0
      return args.droppableContainers
        .filter((c) => c.data.current?.type === 'list' && args.droppableRects.has(c.id))
        .map((c) => {
          const rect = args.droppableRects.get(c.id)
          return { id: c.id, data: { droppableContainer: c, value: Math.abs(rect.top + rect.height / 2 - y) } }
        })
        .sort((a, b) => a.data.value - b.data.value)
    }
    const withinCollisions = pointerWithin(args)
    if (args.active.data.current?.type === 'tab') return isOverBoard(args.pointerCoordinates) ? withinCollisions : withinCollisions.filter((c) => c.id === CANCEL)
    if (withinCollisions.length > 0) return withinCollisions
    return closestCorners(args)
  }

  function handleDragStart({ active }) {
    const data = active.data.current
    dragType.current = data?.type
    if (data?.type === 'card') {
      setPreview(lists)
      setActiveItem({ type: 'card', label: data.card.customTitle || data.card.title, url: data.card.url, icon: data.card.favIconUrl })
    } else if (data?.type === 'tab') {
      setActiveItem({ type: 'tab', label: data.tab.title, url: data.tab.url, icon: data.tab.favIconUrl })
    } else if (data?.type === 'list') {
      setActiveItem({ type: 'list', label: data.title, id: active.id, top: listElement(active.id).getBoundingClientRect().top })
    }
  }

  function handleDragOver({ active, over }) {
    if (!over) return
    const activeData = active.data.current
    if (activeData?.type !== 'card') return

    const overData = over.data.current
    // over might be a card (with listId) or a list (with listId from useDroppable)
    const targetListId = overData?.listId ?? over.id

    setPreview((prev) => {
      const targetList = prev?.find((l) => l.id === targetListId)
      if (!targetList || collapsed.includes(targetListId) || targetList.cards.some((c) => c.id === active.id)) return prev
      const overCard = targetList.cards.find((c) => c.id === over.id)
      return moveCard(active.id, targetListId, overCard?.id ?? null)(prev)
    })
  }

  function handleDragCancel({ active }) {
    endDrag()
    if (active.data.current?.type === 'list') reveal(active.id)
  }

  function endDrag() {
    setActiveItem(null)
    setPreview(null)
  }

  function handleDragEnd({ active, over }) {
    const dragged = preview
    endDrag()

    const activeData = active.data.current
    if (activeData?.type === 'list') reveal(active.id) // all collections are back to their full height
    if (activeData?.type === 'tab' && (!over || over.id === CANCEL)) return setUndoAction({ message: 'Cancelled. Nothing was saved.' })
    if (!over) return

    const overData = over.data.current

    /* — List reorder — */
    if (activeData?.type === 'list') {
      reorder(moveList(active.id, overData?.listId ?? over.id), `Moved "${activeData.title}"`)
      return
    }

    /* — Tab dropped onto a list or card — */
    if (activeData?.type === 'tab') {
      const tab = activeData.tab
      const listId = overData?.listId ?? over.id
      const card = cardOfTab(tab)
      const before = overData?.type === 'card' && sortOf(sort, listId) === 'manual' ? over.id : undefined // the line it was dropped on
      handleCardAdd(listId, card, tab, before)
      setUndoAction({
        message: `Saved to "${lists.find((l) => l.id === listId)?.title}"`,
        label: 'Add note',
        run: () => setLink({ listId, card, focus: 'note' }),
      })
      return
    }

    /* — Card: save where the preview shows it, as one move — */
    if (activeData?.type === 'card' && dragged) {
      const target = dragged.find((l) => l.cards.some((c) => c.id === active.id))
      if (!target) return
      const overListId = overData?.listId ?? over.id
      if (target.id !== overListId) { // a collapsed collection does not show the card, so it is not in the preview
        commit(moveCard(active.id, overListId, null))
        return
      }
      if (sortOf(sort, target.id) !== 'manual') {
        if (target.id !== findListIdByCardId(active.id)) return commit(moveCard(active.id, target.id, null)) // the sort gives it its place
        const ids = sortBoard(dragged, sort).find((l) => l.id === target.id).cards.map((c) => c.id)
        const to = ids.indexOf(over.id)
        if (to >= 0 && over.id !== active.id) changeOrder({ ids: arrayMove(ids, ids.indexOf(active.id), to), listId: target.id, message: `Moved "${activeData.card.customTitle || activeData.card.title || 'link'}"` })
        return
      }
      let cards = target.cards
      const from = cards.findIndex((c) => c.id === active.id)
      const to = cards.findIndex((c) => c.id === over.id)
      if (to >= 0) cards = arrayMove(cards, from, to)
      const at = to >= 0 ? to : from
      if (lists.find((l) => l.id === target.id)?.cards[at]?.id === active.id) return // dropped where it was
      const before = cards[cards.findIndex((c) => c.id === active.id) + 1]
      commit(moveCard(active.id, target.id, before?.id ?? null))
    }
  }

  /* ── Render ──────────────────────────────────────────────────────────────── */
  const showSettingsOf = (id) => setSettings({ topic: 'boards', boardId: id })
  const isFirstRun = lists?.length === 0 && boards.length === 1 && !connection

  return (
    <GoogleIcons.Provider value={preferences.googleIcons}>
    {/* Settings stays open while another board loads, so it is not inside any of these. */}
    {!isLoaded ? (
      <div className="loading">Loading…</div>
    ) : isFirstRun ? (
      <ImportScreen onImport={handleFirstImport} onStartEmpty={handleStartEmpty} onConnect={() => { setOffer(null); showSettingsOf(boardId) }} />
    ) : offer ? (
      <Offer count={offer.count} isLater={offer.isLater} settings={preferences} fill={offer.isReading ? fill : null} onStart={handleOffer} onStop={stopReading} onClose={() => { setSeenFill(fill); setOffer(null) }} onBack={() => setOffer(null)} />
    ) : (
    <DndContext
      sensors={sensors}
      collisionDetection={collisionDetection}
      onDragStart={handleDragStart}
      measuring={MEASURING}
      autoScroll={AUTO_SCROLL}
      onDragCancel={handleDragCancel}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
    >
      <div className="app">
        <Navbar
          theme={theme}
          onTheme={(name) => handleSetting('theme', name)}
          boards={boards}
          boardId={boardId}
          onSwitchBoard={openBoard}
          onAddBoard={handleAddBoard}
          notion={{ connection, status: syncStatus, progress: progress[boardId] }}
          onSync={() => sync(boardId, { force: true })}
          onOpenSettings={() => setSettings({ topic: 'boards' })}
          sort={sort}
          onSort={handleSort}
          hasLists={lists.length > 0}
          isAllCollapsed={isAllCollapsed}
          onToggleAll={isAllCollapsed ? expandAll : collapseAll}
          settings={preferences}
          onSetting={handleSetting}
          onSearch={() => setIsSearching(true)}
          onNewLink={handleNewLink}
          onNewList={() => handleNewList(lists[0]?.id ?? null)}
          onSaveWindow={handleSaveWindow}
        >
          <TopNote note={note} onSetUp={() => setOffer({ count: counts.links, isLater: true })} onReadInTabs={() => setAsksTabs(counts.forTabs.length)} onStop={stopReading} onClose={closeNote} />
        </Navbar>
        <div className="main-layout">
          <Board
            key={boardId}
            lists={shownLists}
            sort={sort}
            collapsed={collapsed}
            settings={preferences}
            look={look}
            sorting={activeItem?.type === 'list' ? activeItem : null}
            newListId={newListId}
            onNewList={handleNewList}
            onListMove={handleListMove}
            onListSort={handleListSort}
            onListLook={handleListLook}
            onListToggle={handleListToggle}
            onListExpand={handleListExpand}
            onListOpen={handleOpenAll}
            onListColor={(id, color) => commit(colorList(id, color))}
            onListRename={(id, title) => commit(renameList(id, title))}
            onListDelete={handleListDelete}
            onCardAdd={(id, card) => handleCardAdd(id, card)}
            onCardOpen={handleOpenLink}
            onCardStar={handleCardStar}
            cardMenu={cardMenu}
            selected={selected}
            onSelect={handleSelect}
          />
          {preferences.showTabs && <Sidebar tabs={preferences.tabsOf === 'window' ? activeTabs.filter((t) => t.windowId === windowId) : activeTabs} />}
        </div>
      </div>

      {/* Floating ghost card shown while dragging */}
      <DragOverlay
        dropAnimation={dragType.current === 'list' ? null : undefined}
        style={activeItem?.type === 'list' ? { top: activeItem.top, height: 'auto' } : undefined}
      >
        {activeItem?.type === 'list' && (
          <div className="drag-overlay drag-overlay--list">
            <span className="list-grip"><Icon name="grip" /></span>
            <span>{activeItem.label}</span>
          </div>
        )}
        {activeItem && activeItem.type !== 'list' && (
          <div className="drag-overlay">
            <SiteIcon url={activeItem.url} saved={activeItem.icon} className="tab-favicon" />
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {activeItem.label}
            </span>
          </div>
        )}
      </DragOverlay>
    </DndContext>
    )}

    {selected.length > 0 && (
      <SelectionBar
        count={selected.length}
        hidden={lists.filter((l) => collapsed.includes(l.id)).flatMap((l) => l.cards).filter((c) => selected.includes(c.id)).length}
        lists={lists.filter((l) => !selected.every((id) => l.cards.some((c) => c.id === id)))}
        onMove={handleSelectedMove}
        onOpen={handleSelectedOpen}
        onDelete={handleSelectedDelete}
        onCancel={() => leaveSelection({ stays: true })}
      />
    )}

    {undoAction && (
      <UndoToast
        action={undoAction}
        message={undoAction.message}
        label={undoAction.undo ? 'Undo' : undoAction.label}
        onUndo={handleUndo}
        onDismiss={handleDismissUndo}
      />
    )}

    {asked && lists && (
      <OrderDialog
        title={asked.title}
        sortName={asked.sortName}
        isSynced={Boolean(connection)}
        onCancel={() => setAsked(null)}
        onKeep={(isLast) => {
          keepOrder(asked)
          if (isLast) handleSetting('askBeforeOrder', false)
        }}
      />
    )}

    {asksTabs > 0 && <TabsDialog count={asksTabs} onRead={() => { setAsksTabs(0); handleReadInTabs() }} onCancel={() => setAsksTabs(0)} />}

    {isSearching && lists && (
      <Palette
        boards={boards}
        boardId={boardId}
        lists={lists}
        tabs={activeTabs}
        commands={commands()}
        searchesText={wantsText}
        asksForText={preferences.pageText === null}
        isReading={Boolean(fill?.isRunning)}
        isElsewhere={isElsewhere}
        onOfferText={handleOfferText}
        onReadInTabs={handleReadInTabs}
        onStopReading={stopReading}
        onOpenLink={handleOpenLink}
        onShowTab={(tab) => showTab(tab).catch((e) => alert(`The tab was not opened. Chrome says: ${e.message}`))}
        onShowList={handleShowList}
        onSearchWeb={(text) => searchWeb(text, preferences).catch((e) => alert(`The search did not start. Chrome says: ${e.message}`))}
        onClose={() => setIsSearching(false)}
      />
    )}

    {link && lists && (
      <LinkDialog
        link={link}
        boards={boards}
        boardId={boardId}
        lists={lists}
        settings={shownSettings}
        onSiteDetails={(isOn) => handleReading(['siteDetails'], isOn)}
        onSave={handleSaveLink}
        onClose={() => setLink(null)}
      />
    )}

    {settings && (
      <Settings
        view={settings}
        values={{ ...shownSettings, theme }}
        onChange={handleSetting}
        onView={setSettings}
        onClose={closeSettings}
        boards={boards}
        progress={progress}
        fillIn={{ fill, isElsewhere, onStart: handleFillIn, onReadInTabs: handleReadInTabs, onStop: stopReading }}
        onAddBoard={handleAddBoard}
        onRenameBoard={handleRenameBoard}
        onDeleteBoard={handleDeleteBoard}
        onImport={handleImport}
        onOpenBoard={handleOpenBoard}
        onSync={sync}
        onBoardChanged={syncSoon}
      />
    )}
  </GoogleIcons.Provider>
  )
}
