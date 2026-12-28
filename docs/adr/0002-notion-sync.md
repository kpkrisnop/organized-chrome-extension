# Notion sync: page ids, a base, and no background worker

A Board can sync both ways with a Notion database. OpenCart (KP's other
extension) does the same for shopping lists; this follows its model of several
boards with a database each, with a much smaller engine.

## Decisions

- **The page id is the identity.** OpenCart uses its own Item ID column. Here a
  row can be made, or duplicated, by hand in Notion and simply is a new link.
- **A three-way comparison instead of a queue.** We store what Notion held after
  the last sync. Whatever differs from it here is unsent; whatever differs there
  is new. A sync that is cut off loses nothing.
- **The change made here wins** when both sides changed one field. Notion only
  tells when a row changed, not which cell, so "newest wins" cannot be known.
- **Still no background worker.** ADR 0001 says to look again when a second
  writer appears. Notion is one, but only a sync running in the page brings its
  changes in, and unsent edits wait in storage for the next New Tab page.
- **All writes to a board go through one lock and are applied to the stored
  board.** Before, every open tab wrote its whole copy, so an old tab could undo
  newer edits. With sync that would have deleted rows in Notion.

- **The order of the collections is a number on every row** (since 2.1.0). A
  collection has no row of its own, and options of a column cannot be put in
  order through the API. Moving one changes only its rows. The base remembers the
  number of each collection (`colls`), so a move that is half sent is seen as a
  move, and not taken back. Which rows were changed counts, not what most have.

## Consequences

Edits made just before the last tab closes reach Notion when the next one opens.
Every sync reads the whole database: 5 requests for 500 links.
