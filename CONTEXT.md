# Context

Glossary for Tabonize. Terms only — no implementation detail. If a word here
disagrees with the code, say so rather than inventing a third name.

## Board

A named set of Collections. A browser profile has one or more Boards and shows
one at a time, the **open Board**, the only one that syncs by itself.
Settings works on any of them. Every Board can be deleted except the last one.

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
not a backup**: a deletion is synced too. Recover from the Notion trash, or
from an Export.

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
and an optional Note. A Card belongs to exactly one Collection at a
time. Moving a Card between Collections is a move, not a copy.

## Note

What the user wrote about a Card. The code calls it `customDescription`, and
Notion's column is **Description**.

## Favourite

A Card with a star. It stays in its Collection; a star changes nothing else. In
code: `starred`.

## Website details

The name, description, picture, author and date that a website gives about
itself, kept with a Card. **Not a Note**: the user did not write it. In Notion
it has columns of its own. In code: `site`.

## Page text

What the page behind a Card says, without its menus, kept on this computer for
the search. It belongs to an **address**, not to a Card: two Cards with the same
address share it. It is never on a Board, so it is in no Export and not in
Notion. In code: `pageText.js`, keys `organized_page:…`.

A Card is **searched in full** when its whole Page text is there. Otherwise the
search says so and gives the reason.

## Tab

A live browser tab, shown in the right sidebar. **A Tab is not a Card.** It has
no place in the Board and disappears when the browser tab closes. Dragging a
Tab into a Collection, or saving a whole window, *creates* Cards from Tabs; the
Tabs themselves are unaffected, unless the user turned on that saving a window
closes them.
The two are visually similar and routinely confused — they are distinct kinds.

## Duplicates

Cards that open the same page, on any Board. `http` or `https`, `www.` and a
last `/` make no difference; the query and the `#` part do. Nothing removes
Duplicates by itself.

## Export

One Board, or all of them, written to a JSON file in Downloads, when the user
clicks the button. It is the only backup there is, and nothing makes one automatically.

Import reads the same format, and those of Toby and browsers. That is load-bearing: changing what Export writes
without changing what Import reads breaks restore silently.

## Import

Adding new Boards from a file: from Tabonize, Toby, or the bookmarks of a
browser. Boards that exist are not touched. A preview shows what is inside, and
nothing is saved before it is confirmed.

## Restore

Bringing a Board back from a file, in the same place as Import. Restore **replaces**
the entire Board — it is not a merge, and there is no partial restore.
