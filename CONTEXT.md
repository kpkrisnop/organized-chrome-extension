# Context

Glossary for Organized. Terms only — no implementation detail. If a word here
disagrees with the code, say so rather than inventing a third name.

## Board

A named set of Collections. A browser profile has one or more Boards and shows
one at a time, the **open Board**, which is what gets exported, imported, and
backed up. The first Board cannot be removed.

In code a Board's contents are the `lists` array; `organized_boards` holds only
ids and names.

## Connection

The link between one Board and one Notion database. A database belongs to at
most one Board per browser. Disconnecting deletes nothing on either side.

## Key

A Notion API token saved in this browser under a name. Several Boards can use
the same Key.

## Sync

Making a Board and its Notion database equal, in both directions. **A Sync is
not a Backup**: a deletion is synced too. Recover from the Notion trash, or
from a Backup.

## Collection

A titled group of Cards within the Board. A Collection belongs to exactly one
Board and owns its Cards; deleting it deletes them.

**Canonical in all user-facing text.** The code calls this a `list`
(`lists`, `handleListDelete`, the `organized_lists` storage key) and will keep
doing so — renaming the storage key would mean migrating live data for no user
benefit. Use "Collection" in UI copy, docs, and commit messages; expect `list`
when reading source.

## Card

One saved link inside a Collection: a URL plus a title the user can override
and an optional description. A Card belongs to exactly one Collection at a
time. Moving a Card between Collections is a move, not a copy.

## Tab

A live browser tab, shown in the right sidebar. **A Tab is not a Card.** It has
no place in the Board and disappears when the browser tab closes. Dragging a
Tab into a Collection *creates* a Card from it; the Tab itself is unaffected.
The two are visually similar and routinely confused — they are distinct kinds.

## Export vs Backup

Both write the identical file format: the whole Board as JSON. They differ only
in who triggers them and where the file lands.

- **Export** — user clicks a button; file lands in Downloads.
- **Backup** — happens automatically; file lands in a private GitHub repo.

Because the formats are identical, a Backup can be restored through Import.
That equivalence is load-bearing: changing one format without the other breaks
restore silently. Treat them as one format with two destinations.

## Restore

Bringing a Board back from an exported or backed-up file. Restore **replaces**
the entire Board — it is not a merge, and there is no partial restore.
