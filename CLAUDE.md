# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

This is a **local-first Chrome extension** (New Tab replacement) — a Toby-like bookmark manager. It is built and working; `dist/` is loadable as an unpacked extension. The original implementation plan is in [MASTER_PLAN.md](MASTER_PLAN.md) (historical) and the seed data is in [organized.json](organized.json).

## Work in progress: v2.0.0

The approved plan is [docs/v2/PLAN.md](docs/v2/PLAN.md), with a clickable mock in `docs/v2/mock.html` (sample data, throwaway code). Read the plan before changing anything: it has the order of the steps, the rules that protect stored boards, and how pull requests work here. This repo is public: no real bookmarks, keys or private addresses in commits.

## Tech Stack

- **Framework**: React + Vite
- **Styling**: Vanilla CSS only (no Tailwind) — precise aesthetic control is required
- **Drag-and-drop**: `@dnd-kit/core` + `@dnd-kit/sortable`
- **Extension**: Manifest V3, replaces the `newtab` page
- **Storage**: `chrome.storage.local`; each Board can sync both ways with a Notion database (opt-in)

## Extension Permissions

`tabs`, `storage`, `unlimitedStorage` (without it all boards together stop at 10 MB), plus `host_permissions` for `api.github.com` and `api.notion.com` — declared in `public/manifest.json`. (No `favicon` permission; see Favicons below.)

## Data Format

`organized.json` is the seed/export format. Structure: `{ version: 3, lists: [{ title, cards: [{ title, url, customTitle, customDescription }] }] }`.

In memory, `normalizeImportedData` adds a generated `id` to every list and card. Cards created by dragging a live tab also carry `favIconUrl`. Export writes the in-memory shape as-is, so exported files include those extra fields — `normalizeImportedData` regenerates ids on the way back in, so they round-trip fine.

## Backup / Restore

A board lives in one `chrome.storage.local` key (`organized_lists` for the first board, `organized_lists:<id>` for the others) — uninstalling the extension or clearing site data destroys it. Terminology in [CONTEXT.md](CONTEXT.md).

- **Export**: Navbar button → serializes `{version: 3, lists}` to an `organized.json` download.
- **Import**: Navbar button → replaces the whole board (confirmation prompt first). Also reachable from the first-run [ImportScreen](src/components/ImportScreen.jsx) when the board is empty.
- **Backup**: opt-in, off by default. Pushes the board to a private GitHub repo ~30s after edits settle. Config + token in the `organized_backup` key.

Export and Backup **write byte-identical files**, which is what makes Import a valid restore path. Don't change one format without the other. Both are destructive on restore — replace, not merge.

Export and Import act on the open board. Backup, automatic or by button, pushes every board as stored: the first board uses the configured backup path; another board gets its own file beside it (`configForBoard`).

### How backup reaches GitHub

No git — an extension has no filesystem or shell. [backup.js](src/utils/backup.js) calls the GitHub **Contents API** over `fetch()`; GitHub builds the commit server-side. Per push: `GET` the file for its `sha`, never from the browser's cache → bail if it is the sha of what we would send (no empty commits) → `PUT` the new base64 content with that `sha`. A 404 on the GET means first-ever backup, so the `PUT` omits `sha` and creates the file.

Requires `host_permissions: ["https://api.github.com/*"]` or Chrome blocks the request.

### Backup failure handling

Backups fail silently by nature (expired token, revoked access, deleted repo all look the same), so `isStale()` drives a warning state on the Navbar Backup button when the last *success* is >3 days old, or when backup is enabled but has never succeeded. After a failure, `shouldRun()` backs off for an hour so a dead token doesn't retry on every debounce. Success is never throttled.

The debounce effect in `App.jsx` is keyed on `lists` only, deliberately — a successful push writes `lastRun` back into the backup config, so depending on that config would re-trigger the effect and loop. Config is read from storage before a push, and again after it: only the outcome is written back, and only if repo, path and token are still the same.

See [docs/adr/0001-no-background-worker.md](docs/adr/0001-no-background-worker.md) for why there is no `chrome.alarms` service worker.

## Notion sync

Full rules for users in [docs/notion.md](docs/notion.md), reasons in [docs/adr/0002-notion-sync.md](docs/adr/0002-notion-sync.md).

- One Card is one Notion row, matched by **page id**. There is no id column.
- `organized_notion_base:<board>` is what Notion held after the last sync. Unsent changes are whatever differs from it; there is no queue.
- [merge.js](src/utils/merge.js) is pure: `merge()` brings Notion's changes in, `diff()` lists what to send. Change rules there and add a case to `tests/sync.test.mjs`.
- [sync.js](src/utils/sync.js) order: read all → merge and store board + base in one write → send edits, new rows, deletions → look again for new edits.
- `base.pending` holds the new rows about to be sent, so a sync cut off before the answer knows them again. `base.descColumn` is the id of the Description column: another id means it was made again, so its empty cells are not a wish.
- `base.trashed` holds the pages of the last 50 deleted links, for undo. An update or a deletion reads its row again first; if it changed, `run` starts over (3 times at most) with `fresh`, the rows known better than a query that lags behind.
- `connection.conn` is a random id per connection. A running sync stops when it changes, and a base with another id is ignored.
- **Every board change goes through `updateLists(boardId, change)`** with a pure function from [boardEdits.js](src/utils/boardEdits.js) that finds things by id. Never store a copy of the board a page was holding: with sync, stale copies become deletions in Notion.

## Development Commands

```bash
npm install        # Install dependencies
npm run dev        # Dev server (note: extension must be loaded unpacked in Chrome, not via dev server)
npm run build      # Build extension output to dist/
npm test           # Backup self-check + sync against a simulated Notion (tests/notion-sim.ts, copied from OpenCart)
```

The copy KP uses is loaded from `~/Documents/KP/organized_chrome_extension`, not from `dist/`. An unpacked extension's id, and so its data, follows its folder path: update that folder in place and press Reload. **Never Remove it or load it from another path**; the boards would be gone.

To test in Chrome: build first, then load `dist/` as an unpacked extension at `chrome://extensions`.

## Architecture

- `index.html` + `src/main.jsx` — entry point (repo root, not `src/newtab/`)
- `src/App.jsx` — holds all state. `lists` is the open board. Every mutation goes through `commit(edit)`: shown at once, then the same edit is applied to what is stored. Storage is the truth; `chrome.storage.onChanged` keeps open tabs equal. During a card drag `preview` holds the unsaved picture. Also owns the single `DndContext`.
- `src/components/` — `Navbar`, `Board`, `List`, `Card`, `Sidebar`, `TabItem`, `ImportScreen`, `UndoToast`, `BackupSettings`, `BoardSettings` (name, Notion connection, removal)
- `src/utils/storage.js` — `chrome.storage.local` read/write helpers, keyed `organized_lists` / `organized_theme`
- `src/utils/helpers.js` — `generateId`, `getFaviconUrl`, `normalizeImportedData`, `parseOrganizedFile`
- `public/manifest.json` — MV3 manifest

### Drag and drop

One `DndContext` in `App.jsx` handles three drag types, discriminated by `active.data.current.type`:
- `list` — reorder collections (`onDragEnd`)
- `tab` — dropping a live tab onto a list creates a new card (`onDragEnd`)
- `card` — cross-list moves show in `preview` during `onDragOver`; `onDragEnd` saves the result as one `moveCard`

### Favicons

`getFaviconUrl` uses `https://www.google.com/s2/favicons?domain=<host>&sz=32`. This is a **third-party network request** — the one place the extension is not fully local. Swap it for `chrome://favicon/` (needs the `favicon` permission) if that matters.

## Key Design Decisions

- **Notion-inspired UI**: neutral backgrounds, rounded borders, Inter/Roboto font, light + dark mode via CSS variables
- **No cloud dependency**: everything works from `chrome.storage.local`; Notion and GitHub are opt-in (favicons excepted, see above)
- **Sidebar**: right panel showing live open tabs, drag-to-save into collections
- **Undo**: `undoAction.undo` is an edit that puts back only what was deleted, so changes made since stay
