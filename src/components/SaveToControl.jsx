import { useEffect, useState } from 'react'
import { loadLists } from '../utils/storage'

/** Where the toolbar button saves: the place used last, or one collection. value: { boardId, listId, title } or null. */
export default function SaveToControl({ boards, name, value, onChange }) {
  const [all, setAll] = useState([])
  useEffect(() => {
    let isOpen = true
    Promise.all(boards.map(async (board) => ({ ...board, lists: (await loadLists(board.id)) ?? [] }))).then((loaded) => { if (isOpen) setAll(loaded) })
    return () => { isOpen = false }
  }, [boards])

  const places = all.flatMap((b) => b.lists.map((l) => ({ boardId: b.id, listId: l.id, title: l.title })))
  const current = value && findPlace(all, value)
  return (
    <select
      className="settings-field"
      aria-label={name}
      value={current ? places.findIndex((p) => p.listId === current.list.id && p.boardId === current.board.id) : ''}
      onChange={(e) => onChange('saveTo', e.target.value === '' ? null : places[e.target.value])}
    >
      <option value="">The place used last</option>
      {all.map((b) => (
        <optgroup key={b.id} label={b.name}>
          {places.map((p, i) => p.boardId === b.id && <option key={p.listId} value={i}>{p.title}</option>)}
        </optgroup>
      ))}
    </select>
  )
}

/** { board, list } of a stored place, or nothing when it is gone. A sync can make a collection again with another id, so its name counts too. */
export function findPlace(boards, { boardId, listId, title }) {
  const board = boards.find((b) => b.id === boardId)
  const list = board?.lists.find((l) => l.id === listId) ?? (title && board?.lists.find((l) => l.title === title))
  return list ? { board, list } : undefined
}
