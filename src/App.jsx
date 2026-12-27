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
import BackupSettings from './components/BackupSettings'
import BoardSettings from './components/BoardSettings'
import { getFaviconUrl, generateId } from './utils/helpers'
import {
  MAIN, connectionKey, deleteBoard, listsKey, loadActiveBoard, loadAllLists, loadBackup, loadBoards, loadConnection, loadLists,
  loadStatus, loadTheme, onStorageChange, saveActiveBoard, saveBackup, saveTheme, statusKey, updateBoards, updateLists,
} from './utils/storage'
import {
  addCard, addList, editCard, moveCard, moveList, removeCard, removeList, renameList, restoreCard,
} from './utils/boardEdits'
import { DEFAULT_BACKUP, backupBoards, isStale, sameTarget, shouldRun } from './utils/backup'
import { syncBoard } from './utils/sync'
import './styles/global.css'

const BACKUP_DEBOUNCE_MS = 30_000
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
  const [backup, setBackup] = useState(DEFAULT_BACKUP)
  const [showBackup, setShowBackup] = useState(false)
  const [showBoard, setShowBoard] = useState(false)
  const [connection, setConnection] = useState(null)
  const [syncStatus, setSyncStatus] = useState({})
  const [progress, setProgress] = useState(null) // { done, total } while this tab syncs

  const boardRef = useRef(null)
  const unsaved = useRef({ edits: 0 }) // edits of this tab on their way to storage; a new object per opened board

  /* ── Init ───────────────────────────────────────────────────────────────── */
  useEffect(() => {
    async function init() {
      const [savedBoards, active, savedTheme, savedBackup] = await Promise.all([
        loadBoards(),
        loadActiveBoard(),
        loadTheme(),
        loadBackup(),
      ])
      setTheme(savedTheme)
      setBackup({ ...DEFAULT_BACKUP, ...savedBackup })
      setBoards(savedBoards)
      await openBoard(savedBoards.some((b) => b.id === active) ? active : MAIN)
    }
    init()
  }, [])

  async function openBoard(id) {
    if (boardRef.current && boardRef.current !== id) sync(boardRef.current) // edits that still waited for the debounce
    boardRef.current = id
    unsaved.current = { edits: 0 }
    setBoardId(id)
    setLists(null)
    setPreview(null)
    setUndoAction(null)
    setProgress(null)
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
    if (changes.organized_backup) setBackup({ ...DEFAULT_BACKUP, ...changes.organized_backup.newValue })
    if (changes.organized_boards) {
      const all = changes.organized_boards.newValue
      setBoards(all)
      if (!all.some((b) => b.id === id)) return openBoard(MAIN) // removed in another tab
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

  /* Push to GitHub once edits settle. Every open tab gets here after an edit, so
   * they take turns and read the config again: the second one finds the file
   * already up to date. All boards are pushed, as stored: the edited one may no
   * longer be the open one. Keyed on the board only, never on `backup`: a push
   * writes lastRun back into it, which would re-trigger the effect forever. */
  useEffect(() => {
    if (!lists) return
    const timer = setTimeout(() => navigator.locks.request('organized-backup', async () => {
      const config = { ...DEFAULT_BACKUP, ...(await loadBackup()) }
      if (!shouldRun(config)) return
      const { outcome } = await backupBoards(await loadAllLists(), config)
      const now = { ...config, ...(await loadBackup()) } // read again: the settings may have been changed meanwhile
      if (!sameTarget(now, config)) return
      const next = { ...now, ...outcome }
      setBackup(next)
      await saveBackup(next)
    }), BACKUP_DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [lists, boardId])

  /* ── Notion ──────────────────────────────────────────────────────────────── */
  const sync = useCallback(async (id, options) => {
    await syncBoard(id, {
      ...options,
      onProgress: (done, total) => {
        if (boardRef.current === id) setProgress(done === null ? null : { done, total })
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

  function handleBackupSave(config) {
    setBackup(config)
    saveBackup(config)
  }

  function findListIdByCardId(cardId) {
    for (const list of lists) {
      if (list.cards.some((c) => c.id === cardId)) return list.id
    }
    return null
  }

  /* ── Handlers ────────────────────────────────────────────────────────────── */
  const handleImport = (importedLists) => commit(() => importedLists)

  async function handleAddBoard() {
    const board = { id: generateId(), name: 'New board' }
    setBoards(await updateBoards((all) => [...all, board]))
    await openBoard(board.id)
    setShowBoard(true)
  }

  async function handleRenameBoard(name) {
    setBoards(await updateBoards((all) => all.map((b) => (b.id === boardId ? { ...b, name } : b))))
  }

  async function handleRemoveBoard() {
    setShowBoard(false)
    const removed = boardId
    await openBoard(MAIN)
    setBoards(await deleteBoard(removed))
  }

  function handleExport() {
    const data = { version: 3, lists }
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = boardId === MAIN ? 'organized.json' : `organized-${board.name}.json`
    a.click()
    URL.revokeObjectURL(url)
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
  if (!isLoaded) return <div className="loading">Loading…</div>

  const board = boards.find((b) => b.id === boardId) ?? { id: boardId, name: '' }
  const dialogs = (
    <>
      {showBackup && (
        <BackupSettings
          config={backup}
          boardId={boardId}
          onSave={handleBackupSave}
          onClose={() => setShowBackup(false)}
        />
      )}
      {showBoard && (
        <BoardSettings
          key={boardId}
          board={board}
          boards={boards}
          lists={lists}
          connection={connection}
          status={syncStatus}
          progress={progress}
          onRename={handleRenameBoard}
          onRemove={handleRemoveBoard}
          onSync={(options) => sync(boardId, { force: true, ...options })}
          onClose={() => setShowBoard(false)}
        />
      )}
    </>
  )

  if (lists.length === 0 && boards.length === 1 && !connection) {
    return <><ImportScreen onImport={handleImport} onConnect={() => setShowBoard(true)} />{dialogs}</>
  }

  return (
    <>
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
          onExport={handleExport}
          onImport={handleImport}
          onOpenBackup={() => setShowBackup(true)}
          backupStale={isStale(backup)}
          boards={boards}
          boardId={boardId}
          onSwitchBoard={openBoard}
          onAddBoard={handleAddBoard}
          notion={{ connection, status: syncStatus, progress }}
          onOpenBoard={() => setShowBoard(true)}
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

    {undoAction && (
      <UndoToast
        message={undoAction.message}
        onUndo={handleUndo}
        onDismiss={handleDismissUndo}
      />
    )}

    {dialogs}
  </>
  )
}
