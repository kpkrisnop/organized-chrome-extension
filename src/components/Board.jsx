import { useLayoutEffect, useRef } from 'react'
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import Icon from './Icon'
import List from './List'
import { isByDate, sortOf } from '../utils/sort'

/** sorting: { id, top } of the collection that is dragged, and all of them are one line. newListId: its name is being typed. */
export default function Board({ lists, collapsed, settings, look, sort, sorting, newListId, onNewList, onListToggle, onListExpand, onListRename, onListColor, onListOpen, onListMove, onListSort, onListLook, onListDelete, onCardAdd, onCardOpen, onCardStar, cardMenu, selected, onSelect }) {
  const ref = useRef(null)
  const isSorting = Boolean(sorting)

  // The collections above the dragged one just became shorter. Bring it back under the pointer: scroll,
  // and where there is nothing left to scroll, make room above or below.
  useLayoutEffect(() => {
    if (!sorting) return
    const board = ref.current
    const target = board.scrollTop + document.getElementById(`list-${sorting.id}`).getBoundingClientRect().top - sorting.top
    const room = target < 0 ? target : Math.max(0, target - (board.scrollHeight - board.clientHeight))
    const side = room < 0 ? 'paddingTop' : 'paddingBottom'
    if (room) board.style[side] = `${parseFloat(getComputedStyle(board)[side]) + Math.abs(room)}px`
    board.scrollTop = target
    return () => { board.style[side] = '' }
  }, [sorting])

  return (
    <div ref={ref} className={`board${isSorting ? ' board--sorting' : ''}${selected.length ? ' board--selecting' : ''}`}>
      <SortableContext items={lists.map((l) => l.id)} strategy={verticalListSortingStrategy}>
        {lists.map((list, i) => (
          <List
            key={list.id}
            list={list}
            settings={settings}
            look={look}
            showsDate={{ list: isByDate(sort.lists), cards: isByDate(sortOf(sort, list.id)) }}
            sort={sort}
            isLine={isSorting}
            isCollapsed={collapsed.includes(list.id)}
            isNew={list.id === newListId}
            onInsertBefore={i > 0 && !isSorting && sort.lists === 'manual' ? () => onNewList(list.id) : null}
            onToggle={onListToggle}
            onExpand={onListExpand}
            onRename={onListRename}
            onColor={onListColor}
            onOpenAll={onListOpen}
            onMove={onListMove}
            onSort={onListSort}
            onLook={onListLook}
            onDelete={onListDelete}
            onCardAdd={onCardAdd}
            onCardOpen={onCardOpen}
            onCardStar={onCardStar}
            cardMenu={cardMenu}
            selected={selected}
            onSelect={onSelect}
          />
        ))}
      </SortableContext>

      <button className="add-list-btn" onClick={() => onNewList(null)}>
        <Icon name="plus" size={14} />
        New collection
      </button>
    </div>
  )
}
