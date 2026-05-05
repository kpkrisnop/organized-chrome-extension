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
import { getFaviconUrl, generateId } from './utils/helpers'
import { loadLists, saveLists, loadTheme, saveTheme } from './utils/storage'
import './styles/global.css'

export default function App() {
  const [lists, setLists] = useState([])
  const [activeTabs, setActiveTabs] = useState([])
  const [theme, setTheme] = useState('light')
  const [isLoaded, setIsLoaded] = useState(false)
  const [activeItem, setActiveItem] = useState(null) // { type, label, url }
  const [undoAction, setUndoAction] = useState(null) // { message, snapshotLists }

  // Tracks which list the dragged card currently lives in (may change during dragOver)
  const activeCardListId = useRef(null)

  /* ── Init ───────────────────────────────────────────────────────────────── */
  useEffect(() => {
    async function init() {
      const [savedLists, savedTheme] = await Promise.all([loadLists(), loadTheme()])
      setLists(savedLists ?? [])
      setTheme(savedTheme ?? 'light')
      setIsLoaded(true)
    }
    init()
  }, [])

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

  /* ── Helpers ─────────────────────────────────────────────────────────────── */
  async function persist(newLists) {
    await saveLists(newLists)
  }

  function findListIdByCardId(cardId) {
    for (const list of lists) {
      if (list.cards.some((c) => c.id === cardId)) return list.id
    }
    return null
  }

  /* ── Handlers ────────────────────────────────────────────────────────────── */
  async function handleImport(importedLists) {
    setLists(importedLists)
    await saveLists(importedLists)
  }

  function handleExport() {
    const data = { version: 3, lists }
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'organized.json'
    a.click()
    URL.revokeObjectURL(url)
  }

  async function handleThemeToggle() {
    const next = theme === 'light' ? 'dark' : 'light'
    setTheme(next)
    await saveTheme(next)
  }

  function handleListUpdate(updatedList) {
    const newLists = lists.map((l) => (l.id === updatedList.id ? updatedList : l))
    setLists(newLists)
    persist(newLists)
  }

  function handleListDelete(listId) {
    const deletedList = lists.find((l) => l.id === listId)
    const snapshot = lists
    const newLists = lists.filter((l) => l.id !== listId)
    setLists(newLists)
    persist(newLists)
    setUndoAction({
      message: `Deleted "${deletedList?.title || 'collection'}"`,
      snapshotLists: snapshot,
    })
  }

  function handleCardDelete(listId, cardId) {
    const list = lists.find((l) => l.id === listId)
    const card = list?.cards.find((c) => c.id === cardId)
    const snapshot = lists
    const newLists = lists.map((l) =>
      l.id === listId ? { ...l, cards: l.cards.filter((c) => c.id !== cardId) } : l
    )
    setLists(newLists)
    persist(newLists)
    setUndoAction({
      message: `Deleted "${card?.customTitle || card?.title || 'link'}"`,
      snapshotLists: snapshot,
    })
  }

  function handleAddList(newList) {
    const newLists = [...lists, newList]
    setLists(newLists)
    persist(newLists)
  }

  function handleUndo() {
    if (!undoAction) return
    setLists(undoAction.snapshotLists)
    persist(undoAction.snapshotLists)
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
      activeCardListId.current = data.listId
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

    const currentListId = activeCardListId.current
    const overData = over.data.current
    // over might be a card (with listId) or a list (with listId from useDroppable)
    const targetListId = overData?.listId ?? over.id

    if (!targetListId || currentListId === targetListId) return

    setLists((prev) => {
      const targetList = prev.find((l) => l.id === targetListId)
      if (!targetList) return prev // not a valid list target

      const sourceList = prev.find((l) => l.id === currentListId)
      const card = sourceList?.cards.find((c) => c.id === active.id)
      if (!card) return prev

      activeCardListId.current = targetListId

      const overCardIndex = targetList.cards.findIndex((c) => c.id === over.id)

      return prev.map((list) => {
        if (list.id === currentListId) {
          return { ...list, cards: list.cards.filter((c) => c.id !== active.id) }
        }
        if (list.id === targetListId) {
          const newCards = [...list.cards]
          if (overCardIndex >= 0) {
            newCards.splice(overCardIndex, 0, card)
          } else {
            newCards.push(card)
          }
          return { ...list, cards: newCards }
        }
        return list
      })
    })
  }

  function handleDragEnd({ active, over }) {
    const currentListId = activeCardListId.current
    activeCardListId.current = null
    setActiveItem(null)

    if (!over) return

    const activeData = active.data.current

    /* — List reorder — */
    if (activeData?.type === 'list') {
      const overData = over.data.current
      const targetId = overData?.type === 'card' ? overData.listId
        : overData?.listId ?? over.id
      if (targetId !== active.id) {
        setLists((prev) => {
          const oldIdx = prev.findIndex((l) => l.id === active.id)
          const newIdx = prev.findIndex((l) => l.id === targetId)
          if (oldIdx < 0 || newIdx < 0) return prev
          const newLists = arrayMove(prev, oldIdx, newIdx)
          persist(newLists)
          return newLists
        })
      }
      return
    }

    /* — Tab dropped onto a list or card — */
    if (activeData?.type === 'tab') {
      const tab = activeData.tab
      const overData = over.data.current
      const targetListId = overData?.listId ?? over.id

      setLists((prev) => {
        const targetList = prev.find((l) => l.id === targetListId)
        if (!targetList) return prev

        const newCard = {
          id: generateId(),
          title: tab.title || tab.url,
          url: tab.url,
          customTitle: tab.title || tab.url,
          customDescription: '',
          favIconUrl: tab.favIconUrl || '',
        }
        const newLists = prev.map((l) =>
          l.id === targetListId ? { ...l, cards: [...l.cards, newCard] } : l
        )
        persist(newLists)
        return newLists
      })
      return
    }

    /* — Card reorder within same list — */
    if (activeData?.type === 'card') {
      const overData = over.data.current
      if (overData?.listId === currentListId && over.id !== active.id) {
        setLists((prev) => {
          const list = prev.find((l) => l.id === currentListId)
          if (!list) return prev
          const oldIndex = list.cards.findIndex((c) => c.id === active.id)
          const newIndex = list.cards.findIndex((c) => c.id === over.id)
          if (oldIndex < 0 || newIndex < 0 || oldIndex === newIndex) {
            persist(prev)
            return prev
          }
          const newLists = prev.map((l) =>
            l.id === currentListId ? { ...l, cards: arrayMove(l.cards, oldIndex, newIndex) } : l
          )
          persist(newLists)
          return newLists
        })
      } else {
        // Cross-list move was already applied in dragOver — just persist
        setLists((prev) => { persist(prev); return prev })
      }
    }
  }

  /* ── Render ──────────────────────────────────────────────────────────────── */
  if (!isLoaded) return <div className="loading">Loading…</div>

  if (lists.length === 0) {
    return <ImportScreen onImport={handleImport} />
  }

  return (
    <>
    <DndContext
      sensors={sensors}
      collisionDetection={collisionDetection}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
    >
      <div className="app">
        <Navbar theme={theme} onThemeToggle={handleThemeToggle} onExport={handleExport} />
        <div className="main-layout">
          <Board
            lists={lists}
            onListUpdate={handleListUpdate}
            onListDelete={handleListDelete}
            onCardDelete={handleCardDelete}
            onAddList={handleAddList}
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
  </>
  )
}
