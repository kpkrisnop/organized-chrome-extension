import { useEffect, useState, useRef } from 'react'
import { useDroppable } from '@dnd-kit/core'
import { useSortable, SortableContext, rectSortingStrategy, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import Card from './Card'
import Icon from './Icon'
import Menu from './Menu'
import { makeCard } from '../utils/helpers'

/** isLine: only the header, while a collection is dragged. */
export default function List({ list, layout, isLine, isNew, onInsertBefore, onRename, onMove, onDelete, onCardAdd, onCardOpen, onCardEdit, onCardDelete }) {
  const [isEditingTitle, setIsEditingTitle] = useState(false)
  const [titleDraft, setTitleDraft] = useState(list.title)
  const [isAddingCard, setIsAddingCard] = useState(false)
  const [newCardUrl, setNewCardUrl] = useState('')
  const openedTitle = useRef('')
  const urlInputRef = useRef(null)

  const {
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
  function startRename() {
    openedTitle.current = list.title
    setTitleDraft(list.title)
    setIsEditingTitle(true)
  }

  useEffect(() => { if (isNew) startRename() }, [isNew]) // eslint-disable-line react-hooks/exhaustive-deps

  function commitTitle() {
    const trimmed = titleDraft.trim()
    if (trimmed && trimmed !== openedTitle.current) {
      onRename(list.id, trimmed)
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
    if (!newCardUrl.trim()) return
    onCardAdd(list.id, makeCard(newCardUrl))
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

  return (
    <div
      ref={setSortableRef}
      id={`list-${list.id}`}
      style={style}
      className={`list${isOver ? ' list--over' : ''}${isDragging ? ' list--dragging' : ''}`}
    >
      {onInsertBefore && (
        <button className="list-gap" onClick={onInsertBefore}><span>+ New collection</span></button>
      )}

      {/* The whole header is the handle, except while the name is typed. */}
      <div className="list-header" {...(isEditingTitle ? {} : sortableListeners)}>
        <span className="list-grip"><Icon name="grip" size={14} /></span>
        {isEditingTitle ? (
          <input
            className="list-title-input"
            value={titleDraft}
            autoFocus
            onFocus={(e) => e.target.select()}
            onChange={(e) => setTitleDraft(e.target.value)}
            onBlur={commitTitle}
            onKeyDown={handleTitleKeyDown}
          />
        ) : (
          <span
            className="list-title"
            onClick={startRename}
            title="Click to rename"
          >
            {list.title}
            <span className="list-count">{list.cards.length}</span>
          </span>
        )}
        <Menu
          className="list-menu-btn"
          title="Collection menu"
          label={<Icon name="dots" size={14} />}
          items={[
            { label: 'Rename', icon: 'edit', onSelect: startRename },
            { label: 'Move to top', icon: 'top', onSelect: () => onMove(list.id, 'top') },
            { label: 'Move to bottom', icon: 'bottom', onSelect: () => onMove(list.id, 'bottom') },
            null,
            { label: 'Delete', icon: 'trash', isDanger: true, onSelect: () => onDelete(list.id) },
          ]}
        />
      </div>

      {/* Cards */}
      {!isLine && <SortableContext items={cardIds} strategy={layout === 'list' ? verticalListSortingStrategy : rectSortingStrategy}>
        <div ref={setDroppableRef} className="list-cards">
          {list.cards.map((card) => (
            <Card key={card.id} card={card} listId={list.id} onOpen={onCardOpen} onDelete={handleDeleteCard} onEdit={onCardEdit} />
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
      </SortableContext>}

      {/* Footer */}
      {!isLine && !isAddingCard && (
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
