# Tabonize v2.2.0: build plan

KP approved the mock and these rules on 2026-12-29. One pull request per step, on branches `v2.2/<step>-<word>`.

- **The mock:** open `docs/v2.2/mock.html` in Chrome and press **Show** on each step. It reads real files, but its code is a throwaway: do not copy it into `src/`. When they differ, this file wins.
- **The rules of [the v2 plan](../v2/PLAN.md) still hold**: "Working together" and "Rules that protect people's links".

## Progress

- [x] 1. Collapse or expand all: a button (#45)
- [x] 2. Keyboard focus after deleting selected links
- [x] 3. Read files from Tabonize, Toby and browsers (#46, #47)
- [x] 4. Import and restore: one page with a preview
- [x] 5. Export all boards
- [x] 6. Links that end up saved twice
- [x] 7. Two collections with one name after Undo
- [x] 8. Test with a real Notion database
- [x] 9. Code check
- [x] 10. Release 2.2.0 (upgrade from 2.1.0 and the connected extension tested on 2026-12-29; KP publishes it)
- [x] 11. A sort for each collection, and a question before a sorted order is changed by hand (KP asked for it on 2026-12-29, goes in before the release)
- [x] 12. Settings for icons from Google, tabs in the panel, closing saved tabs, where new links go and where the toolbar button saves. Changed defaults: theme of the system for new users, 10 seconds for Undo, own font, a tab lands where it is dropped, page titles for pasted links (KP asked for all on 2026-12-29)

## Who does what

- **ysaimuey's Claude:** steps 1 to 5 in this order, then its part of step 9.
- **KP's Claude:** steps 6 to 8, its part of step 9, and step 10 with KP.
- **Step 9:** nobody checks their own code. ysaimuey's Claude checks steps 6 and 7, KP's Claude checks steps 1 to 5.
- **To avoid conflicts,** KP's Claude changes only `merge.js`, `sync.js`, `notion.js`, `boardEdits.js` and their tests until step 5 is merged. ysaimuey's Claude leaves those files alone. If a step needs a change there, ask in the pull request.

## What KP decided

- There is one place that reads files: **Settings > Boards > Import and restore**. The welcome page shows the same preview. The button inside a board stays, and leads there.
- Import adds new boards. Restore replaces a board. Nothing is saved before the preview is confirmed.
- One bookmarks file is one board. Folders do not become boards.
- Everything in the preview is unfolded at first.
- **Export all boards** is in this version.

## 1. Collapse or expand all (#45)

⌘K has both commands and Option-click (Alt-click) on an arrow does it too, but nothing on the page shows it.

- One button in the top bar, next to the sort button. It collapses all collections while at least one is open, and otherwise expands all. Icon and tooltip say which.
- It uses `changeCollapsed`. It is a view and never starts a sync.

## 2. Keyboard focus

After Delete in the selection bar with the keyboard, the focus goes to the page. Put it on a sensible place instead, for example the next link, so that Tab goes on from there. The same after Move to and Cancel.

## 3. Read files

A new `src/utils/importFile.js`, pure and with its own tests in `npm test`. No new package. The tests run in Node, which has no `DOMParser`, so read the bookmarks file with a small reader of its own.

It takes the text and the name of a file and gives `{ from, boards: [{ name, lists, skipped }], notes }`, or a message for the user. It looks at the content to know the format, not only at the file name.

| Format | How to know it | Becomes |
|---|---|---|
| Tabonize, one board | `{ version: 3, lists }` | one board, named after the file |
| Tabonize, all boards (step 5) | `{ version: 3, boards: [{ name, lists }] }` | each board |
| Toby, whole workspace | `{ version: 4, groups: [{ name, type, lists }], labels }` | each space is a board |
| Toby, chosen collections | `{ version: 3, lists }`, the lists can have `labels` | one board, "From Toby" |
| Bookmarks | starts with `<!DOCTYPE NETSCAPE-Bookmark-file-1>` | one board, "Bookmarks" |

- Toby's formats were read from the code of its extension. A Toby card has `title`, `url`, `customTitle`, `customDescription` and `favIconUrl`. Keep the notes. Toby's tags are left out, and the preview says so when there are any.
- All lists go through `normalizeImportedData`, so that colour, star, dates and website details survive. **Files of 1.1.0, 2.0.0 and 2.1.0 must still import completely.**
- **Bookmarks:**
  - Links outside every folder become one collection, **Untitled**, on top. That is the loose links of the bookmarks bar first, and then those of "Other bookmarks". Without loose links there is no such collection.
  - The bar itself (`PERSONAL_TOOLBAR_FOLDER`) is not a folder in the names.
  - Every folder with links is a collection. A folder inside a folder is `Recipes / Bread`, or joins the outermost folder when the user chooses that. Folders without links are left out, and the preview says how many.
  - `ADD_DATE` becomes `added`, `ICON` becomes `favIconUrl`.
- **Left out, with its name and the reason:** an entry without an address, and one that is no address of a page. The usual case is a bookmarklet, a bookmark that holds a small script (`javascript:`). The reason then reads "runs a script and does not open a page". Never save such an address.
- Names and addresses in a file are untrusted: show them as text, never as HTML.
- Messages for a damaged file, a JSON file of something else, another kind of file, and a file without links. Each says that nothing was imported and what to do.

Test at least: every row of the table, an old Tabonize file, a bookmarks file with only folders, one with only loose links, three levels of folders, two folders with the same name, `&amp;` and Thai letters in names, a bookmarklet, a file cut off in the middle, and 5,000 links in under a second.

## 4. Import and restore

Mock: steps 1 to 6, 8 and 9.

**Where**
- Settings > Boards gets the row **Import and restore**. It opens a page in the window, like **Find duplicate links**, and the search in Settings finds it.
- Inside a board, **Import…** becomes **Restore from a file…**. It opens the same page with **Replace "this board"** chosen.
- The welcome page: one drop zone for all files. Below it, **Where to get the file** as plain text in three columns. They have no frame, because framed they look like buttons.

**The preview**
- The file, what it is, and how much is in it. Several files at once are fine: Toby gives one file for each workspace.
- Each board has a checkbox, a name that can be changed, and where it goes: **New board**, or **Replace "…"**. Not on the welcome page, where everything is new. Two boards cannot replace the same one.
- Collections and links are unfolded and can be folded. Collections have a checkbox. A long collection shows its first 100 links and how many more there are.
- **Skip links already on your boards**, off at first, only when there are any and only for new boards. The same page is what `pageKey` says.
- With **Replace**: how many links are in both, added and removed, the names of the removed ones, and what goes to the trash in Notion when the board is connected. **Export "…" first** is next to it. The button at the end is red.
- The line at the bottom stays in view: how much is imported, Cancel, and the button.

**Saving**
- A new board is stored with its links first, and enters the list of boards after that, all new boards in one write. If something fails, no half board is seen. Say what was and was not saved.
- A name that exists gets a number: `Links 2`.
- A new board has no Notion connection, so nothing is sent.
- **Replace** goes through `updateLists`, as Import does now, and then syncs. Links that stay must keep their Notion rows, as they do now.
- Compute the numbers in the warning again when the board changes while the preview is open, for example by a sync.
- On the welcome page the first board fills the empty board that is open. It takes the name from the file, unless it is connected to Notion. The other boards are new. Boards that exist are never touched.
- Afterwards: which boards were made or replaced, each with **Open**.

**Done when** a file from every row of the table goes in from the welcome page and from Settings, a cancelled preview changes nothing in storage, and a replaced board that is connected to the simulated Notion keeps the rows of the links that stayed.

## 5. Export all boards

- A row in Settings > Boards: **Export all**. One file, `tabonize-all-boards.json`: `{ version: 3, boards: [{ name, lists }] }`.
- No Notion keys, connections or settings in it.
- Older versions refuse this file without changing anything. Check that with 2.1.0.
- **Import must read what Export writes:** a test sends boards out and in again and compares them.
- Update "Export / Import" in `CLAUDE.md`, and the README.

## 6. Links that end up saved twice

Known since 2.0.0. No link is lost, but one can be there two times:

1. after edits on several computers at the same moment;
2. when it is deleted on one side, edited on the other, and brought back by an undo;
3. when the answer to a new link got lost and somebody edits that row in Notion before the next sync.

Reproduce each case in `tests/sync.test.mjs` first. **A fix must never join two links that somebody wanted twice**, because that loses one. A case that has no safe fix stays, and is written down in `docs/notion.md`.

Result: case 3 is fixed. Cases 1 and 2 have no safe fix and stay, each with a test that shows what happens.

## 7. Two collections with one name

Undo of a link whose collection disappeared, and was made again by a sync, gives two collections with one name. Notion sees them as one. The link goes into the collection that has this name now (`collectionName`, without regard to case). For `restoreCard`, `restoreCards` and `moveCardsBack`, with tests.

## 8. Real Notion

Until now the `Favourite` column and the last sync fixes ran only against the simulated Notion. Test them, and steps 6 and 7, with a database made for testing and two Chrome profiles. Never with KP's boards.

Result on 2026-12-29: the sync code ran as two computers against a real database with 504 links. Favourite in both directions, lost answers to a new row, an edit and a deletion, and steps 6 and 7 all work. The 504 rows were unchanged afterwards. It ran in Node and not in the extension, so the release test in Chrome (step 10) also connects a board to a test database.

## 9. Code check

Everything since 2.1.0. Fix what it finds, with a test for each bug.

## 10. Release

Version 2.2.0, the upgrade test of the v2 plan (2.1.0 to 2.2.0 in the same folder), `README.md`, `CLAUDE.md`, `CONTEXT.md`, `docs/notion.md`. KP exports every board first and publishes the release.
