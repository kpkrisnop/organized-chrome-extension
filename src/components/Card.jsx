import { useState } from 'react'
import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { addedAt, byline, getHost, showDay } from '../utils/helpers'
import Icon from './Icon'
import Menu, { MenuList } from './Menu'
import SiteIcon from './SiteIcon'
import { SitePicture, SiteTile } from './SitePreview'

/** show: { note, picture, tile }: what this layout has room for. A tile is there also when pictures are off. menu: the items of the ⋯ menu, also with a right-click. isSelecting: a click selects. takesTab: a tab dropped here is saved in front of this card. */
export default function Card({ card, listId, show, showsDate, takesTab, menu, isSelecting, isSelected, onSelect, onOpen, onStar }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging, isOver, active } = useSortable({
    id: card.id,
    data: { type: 'card', card, listId },
  })
  const [menuAt, setMenuAt] = useState(null) // where the right-click was

  const name = card.customTitle || card.title || card.url
  const about = card.customDescription || card.site?.description // a note you wrote yourself comes first

  function handleLinkClick(e) {
    e.stopPropagation()
    if (e.metaKey || e.ctrlKey || e.shiftKey) return // Chrome opens it in a new tab or window
    e.preventDefault()
    onOpen(card.url)
  }

  // Before the link and the buttons get it. The menu is drawn elsewhere, but React sends its clicks through here too.
  function handleClickCapture(e) {
    if (!isSelecting || e.metaKey || e.ctrlKey || !e.currentTarget.contains(e.target) || e.target.type === 'checkbox') return
    e.preventDefault()
    e.stopPropagation()
    onSelect(card.id, e.shiftKey)
  }

  function handleContextMenu(e) {
    e.preventDefault()
    setMenuAt({ left: e.clientX, top: e.clientY, bottom: e.clientY })
  }

  return (
    <div
      ref={setNodeRef}
      id={`card-${card.id}`}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`card${isDragging ? ' card--dragging' : ''}${isSelected ? ' card--selected' : ''}${takesTab && isOver && active?.data.current?.type === 'tab' ? ' card--before' : ''}`}
      {...attributes}
      {...listeners}
      onClickCapture={handleClickCapture}
      onContextMenu={handleContextMenu}
    >
      <SiteIcon url={card.url} saved={card.favIconUrl} className="card-favicon" />
      <input
        type="checkbox"
        className="card-check"
        aria-label={`Select ${name}`}
        title="Select. Shift-click also selects the links in between"
        checked={isSelected}
        onChange={(e) => onSelect(card.id, e.nativeEvent.shiftKey)}
      />
      <div className="card-text">
        <a
          href={card.url}
          className="card-link"
          title={[name, card.customDescription, card.url].filter(Boolean).join('\n')}
          target="_blank"
          rel="noopener noreferrer"
          onClick={handleLinkClick}
          draggable={false}
        >
          {name}
        </a>
        {show.note && about && <span className="card-note">{about}</span>}
        {show.note && byline(card.site) && <span className="card-by">{byline(card.site)}</span>}
        <span className="card-host">{showsDate && addedAt(card) ? `Added ${showDay(addedAt(card))}` : getHost(card.url)}</span>
      </div>
      {(show.picture || show.tile) && <SitePicture src={show.picture ? card.site?.image : null} className="card-picture" instead={<SiteTile url={card.url} saved={card.favIconUrl} />} />}
      <button
        className={`card-star${card.starred ? ' card-star--on' : ''}`}
        title={card.starred ? 'Remove from favourites' : 'Add to favourites'}
        aria-label={`Favourite: ${name}`}
        aria-pressed={Boolean(card.starred)}
        onClick={() => onStar(card)}
      >
        <Icon name="star" size={14} />
      </button>
      <Menu className="card-action" title="Link menu" label={<Icon name="dots" size={14} />} items={menu} />
      {menuAt && <MenuList items={menu} at={menuAt} onClose={() => setMenuAt(null)} />}
    </div>
  )
}
