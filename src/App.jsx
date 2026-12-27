import { useState, useEffect, useRef, useCallback } from 'react'
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors,
  pointerWithin,
  closestCorners,
  getFirstCollision,
} from '@dnd-kit/core'
import { arrayMove } from '@dnd-kit/sortable'
import Navbar from './components/Navbar'
import Board from './components/Board'
import Sidebar from './components/Sidebar'
import ImportScreen from './components/ImportScreen'
import UndoToast from './components/UndoToast'
import Settings from './components/Settings'
import { getFaviconUrl, generateId } from './utils/helpers'
import {
  connectionKey, deleteBoard, listsKey, loadActiveBoard, loadBoards, loadConnection, loadLists,
  loadStatus, loadTheme, onStorageChange, removeOldBackup, saveActiveBoard, saveTheme, statusKey, updateBoards, updateLists,
} from './utils/storage'
import {
  addCard, addList, editCard, moveCard, moveList, removeCard, removeList, renameList, restoreCard,
} from './utils/boardEdits'
import { syncBoard } from './utils/sync'
import './styles/global.css'

const SYNC_DEBOUNCE_MS = 3_000
const SYNC_EVERY_MS = 60_000

export default function App() {
  const [boards, setBoards] = useState([])
  const [boardId, setBoardId] = useState(null)
  const [lists, setLists] = useState(null) // null while a board is loading
  const [preview, setPreview] = useState(null) // the board as it looks during a card drag; not saved
  const [activeTabs, setActiveTabs] = useState([])
  const [theme, setTheme] = useState('light')
  const [activeItem, setActiveItem] = useState(null) // { type, label, url }
  const [undoAction, setUndoAction] = useState(null) // { message, undo }
  const [settings, setSettings] = useState(null) // { topic, boardId, isNew } while the window is open
  const [connection, setConnection] = useState(null)
  const [syncStatus, setSyncStatus] = useState({})
  const [progress, setProgress] = useState({}) // by board id: { done, total } while this tab syncs it

  const boardRef = useRef(null)
  const unsaved = useRef({ edits: 0 }) // edits of this tab on their way to storage; a new object per opened board

  /* ── Init ───────────────────────────────────────────────────────────────── */
  useEffect(() => {
    async function init() {
      removeOldBackup().catch(() => {}) // the board opens all the same; the next start tries again
      const [savedBoards, active, savedTheme] = await Promise.all([
        loadBoards(),
        loadActiveBoard(),
        loadTheme(),
      ])
      setTheme(savedTheme)
      setBoards(savedBoards)
      await openBoard(savedBoards.some((b) => b.id === active) ? active : savedBoards[0].id)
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
    setUndoAction(null)
    saveActiveBoard(id)
    const [savedLists, savedConnection, savedStatus] = await Promise.all([loadLists(id), loadConnection(id), loadStatus(id)])
    if (boardRef.current !== id) return
    setLists(savedLists ?? [])
    setConnection(savedConnection)
    setSyncStatus(savedStatus)
  }

  /* Storage is the truth: another tab or a sync can change the board too. */
  useEffect(() => onStorageChange((changes) => {
    const id = boardRef.current
    if (!id) return
    if (changes.organized_boards) {
      const all = changes.organized_boards.newValue
      setBoards(all)
      if (!all.some((b) => b.id === id)) return openBoard(all[0].id, { leavesDeleted: true })
    }
    if (changes[connectionKey(id)]) setConnection(changes[connectionKey(id)].newValue ?? null)
    if (changes[statusKey(id)]) setSyncStatus(changes[statusKey(id)].newValue ?? {})
    if (changes[listsKey(id)] && !unsaved.current.edits) setLists(changes[listsKey(id)].newValue ?? [])
  }), [])

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
  }, [theme])

  useEffect(() => {
    if (typeof chrome === 'undefined' || !chrome.tabs) return

    function refreshTabs() {
      chrome.tabs.query({}, (tabs) => {
        setActiveTabs(
          tabs.filter(
            (t) =>
              t.url &&
              !t.url.startsWith('chrome-extension://') &&
              !t.url.startsWith('chrome://') &&
              !t.url.startsWith('about:')
          )
        )
      })
    }

    refreshTabs()

    chrome.tabs.onCreated.addListener(refreshTabs)
    chrome.tabs.onRemoved.addListener(refreshTabs)
    chrome.tabs.onUpdated.addListener((_, changeInfo) => {
      if (changeInfo.status === 'complete' || changeInfo.title !== undefined) refreshTabs()
    })

    return () => {
      chrome.tabs.onCreated.removeListener(refreshTabs)
      chrome.tabs.onRemoved.removeListener(refreshTabs)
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
  /* Shows the edit at once, then applies the same edit to what is stored. */
  async function commit(edit) {
    const id = boardId
    const mine = unsaved.current
    setLists(edit)
    mine.edits++
    try {
      await updateLists(id, (stored) => edit(stored ?? []))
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
  const handleImport = (importedLists) => commit(() => importedLists)

  /* Settings works on any board, not only on the open one. */
  async function handleImportInto(id, importedLists) {
    if (id === boardId) return handleImport(importedLists) // the board shows it, and the debounce sends it
    try {
      await updateLists(id, () => importedLists)
      sync(id)
    } catch (e) {
      alert(`The import was not saved. Chrome says: ${e.message}`)
    }
  }

  async function handleAddBoard() {
    const names = new Set(boards.map((b) => b.name))
    let name = 'New board'
    for (let n = 2; names.has(name); n++) name = `New board ${n}`
    const board = { id: generateId(), name }
    setBoards(await updateBoards((all) => [...all, board]))
    await openBoard(board.id)
    setSettings({ topic: 'boards', boardId: board.id, isNew: true })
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

  async function handleThemeToggle() {
    const next = theme === 'light' ? 'dark' : 'light'
    setTheme(next)
    await saveTheme(next)
  }

  function handleListDelete(listId) {
    const index = lists.findIndex((l) => l.id === listId)
    const list = lists[index]
    commit(removeList(listId))
    setUndoAction({ message: `Deleted "${list.title || 'collection'}"`, undo: addList(list, index) })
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

  function handleUndo() {
    if (!undoAction) return
    commit(undoAction.undo)
    setUndoAction(null)
  }

  const handleDismissUndo = useCallback(() => setUndoAction(null), [])

  const closeSettings = useCallback(() => setSettings(null), [])

  useEffect(() => {
    function handleKeyDown(e) {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return
      if (e.key !== ',' && e.code !== 'Comma') return // the code too: on a Thai keyboard this key types a letter
      e.preventDefault()
      setSettings((open) => open ?? { topic: 'boards' })
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [])

  /* ── Drag and Drop ───────────────────────────────────────────────────────── */
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } })
  )

  // Prefer exact pointer-within hit, fall back to closest corners
  function collisionDetection(args) {
    const withinCollisions = pointerWithin(args)
    if (withinCollisions.length > 0) return withinCollisions
    return closestCorners(args)
  }

  function handleDragStart({ active }) {
    const data = active.data.current
    if (data?.type === 'card') {
      setPreview(lists)
      setActiveItem({ type: 'card', label: data.card.customTitle || data.card.title, url: data.card.url })
    } else if (data?.type === 'tab') {
      setActiveItem({ type: 'tab', label: data.tab.title, url: data.tab.url })
    } else if (data?.type === 'list') {
      setActiveItem({ type: 'list', label: data.title })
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
      if (!targetList || targetList.cards.some((c) => c.id === active.id)) return prev
      const overCard = targetList.cards.find((c) => c.id === over.id)
      return moveCard(active.id, targetListId, overCard?.id ?? null)(prev)
    })
  }

  function endDrag() {
    setActiveItem(null)
    setPreview(null)
  }

  function handleDragEnd({ active, over }) {
    const dragged = preview
    endDrag()

    if (!over) return

    const activeData = active.data.current
    const overData = over.data.current

    /* — List reorder — */
    if (activeData?.type === 'list') {
      commit(moveList(active.id, overData?.listId ?? over.id))
      return
    }

    /* — Tab dropped onto a list or card — */
    if (activeData?.type === 'tab') {
      const tab = activeData.tab
      commit(addCard(overData?.listId ?? over.id, {
        id: generateId(),
        title: tab.title || tab.url,
        url: tab.url,
        customTitle: tab.title || tab.url,
        customDescription: '',
        favIconUrl: tab.favIconUrl || '',
      }))
      return
    }

    /* — Card: save where the preview shows it, as one move — */
    if (activeData?.type === 'card' && dragged) {
      const target = dragged.find((l) => l.cards.some((c) => c.id === active.id))
      if (!target) return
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
    <>
    {/* Settings stays open while another board loads, so it is not inside any of these. */}
    {!isLoaded ? (
      <div className="loading">Loading…</div>
    ) : isFirstRun ? (
      <ImportScreen onImport={handleImport} onConnect={() => showSettingsOf(boardId)} />
    ) : (
    <DndContext
      sensors={sensors}
      collisionDetection={collisionDetection}
      onDragStart={handleDragStart}
      onDragCancel={endDrag}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
    >
      <div className="app">
        <Navbar
          theme={theme}
          onThemeToggle={handleThemeToggle}
          boards={boards}
          boardId={boardId}
          onSwitchBoard={openBoard}
          onAddBoard={handleAddBoard}
          notion={{ connection, status: syncStatus, progress: progress[boardId] }}
          onSync={() => sync(boardId, { force: true })}
          onConnect={() => showSettingsOf(boardId)}
          onOpenSettings={() => setSettings({ topic: 'boards' })}
        />
        <div className="main-layout">
          <Board
            key={boardId}
            lists={preview ?? lists}
            onListRename={(id, title) => commit(renameList(id, title))}
            onListDelete={handleListDelete}
            onCardAdd={(id, card) => commit(addCard(id, card))}
            onCardEdit={(id, changes) => commit(editCard(id, changes))}
            onCardDelete={handleCardDelete}
            onAddList={(list) => commit(addList(list))}
          />
          <Sidebar tabs={activeTabs} />
        </div>
      </div>

      {/* Floating ghost card shown while dragging */}
      <DragOverlay>
        {activeItem?.type === 'list' && (
          <div className="drag-overlay drag-overlay--list">
            <span>{activeItem.label}</span>
          </div>
        )}
        {activeItem && activeItem.type !== 'list' && (
          <div className="drag-overlay">
            <img
              src={getFaviconUrl(activeItem.url)}
              width={14}
              height={14}
              style={{ borderRadius: 2, flexShrink: 0 }}
              alt=""
              onError={(e) => { e.target.style.display = 'none' }}
            />
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {activeItem.label}
            </span>
          </div>
        )}
      </DragOverlay>
    </DndContext>
    )}

    {undoAction && (
      <UndoToast
        message={undoAction.message}
        onUndo={handleUndo}
        onDismiss={handleDismissUndo}
      />
    )}

    {settings && (
      <Settings
        view={settings}
        onView={setSettings}
        onClose={closeSettings}
        boards={boards}
        progress={progress}
        onAddBoard={handleAddBoard}
        onRenameBoard={handleRenameBoard}
        onDeleteBoard={handleDeleteBoard}
        onImport={handleImportInto}
        onSync={sync}
      />
    )}
  </>
  )
}
