# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

The extension is called **Tabonize** since 2.0.0; before that it was Organized. The storage keys (`organized_*`) keep the old name: a renamed key loses the boards. Exports are `tabonize.json`; old `organized.json` files still import.

This is a **local-first Chrome extension** (New Tab replacement) — a Toby-like bookmark manager. It is built and working; `dist/` is loadable as an unpacked extension. The original implementation plan is in [MASTER_PLAN.md](MASTER_PLAN.md) (historical) and the seed data is in [organized.json](organized.json).

## The plan of v2.0.0

[docs/v2/PLAN.md](docs/v2/PLAN.md) is what 2.0.0 was built from, with a mock in `docs/v2/mock.html` (sample data, throwaway code). Read its rules before changing anything: they protect stored boards, and say how pull requests work here. This repo is public: no real bookmarks, keys or private addresses in commits.

## Tech Stack

- **Framework**: React + Vite
- **Styling**: Vanilla CSS only (no Tailwind) — precise aesthetic control is required
- **Drag-and-drop**: `@dnd-kit/core` + `@dnd-kit/sortable`
- **Extension**: Manifest V3, replaces the `newtab` page
- **Storage**: `chrome.storage.local`; each Board can sync both ways with a Notion database (opt-in)

## Extension Permissions

In `public/manifest.json`; the reason for each is in [README.md](README.md#permissions). `unlimitedStorage`: without it all boards together stop at 10 MB. (No `favicon` permission; see Favicons below.)

**A new permission with a warning goes under `optional_permissions` or `optional_host_permissions`** and is asked for when it is needed, right after a click. A normal one can turn the extension off at the update until the user accepts it.

## Data Format

`tabonize.json` is the export format (`organized.json` in the repo root, ignored by git, is the old seed in the same format). Structure: `{ version: 3, lists: [{ title, cards: [{ title, url, customTitle, customDescription }] }] }`.

In memory, `normalizeImportedData` adds a generated `id` to every list and card. Cards made from a tab also carry `favIconUrl`. Optional since 2.0.0: `color` on a list, and `site` (`name`, `description`, `image`, since 2.1.0 `author` and `published`) on a card. Since 2.1.0 also `starred: true` on a favourite card, and `added` (ISO date) on both; without it, `addedAt` reads the time from the id. A new field must be kept by `normalizeImportedData`, otherwise Import drops it. Export writes the in-memory shape as-is, so exported files include those extra fields — `normalizeImportedData` regenerates ids on the way back in, so they round-trip fine.

## Export / Import

A board lives in one `chrome.storage.local` key (`organized_lists` for the first board, `organized_lists:<id>` for the others) — uninstalling the extension or clearing site data destroys it. Terminology in [CONTEXT.md](CONTEXT.md).

- **Export**: Settings > Boards → serializes `{version: 3, lists}` to a `tabonize.json` download. **Export all** writes every board to `tabonize-all-boards.json`: `{version: 3, boards: [{name, lists}]}`, without connections, keys or settings. Both are in [exportFile.js](src/utils/exportFile.js). Versions up to 2.1.0 refuse the file with all boards and change nothing.
- **Import and restore**: Settings > Boards, the page [ImportPane](src/components/ImportPane.jsx). It reads files from Tabonize, Toby and browsers, shows a preview and saves nothing before that is confirmed. **Import** adds new boards, **Restore** replaces one. The first-run [ImportScreen](src/components/ImportScreen.jsx) shows the same preview; there the first board fills the empty one.

**Import must keep reading what Export writes**: it is the restore path. Don't change one without the other. Restore is destructive: replace, not merge. New boards go through `addBoards`: links first, then the list of boards in one write, so no half board is ever seen.

Both work on any board, open or not. Export is the only backup, because Notion sync copies deletions too. Up to 1.1.0 there was also an automatic online backup; see [docs/adr/0003-no-github-backup.md](docs/adr/0003-no-github-backup.md). On start, `removeOldBackup()` deletes its stored settings (`organized_backup`), which hold an access token. Do not use that key again.

There is no background worker: see [docs/adr/0001-no-background-worker.md](docs/adr/0001-no-background-worker.md).

## Notion sync

Full rules for users in [docs/notion.md](docs/notion.md), reasons in [docs/adr/0002-notion-sync.md](docs/adr/0002-notion-sync.md).

- One Card is one Notion row, matched by **page id**. There is no id column.
- `organized_notion_base:<board>` is what Notion held after the last sync. Unsent changes are whatever differs from it; there is no queue.
- [merge.js](src/utils/merge.js) is pure: `merge()` brings Notion's changes in, `diff()` lists what to send. Change rules there and add a case to `tests/sync.test.mjs`.
- [sync.js](src/utils/sync.js) order: read all → merge and store board + base in one write → send edits, new rows, deletions → look again for new edits.
- `base.pending` holds the new rows about to be sent, so a sync cut off before the answer knows them again, `base.sent` the edits, so one that arrived does not undo a newer edit made here, and `base.trashing` the deletions, so an undo after one that arrived keeps the link. `base.descColumn` is the id of the Description column: another id means it was made again, so its empty cells are not a wish.
- `base.columns` is `{ field: column id }` of the columns added in 2.1.0 that are usable (`MORE` in `notion.js`), `base.colls` the number of each collection. A field that a row lacks is a column the user keeps for something else. A field that only the base lacks is new: an empty cell is then filled in, any other is kept.
- `base.trashed` holds the pages of the last 50 deleted links, for undo. An update or a deletion reads its row again first; if it changed, `run` starts over (3 times at most) with `fresh`, the rows known better than a query that lags behind.
- `connection.conn` is a random id per connection. A running sync stops when it changes, and a base with another id is ignored.
- **Every board change goes through `updateLists(boardId, change)`** with a pure function from [boardEdits.js](src/utils/boardEdits.js) that finds things by id. Never store a copy of the board a page was holding: with sync, stale copies become deletions in Notion.

## Selecting several links

`picked` in `App.jsx` holds ids, `selected` those that still exist: use `selected`. Move and Delete are one edit (`moveCards`, `removeCards`). `placesOf` is taken before it, for the Undo (`moveCardsBack`, `restoreCards`).

## Boards and settings

- Settings shows **all** boards, read from storage by `loadOverview`. `lists`, `connection` and `syncStatus` in `App.jsx` are about the open board only: never use them for a board in Settings.
- Only the open board syncs by itself. Whatever changes another one (connect, import) calls `onSync(id)`.
- Any board can be deleted except the last one, also `MAIN`, so never assume that `MAIN` exists: fall back to the first board of the list. `MAIN` keeps its old storage key.
- `saveConnection` clears the base in the same write. Changing a connection is a new `conn` id.
- A setting gets its line in `ENTRIES` (`Settings.jsx`) in the step that makes it work. With `setting` (and `options` for a choice) it gets its control by itself, also in the search results.
- `organized_settings` holds what was changed from the defaults in `src/utils/settings.js`; read it through `loadSettings` or `withDefaults`. `organized_theme` is `light`, `dark` or `system`; `loadTheme` stores `system` for a new user and `light` for one from before 2.2.0 who never chose; `localStorage` has a copy that `public/theme.js` reads before the first paint. Both show at once in every open tab.
- `organized_view:<board>` holds the collapsed collections and the sort (`sort.js`). `sort.own` has the collections that do not follow the board: read it through `sortOf`. A `manual` in there only lasts until the board gets another sort for its links (`chooseSort`). `lists` in `App.jsx` is always the manual order; `shownLists` is what you see. Moving something sorted by hand goes through `changeOrder`: it asks (`askBeforeOrder`), then the order on screen becomes the manual one. It is not part of the board, so it never starts a sync. A colour is part of the board (`list.color`, a name from `COLORS`), but not in Notion.
- Card layout and size are `data-layout` and `data-size` on each collection, never on the board, and CSS variables (`--card-*`). `look.own` in `organized_view:<board>` has the collections that do not follow the board: read it through `lookOf` (`look.js`). Compact and Medium are the look of 1.1.0.

## Development Commands

```bash
npm install        # Install dependencies
npm run dev        # Dev server (note: extension must be loaded unpacked in Chrome, not via dev server)
npm run build      # Build extension output to dist/
npm test           # Import check + reading files + preview of an import + order of collections + settings + search + filters + duplicates + sync against a simulated Notion (tests/notion-sim.ts, copied from OpenCart)
```

The copy KP uses is loaded from **`dist/` of KP's own clone** of this repo, in the browser ego. So `npm run build` there changes KP's live copy at the next Reload: build only what is ready to use, and do other work in a git worktree elsewhere. An unpacked extension's id, and so its data, follows its folder path. **Never rename or move that clone, Remove the extension, or load it from another path**; the boards would be gone.

To test: build in a worktree, then load its `dist/` in a separate Chrome profile.

## Architecture

- `index.html` + `src/main.jsx` — entry point (repo root, not `src/newtab/`)
- `popup.html` + `src/popup.jsx` — the window of the toolbar button (`SavePopup`). It writes through `updateLists` and never syncs, see [docs/adr/0004-save-popup.md](docs/adr/0004-save-popup.md). `index.html#board=…&card=…` opens the board at a card
- `src/App.jsx` — holds all state. `lists` is the open board. Every mutation goes through `commit(edit)`: shown at once, then the same edit is applied to what is stored. Storage is the truth; `chrome.storage.onChanged` keeps open tabs equal. During a card drag `preview` holds the unsaved picture. Also owns the single `DndContext`.
- `src/components/` — `Navbar`, `Board`, `List`, `Card`, `Sidebar`, `TabItem`, `ImportScreen`, `UndoToast`, `SelectionBar`, `Menu`, `Icon`, `Dialog` (the frame of every window: Esc, focus), `LinkDialog` (new link, edit a link), `SitePreview`, `Palette` (⌘K: links of all boards, open tabs, collections, commands) with `SearchFilters`, `Settings` (the window: topics, search, focus), `BoardsPane` (name, connection, export, deletion), `ImportPane` (files, preview, what was saved), `KeysPane`, `SettingControl` (switch or choices), `settingsParts`
- `src/utils/storage.js` — `chrome.storage.local` read/write helpers, keyed `organized_lists` / `organized_theme`
- `src/utils/importFile.js` — `readImportFile`: a file from Tabonize, Toby or a browser as boards, or a message for the user. Pure. It has a small HTML reader of its own, because the tests run without `DOMParser`
- `src/utils/importPlan.js` — what the preview of an import counts, and what is saved from it. Pure. A link that is skipped must be on a board that stays: see `planImport`
- `src/utils/fuzzy.js` — the search of ⌘K, pure: `prepare` a text once, then `search`. A position in a prepared text is a position in the title
- `src/components/Offer.jsx` — the page after the welcome page: website details and page text, both on, with one question from Chrome. `null` in `siteDetails` or `pageText` means not answered yet; whoever comes from an older version is asked once in ⌘K (`asksForText`). Any answer, also **Not now**, ends the asking
- `src/utils/pageSearch.js` + `src/components/usePages.js` — the search in page text, exact and pure: `searchPages`, `passageOf`. Short lines that three pages of a website share rank last (`sharedAt`), but are never left out. Letters in order and typos count only in titles (`isExact` in `fuzzy.js`) and are shown as **Similar titles**, not as found. “You have no link with this word” is only for when every link was searched in full
- `src/utils/filters.js` — the filters of ⌘K and its regex, pure. Only links are filtered. `^` and `$` are the start and end of the title or the address
- `src/utils/regexWorker.js` + `src/components/useRegex.js` — a regex typed by the user can take forever, so it runs in a worker that is stopped after a second. Never run one in the page
- `src/utils/site.js` — name, description, picture, author and date of a website (`card.site`), from an open tab or by download. Off until the user allows it: `siteDetails` and `pageText` are `null` before the question, share one permission (`READS`, `handleReading` in `App.jsx`), and are shown as off when it is gone. `cleanSite` in `helpers.js` decides what is kept. It is added after the save as its own edit (`addSite`), only when the card still has that address, and goes when the address changes (`editCard`, `merge.js`)
- `src/utils/page.js` — pure: the title and author of a page (`titleOf`: a title that says nothing becomes `Author: "first words…"`), the number of messages in front of it, and whether a sign-in page came instead
- `src/utils/readText.js` — `readText`: the text of a page without its menus. Chrome sends it into the page, so it can use nothing from outside itself. `textRecord` in `page.js` says why a text is missing (`WHY`)
- `src/utils/pageText.js` — the text of saved pages, `organized_page:<pageKey>`: by address, not by card. It never goes to Notion, into an export or onto a card. Off until the user allows it (`pageText`). A failure never replaces a text, and a download never replaces one read in a tab (`from: 'tab'`): strangers can see another page at the same address. `saveText` checks the setting itself, because a page can answer after it was turned off. It is read when a link is saved, by **Fill in saved links** (`fillIn.js`), and when a link without one is opened from the board (`textOfOpened`)
- `src/utils/fillIn.js` — reads old links: `fillIn` by download, `readInTabs` in background tabs for what a download could not read (`mayReadInTab`). Tabs only open on a click, never a risky address, and each page once: `from: 'tab'` means that a tab showed the page, and it is not offered again. A tab that did not get to the page only writes `tried` (`saveTry`), and the link is offered again after a day; `noPage` (a file) is never offered again. Without the permission or a connection the reading stops and nothing is marked. Every count is in links, so two links with one address are two
- `src/utils/reading.js` — only one page of Tabonize reads at a time (`readAlone`, a Web Lock), and the others show that (`onOtherReading`). It knows the tabs that `readInTabs` opened: one the user went to is theirs, so it is never closed and its sound comes back on. The ids are in `chrome.storage.session` (`organized_reading`), because the page can be closed while it reads
- `src/utils/topNote.js` + `src/components/TopNote.jsx` — the one line in the middle of the top bar: reading, done, another page that reads, the offer of page text, or links left for tabs. `noteOf` decides which, pure. `useLinkCounts` counts after the board is shown, reads each text once and then follows the changes. The settings `offerNote` and `tabsNote` are `false` once that line was closed. Closing the offer is not an answer to `pageText`. `importedSince` has the boards imported after `tabsNote` was closed: only their links bring that line back. A line that fades out is `inert`, and there is never more than one of a kind
- `src/utils/updates.js` + `src/components/UpdatesPane.jsx` — Settings > Updates: the releases on GitHub, asked for only when that page opens. The changelog is the text of each release, up to its **Install** or **Updating** part, so keep those two last. The zip of a release must be attached to it. `chrome.runtime.reload()` loads the new files, but with Developer mode off Chrome then disables the extension
- `src/utils/settings.js` — the settings of this computer and their defaults
- `src/utils/duplicates.js` — `findDuplicates`: the same page saved twice, on all boards. Pure. What counts as the same page is `pageKey` in `helpers.js`, also used for “Already saved in”
- `src/utils/tabs.js` — `openLink`: new tab, this tab, or the tab that already shows the page. `openGroup`: a whole collection as a tab group. `tabGroups` is an **optional** permission: as a normal one, Chrome turns the extension off at the update until the user accepts it
- `src/utils/helpers.js` — `generateId`, `getFaviconUrl`, `normalizeImportedData`
- `public/manifest.json` — MV3 manifest

### Drag and drop

One `DndContext` in `App.jsx` handles three drag types, discriminated by `active.data.current.type`:
- `list` — reorder collections (`onDragEnd`). While it is dragged every collection is one line (`Board` gets `sorting`). `Board` then scrolls, or makes room above or below, so the dragged header stays under the pointer; dnd-kit's own `layoutShiftCompensation` is off because it cannot make room
- `tab` — dropping a live tab onto a list creates a new card (`onDragEnd`)
- `card` — cross-list moves show in `preview` during `onDragOver`; `onDragEnd` saves the result as one `moveCard`. A collapsed collection has no preview: the card goes to its end, or the collection opens after 0.6 s of hovering

### Favicons

Every icon of a website is a `SiteIcon`: the saved one, else from Google through `getFaviconUrl`, else the first letter. Google is a **third-party network request**: only with the setting `googleIcons` on, and never for an internal host name. Do not use `getFaviconUrl` in an `<img>` directly.

### Font

Inter comes with the extension (`@fontsource-variable/inter`, imported in `main.jsx` and `popup.jsx`). Nothing loads from Google Fonts. Its licence must stay in the zip (`public/Inter-LICENSE.txt`).

### Closing saved tabs

With `closeSavedTabs`, tabs are closed only after the collection is in storage. `undoAction.closed` is the Undo: it opens the tabs first and removes the collection only when all of them opened. The save window cannot live on without its tab, so it opens the board with `closed=1` in the address, and the board shows the Undo.

### Website details

Pictures (`card.site.image`) load from the websites themselves: only `https:`, lazily, without a referrer, and only in the Cards and Gallery layouts with **Show pictures** on. Everything from a website is untrusted: show it as text, never as HTML.

## Key Design Decisions

- **Notion-inspired UI**: neutral backgrounds, rounded borders, Inter/Roboto font, light + dark mode via CSS variables
- **No cloud dependency**: everything works from `chrome.storage.local`; Notion is opt-in (favicons excepted, see above)
- **Sidebar**: right panel showing live open tabs, drag-to-save into collections
- **Undo**: `undoAction.undo` is an edit that puts back only what was deleted, so changes made since stay. Undo of a move is `orderLists(ids)`: only the order, and collections it does not know keep their place
