/* The layout and size of the collections that do not follow the board, on this computer. Pure, and not part of the board. */
import { LAYOUTS, SIZES } from './settings.js'

const PARTS = { layout: LAYOUTS, size: SIZES }

/** { own: { [id of a collection]: { layout, size } } }. What is missing or unknown follows the board. */
export const withLook = (stored) => ({
  own: Object.fromEntries(Object.entries(stored?.own ?? {}).flatMap(([id, own]) => {
    const known = Object.entries(PARTS).filter(([part, all]) => all.includes(own?.[part])).map(([part]) => [part, own[part]])
    return known.length ? [[id, Object.fromEntries(known)]] : []
  })),
})
export const NO_LOOK = withLook()

/** The layout and size one collection has. */
export const lookOf = ({ layout, size }, look, listId) => ({ layout, size, ...look.own[listId] })

/** part: 'layout' or 'size'. value: null to follow the board again. */
export const chooseOwnLook = (look, listId, part, value) => {
  const { [part]: _, ...others } = look.own[listId] ?? {}
  return withLook({ own: { ...look.own, [listId]: value ? { ...others, [part]: value } : others } })
}
