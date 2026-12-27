import { useState } from 'react'
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import List from './List'
import { generateId } from '../utils/helpers'

export default function Board({ lists, onListRename, onListDelete, onCardAdd, onCardEdit, onCardDelete, onAddList }) {
  const [isAddingList, setIsAddingList] = useState(false)
  const [newListTitle, setNewListTitle] = useState('')

  function handleAddList() {
    const title = newListTitle.trim()
    if (!title) return
    onAddList({ id: generateId(), title, cards: [] })
    setNewListTitle('')
    setIsAddingList(false)
  }

  function handleKeyDown(e) {
    if (e.key === 'Enter') handleAddList()
    if (e.key === 'Escape') { setNewListTitle(''); setIsAddingList(false) }
  }

  const listIds = lists.map((l) => l.id)

  return (
    <div className="board">
      <SortableContext items={listIds} strategy={verticalListSortingStrategy}>
        {lists.map((list) => (
          <List
            key={list.id}
            list={list}
            onRename={onListRename}
            onDelete={onListDelete}
            onCardAdd={onCardAdd}
            onCardEdit={onCardEdit}
            onCardDelete={onCardDelete}
          />
        ))}
      </SortableContext>

      {isAddingList ? (
        <div className="add-list-input-wrapper">
          <input
            className="add-list-input"
            placeholder="Collection name…"
            value={newListTitle}
            autoFocus
            onChange={(e) => setNewListTitle(e.target.value)}
            onKeyDown={handleKeyDown}
          />
          <div className="add-list-actions">
            <button className="card-input-save" onClick={handleAddList}>Add</button>
            <button className="card-input-cancel" onClick={() => { setNewListTitle(''); setIsAddingList(false) }}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <button className="add-list-btn" onClick={() => setIsAddingList(true)}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
          </svg>
          New collection
        </button>
      )}
    </div>
  )
}
