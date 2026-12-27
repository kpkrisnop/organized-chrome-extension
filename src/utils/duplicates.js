import { pageKey } from './helpers.js'

/* all: [{ board, lists }], every board with its collections. A place: where one card is, and the page it opens. */
const placesOf = (all) =>
  all.flatMap(({ board, lists }) =>
    lists.flatMap((list) =>
      list.cards.map((card, index) => ({ id: `${board.id} ${card.id}`, key: pageKey(card.url), board, list, card, index }))))

export const placesByCard = (all) => new Map(placesOf(all).map((place) => [place.id, place]))

/** Pages that are saved more than once: [{ key, places }], in the order of the boards. */
export function findDuplicates(all) {
  const groups = new Map()
  for (const place of placesOf(all)) {
    if (place.key) groups.set(place.key, [...(groups.get(place.key) ?? []), place])
  }
  return [...groups].filter(([, places]) => places.length > 1).map(([key, places]) => ({ key, places }))
}
