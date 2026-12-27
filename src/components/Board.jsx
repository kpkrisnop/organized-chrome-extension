import { useLayoutEffect, useRef } from 'react'
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import Icon from './Icon'
import List from './List'

/** sorting: { id, top } of the collection that is dragged, and all of them are one line. newListId: its name is being typed. */
export default function Board({ lists, collapsed, layout, size, sorting, newListId, onNewList, onListToggle, onListExpand, onListRename, onListColor, onListMove, onListDelete, onCardAdd, onCardOpen, onCardEdit, onCardDelete }) {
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
    <div ref={ref} className={`board${isSorting ? ' board--sorting' : ''}`} data-layout={layout} data-size={size}>
      <SortableContext items={lists.map((l) => l.id)} strategy={verticalListSortingStrategy}>
        {lists.map((list, i) => (
          <List
            key={list.id}
            list={list}
            layout={layout}
            isLine={isSorting}
            isCollapsed={collapsed.includes(list.id)}
            isNew={list.id === newListId}
            onInsertBefore={i > 0 && !isSorting ? () => onNewList(list.id) : null}
            onToggle={onListToggle}
            onExpand={onListExpand}
            onRename={onListRename}
            onColor={onListColor}
            onMove={onListMove}
            onDelete={onListDelete}
            onCardAdd={onCardAdd}
            onCardOpen={onCardOpen}
            onCardEdit={onCardEdit}
            onCardDelete={onCardDelete}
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
