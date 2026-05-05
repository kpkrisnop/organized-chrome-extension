import { useState, useRef } from 'react'
import { useDroppable } from '@dnd-kit/core'
import { useSortable, SortableContext, rectSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import Card from './Card'
import { generateId } from '../utils/helpers'

export default function List({ list, onUpdate, onDelete, onCardDelete }) {
  const [isEditingTitle, setIsEditingTitle] = useState(false)
  const [titleDraft, setTitleDraft] = useState(list.title)
  const [isAddingCard, setIsAddingCard] = useState(false)
  const [newCardUrl, setNewCardUrl] = useState('')
  const titleInputRef = useRef(null)
  const urlInputRef = useRef(null)

  const {
    attributes: sortableAttributes,
    listeners: sortableListeners,
    setNodeRef: setSortableRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: list.id,
    data: { type: 'list', listId: list.id, title: list.title },
  })

  const { setNodeRef: setDroppableRef, isOver } = useDroppable({
    id: `cards-${list.id}`,
    data: { type: 'list', listId: list.id },
  })

  const cardIds = list.cards.map((c) => c.id)

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  }

  /* ── Title editing ── */
  function commitTitle() {
    const trimmed = titleDraft.trim()
    if (trimmed && trimmed !== list.title) {
      onUpdate({ ...list, title: trimmed })
    } else {
      setTitleDraft(list.title)
    }
    setIsEditingTitle(false)
  }

  function handleTitleKeyDown(e) {
    if (e.key === 'Enter') commitTitle()
    if (e.key === 'Escape') { setTitleDraft(list.title); setIsEditingTitle(false) }
  }

  /* ── Add card ── */
  function handleAddCard() {
    const url = newCardUrl.trim()
    if (!url) return
    const fullUrl = url.startsWith('http') ? url : `https://${url}`
    let hostname = ''
    try { hostname = new URL(fullUrl).hostname } catch {}
    const newCard = {
      id: generateId(),
      title: hostname || fullUrl,
      url: fullUrl,
      customTitle: hostname || fullUrl,
      customDescription: '',
    }
    onUpdate({ ...list, cards: [...list.cards, newCard] })
    setNewCardUrl('')
    setIsAddingCard(false)
  }

  function handleAddCardKeyDown(e) {
    if (e.key === 'Enter') handleAddCard()
    if (e.key === 'Escape') { setNewCardUrl(''); setIsAddingCard(false) }
  }

  /* ── Delete card ── */
  function handleDeleteCard(cardId) {
    onCardDelete(list.id, cardId)
  }

  /* ── Edit card ── */
  function handleEditCard(cardId, changes) {
    onUpdate({ ...list, cards: list.cards.map((c) => c.id === cardId ? { ...c, ...changes } : c) })
  }

  return (
    <div
      ref={setSortableRef}
      style={style}
      className={`list${isOver ? ' list--over' : ''}${isDragging ? ' list--dragging' : ''}`}
    >
      {/* Header */}
      <div className="list-header">
        <button className="list-drag-handle" {...sortableAttributes} {...sortableListeners}>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
            <circle cx="9" cy="5" r="1.5" />
            <circle cx="15" cy="5" r="1.5" />
            <circle cx="9" cy="12" r="1.5" />
            <circle cx="15" cy="12" r="1.5" />
            <circle cx="9" cy="19" r="1.5" />
            <circle cx="15" cy="19" r="1.5" />
          </svg>
        </button>

        {isEditingTitle ? (
          <input
            ref={titleInputRef}
            className="list-title-input"
            value={titleDraft}
            autoFocus
            onChange={(e) => setTitleDraft(e.target.value)}
            onBlur={commitTitle}
            onKeyDown={handleTitleKeyDown}
          />
        ) : (
          <span
            className="list-title"
            onClick={() => { setIsEditingTitle(true); setTitleDraft(list.title) }}
            title="Click to rename"
          >
            {list.title}
            <span className="list-count">{list.cards.length}</span>
          </span>
        )}
        <button
          className="list-menu-btn"
          onClick={() => onDelete(list.id)}
          title="Delete collection"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path strokeLinecap="round" strokeLinejoin="round"
              d="M14.74 9l-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 01-2.244 2.077H8.084a2.25 2.25 0 01-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 00-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 013.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 00-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 00-7.5 0" />
          </svg>
        </button>
      </div>

      {/* Cards */}
      <SortableContext items={cardIds} strategy={rectSortingStrategy}>
        <div ref={setDroppableRef} className="list-cards">
          {list.cards.map((card) => (
            <Card key={card.id} card={card} listId={list.id} onDelete={handleDeleteCard} onEdit={handleEditCard} />
          ))}

          {/* Inline new card input */}
          {isAddingCard && (
            <div className="card-input-wrapper">
              <input
                ref={urlInputRef}
                className="card-input"
                placeholder="Paste a URL…"
                value={newCardUrl}
                autoFocus
                onChange={(e) => setNewCardUrl(e.target.value)}
                onKeyDown={handleAddCardKeyDown}
              />
              <div className="card-input-actions">
                <button className="card-input-save" onClick={handleAddCard}>Add</button>
                <button className="card-input-cancel" onClick={() => { setNewCardUrl(''); setIsAddingCard(false) }}>
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      </SortableContext>

      {/* Footer */}
      {!isAddingCard && (
        <button className="list-add-btn" onClick={() => setIsAddingCard(true)}>
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
          </svg>
          Add link
        </button>
      )}
    </div>
  )
}
