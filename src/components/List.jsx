import { useEffect, useLayoutEffect, useState, useRef } from 'react'
import { useDroppable } from '@dnd-kit/core'
import { useSortable, SortableContext, rectSortingStrategy, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import Card from './Card'
import Icon from './Icon'
import Menu from './Menu'
import SiteIcon from './SiteIcon'
import { lookOf } from '../utils/look'
import { LAYOUTS, nameOf, SIZES } from '../utils/settings'
import { SORTS, sortOf } from '../utils/sort'
import { COLORS, addedAt, isMac, knownColor, makeCard, showDay } from '../utils/helpers'

const PEEK = 10 // icons on a line
const OPEN_AFTER_MS = 600
const TOGGLE_HINT = `Collapse or expand. ${isMac ? 'Option' : 'Alt'}-click for all collections`

/** isLine: only the header, while a collection is dragged. showsDate: { list, cards }, when they are sorted by it. */
export default function List({
  list, settings, look, showsDate, sort, isLine, isCollapsed, isNew, onInsertBefore, onToggle, onExpand, onRename, onColor, onOpenAll, onMove, onSort, onLook, onDelete,
  onCardAdd, onCardOpen, onCardStar, cardMenu, selected, onSelect,
}) {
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
    isOver: isOverList,
    active,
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

  /* ── Collapsed: a link or tab can be dropped on the line, and it opens when you wait there ── */
  const isWaiting = isCollapsed && isOverList && active?.data.current?.type !== 'list'
  useEffect(() => {
    if (!isWaiting) return
    const timer = setTimeout(() => onExpand(list.id), OPEN_AFTER_MS)
    return () => clearTimeout(timer)
  }, [isWaiting]) // eslint-disable-line react-hooks/exhaustive-deps

  // While a link is dragged no collection gets shorter: the ones below would move up under the pointer.
  const element = useRef(null)
  const isCardDrag = active?.data.current?.type === 'card'
  useLayoutEffect(() => {
    const { style } = element.current
    style.minHeight = isCardDrag && !isLine ? `${element.current.offsetHeight}px` : ''
  })

  const { layout, size } = lookOf(settings, look, list.id)
  const show = {
    note: settings.showNotes && ['cards', 'list'].includes(layout),
    picture: settings.showPictures && ['cards', 'gallery'].includes(layout),
    tile: layout === 'gallery',
  }
  const isShort = isLine || isCollapsed
  const ownSort = sort.own[list.id]
  const sortItems = [
    { label: `Same as the board: ${SORTS.cards[sort.cards]}`, checked: !ownSort, onSelect: () => onSort(list.id, null) },
    null,
    ...Object.entries(SORTS.cards).map(([how, label]) => ({ label, checked: ownSort === how, onSelect: () => onSort(list.id, how) })),
  ]
  const ownLook = look.own[list.id] ?? {}
  const lookItems = (part, values) => [
    { label: `Same as the board: ${nameOf(settings[part])}`, checked: !ownLook[part], onSelect: () => onLook(list.id, part, null) },
    null,
    ...values.map((value) => ({ label: nameOf(value), checked: ownLook[part] === value, onSelect: () => onLook(list.id, part, value) })),
  ]
  const lookNames = ['layout', 'size'].filter((part) => ownLook[part] && ownLook[part] !== settings[part]).map((part) => nameOf(ownLook[part]))
  const toggle = (e) => onToggle(list.id, { all: e.altKey })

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

  return (
    <div
      ref={(node) => { element.current = node; setSortableRef(node) }}
      id={`list-${list.id}`}
      style={style}
      data-color={knownColor(list.color)}
      data-layout={layout}
      data-size={size}
      className={`list${isShort ? ' list--short' : ''}${isOver || isWaiting ? ' list--over' : ''}${isDragging ? ' list--dragging' : ''}`}
    >
      {onInsertBefore && (
        <button className="list-gap" onClick={onInsertBefore}><span>+ New collection</span></button>
      )}

      {/* The whole header is the handle, except while the name is typed. */}
      <div className="list-header" {...(isEditingTitle ? {} : sortableListeners)}>
        <span className="list-grip"><Icon name="grip" /></span>
        <button className="list-toggle" onClick={toggle} aria-expanded={!isCollapsed} aria-label={`${isCollapsed ? 'Expand' : 'Collapse'} ${list.title}`} title={TOGGLE_HINT}>
          <Icon name={isCollapsed ? 'right' : 'down'} size={13} />
        </button>
        {isEditingTitle ? (
          <input
            className="list-title-input"
            aria-label="Collection name"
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
            onClick={toggle}
            title={TOGGLE_HINT}
          >
            {list.title}
            <span className="list-count">{list.cards.length}</span>
            {showsDate.list && addedAt(list) > 0 && <span className="list-date">added {showDay(addedAt(list))}</span>}
            {sortOf(sort, list.id) !== sort.cards && <span className="list-date">{SORTS.cards[ownSort]}</span>}
            {lookNames.length > 0 && <span className="list-date">{lookNames.join(', ')}</span>}
            {isShort && (
              <span className="list-peek">
                {list.cards.slice(0, PEEK).map((card) => (
                  <SiteIcon key={card.id} url={card.url} saved={card.favIconUrl} />
                ))}
              </span>
            )}
          </span>
        )}
        <Menu
          className="list-menu-btn"
          title="Collection menu"
          label={<Icon name="dots" size={14} />}
          items={[
            ...(list.cards.length ? [{ label: 'Open all as a tab group', icon: 'open', onSelect: () => onOpenAll(list) }] : []),
            { label: 'Rename', icon: 'edit', onSelect: startRename },
            { label: 'Move to top', icon: 'top', onSelect: () => onMove(list.id, 'top') },
            { label: 'Move to bottom', icon: 'bottom', onSelect: () => onMove(list.id, 'bottom') },
            { label: 'Sort links', icon: 'sort', items: sortItems },
            { label: 'Layout', icon: 'look', items: lookItems('layout', LAYOUTS) },
            { label: 'Size', icon: 'expand', items: lookItems('size', SIZES) },
            { colors: COLORS, value: knownColor(list.color), onSelect: (color) => onColor(list.id, color) },
            null,
            { label: 'Delete', icon: 'trash', isDanger: true, onSelect: () => onDelete(list.id) },
          ]}
        />
      </div>

      {/* Cards */}
      {!isShort && <SortableContext items={cardIds} strategy={layout === 'list' ? verticalListSortingStrategy : rectSortingStrategy}>
        <div ref={setDroppableRef} className="list-cards">
          {list.cards.map((card) => (
            <Card
              key={card.id}
              card={card}
              listId={list.id}
              show={show}
              showsDate={showsDate.cards}
              takesTab={sortOf(sort, list.id) === 'manual'}
              menu={cardMenu(card, list.id)}
              isSelecting={selected.length > 0}
              isSelected={selected.includes(card.id)}
              onSelect={onSelect}
              onOpen={onCardOpen}
              onStar={onCardStar}
            />
          ))}

          {/* Inline new card input */}
          {isAddingCard && (
            <div className="card-input-wrapper">
              <input
                ref={urlInputRef}
                className="card-input"
                placeholder="Paste a link"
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
      {!isShort && !isAddingCard && (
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
