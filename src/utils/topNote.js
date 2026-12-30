/* The one line in the middle of the top bar: which one, and what it says. Pure. */
import { addedAt } from './helpers.js'

export const someLinks = (n) => `${n} ${n === 1 ? 'link' : 'links'}`

/** status: what a screen reader hears. Not the numbers that go by. */
export const readingNote = ({ done, total, isStopping }) => ({
  kind: 'reading',
  text: isStopping ? 'Stopping' : total ? `Reading ${done} of ${total}` : 'Starting to read',
  title: 'Keep this tab open until it is done',
  status: isStopping ? 'Stopping' : total ? `Reading ${someLinks(total)}` : '',
  done,
  total,
})

/** Only pages of which all the text was read count as searched in full. */
function doneNote({ done, total, inTabs, wantsText, texts, full, sites, error }) {
  const note = (text, more) => ({ kind: 'done', text, title: text, status: text, ...more })
  if (error || done < total) return note('Reading stopped', { isStopped: true, ...(error && { title: `Chrome says: ${error}` }) })
  const read = inTabs ? texts : full
  if (read) return note(`Done. ${read} more ${read === 1 ? 'link is' : 'links are'} searched in full`)
  if (sites) return note(`Done. ${someLinks(sites)} now ${sites === 1 ? 'has' : 'have'} website details`)
  return note(inTabs || wantsText ? 'Done. No page could be read in full' : 'Done. No website details were found')
}

/** The line about tabs was closed: it comes back when a board that was imported since then brought one of these links. A link added to that board later does not count. */
const cameWithImport = (forTabs, since) =>
  forTabs.some((link) => since.some(({ board, at }) => link.boardId === board && addedAt({ id: link.id }) <= at))

/**
 * The first line that applies, or null: { kind, text, title, status }.
 * fill: the last reading in this tab, see App.jsx. isSeen: its result was closed. isElsewhere: another page of Tabonize reads. mayRead: page text is on and permitted.
 * counts: what useLinkCounts gives.
 */
export function noteOf({ fill, isSeen, isElsewhere, settings, mayRead, counts }) {
  if (fill?.isRunning) return readingNote(fill)
  if (fill && !isSeen && (fill.total || fill.error)) return doneNote(fill)
  const note = (kind, text) => ({ kind, text, title: text, status: text })
  if (isElsewhere) return note('elsewhere', 'Another page is reading your links')
  if (settings.pageText === null && settings.offerNote && counts.links) return note('offer', 'Search can look inside your pages')
  const { forTabs } = counts
  if (mayRead && forTabs.length && (settings.tabsNote || cameWithImport(forTabs, settings.importedSince))) {
    return note('tabs', `${forTabs.length} more ${forTabs.length === 1 ? 'link' : 'links'} could be searched in full`)
  }
  return null
}
