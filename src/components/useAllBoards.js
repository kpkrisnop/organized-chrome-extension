import { useEffect, useState } from 'react'
import { loadLists } from '../utils/storage'

/** [{ board, lists }] of all boards. The open board is given, because its newest edits may still be on their way to storage. */
export default function useAllBoards(boards, boardId, lists) {
  const [all, setAll] = useState([])
  useEffect(() => {
    let isOpen = true
    Promise.all(boards.map(async (board) => ({ board, lists: board.id === boardId ? lists : (await loadLists(board.id)) ?? [] })))
      .then((loaded) => { if (isOpen) setAll(loaded) })
    return () => { isOpen = false }
  }, [boards, boardId, lists])
  return all
}
