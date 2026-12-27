import { useEffect, useState } from 'react'
import { removeCard, restoreCard } from '../utils/boardEdits'
import { findDuplicates, placesByCard } from '../utils/duplicates'
import { loadLists, onStorageChange, touchesOverview, updateLists } from '../utils/storage'
import { useAction } from './settingsParts'

const loadAll = (boards) => Promise.all(boards.map(async (board) => ({ board, lists: (await loadLists(board.id)) ?? [] })))

/**
 * The groups are found once, when this opens, so nothing jumps while the user works through them.
 * A link that is deleted keeps its line, with Undo. onChanged: a board was changed here, open or not.
 */
export default function DuplicatesPane({ boards, onChanged }) {
  const [groups, setGroups] = useState(null)
  const [now, setNow] = useState(new Map()) // what is stored now; another tab or a sync can change it too
  const [removed, setRemoved] = useState({}) // by place id: the place as it was when it was deleted here
  const { busy, error, act } = useAction()

  useEffect(() => {
    let latest = 0
    let active = true
    async function look() {
      const mine = ++latest
      const all = await loadAll(boards)
      if (!active || mine !== latest) return
      setGroups((old) => old ?? findDuplicates(all))
      setNow(placesByCard(all))
    }
    look()
    const stop = onStorageChange((changes) => { if (touchesOverview(changes)) look() })
    return () => { active = false; stop() }
  }, [boards])

  // The button is not turned off meanwhile: it would lose the focus of the keyboard.
  const change = (place, edit) => !busy && act(async () => {
    await updateLists(place.board.id, (stored) => edit(stored ?? []))
    onChanged(place.board.id)
  })

  const remove = (place) => {
    setRemoved((all) => ({ ...all, [place.id]: place }))
    change(place, removeCard(place.card.id))
  }
  const undo = (place) => change(place, restoreCard(place.list, place.card, place.index))

  if (!groups) return null
  return (
    <>
      <p className="settings-hint" role="status">
        {groups.length === 0
          ? 'No link is saved twice.'
          : `${groups.length} ${groups.length === 1 ? 'link is' : 'links are'} saved more than once. Nothing is deleted until you press Delete, and one of each always stays.`}
      </p>
      {error && <p className="settings-error" role="alert">{error}</p>}
      {groups.map(({ key, places }) => {
        const isHere = (place) => now.get(place.id)?.key === key
        const left = places.filter(isHere).length
        return (
          <section className="duplicates" key={key} aria-label={key}>
            <h3>{key}</h3>
            {places.map((old) => {
              const here = isHere(old)
              const place = here ? now.get(old.id) : old
              const { board, list, card } = place
              const canDelete = here && left > 1
              const canUndo = !now.has(old.id) && removed[old.id] && boards.some((b) => b.id === board.id)
              return (
                <div className={`duplicate${here ? '' : ' duplicate--gone'}`} key={old.id}>
                  <div>
                    <b>{card.customTitle || card.title || card.url}</b>
                    <small>{boards.length > 1 && `${board.name} › `}{list.title}{card.customDescription && ` · ${card.customDescription}`}</small>
                  </div>
                  {(canDelete || canUndo) && (
                    <button className="btn" onClick={() => (canDelete ? remove(place) : undo(removed[old.id]))}>{canDelete ? 'Delete' : 'Undo'}</button>
                  )}
                </div>
              )
            })}
          </section>
        )
      })}
    </>
  )
}
