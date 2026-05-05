# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

This is a **local-first Chrome extension** (New Tab replacement) — a Toby-like bookmark manager. The project is currently in the planning/bootstrap phase. The implementation plan is in [MASTER_PLAN.md](MASTER_PLAN.md) and the seed data is in [organized.json](organized.json).

## Tech Stack

- **Framework**: React + Vite
- **Styling**: Vanilla CSS only (no Tailwind) — precise aesthetic control is required
- **Drag-and-drop**: `@dnd-kit/core` + `@dnd-kit/sortable`
- **Extension**: Manifest V3, replaces the `newtab` page
- **Storage**: `chrome.storage.local` (no cloud sync)

## Extension Permissions

`tabs`, `storage`, `favicon` — declared in `manifest.json`.

## Data Format

`organized.json` is the seed/export format. Structure: `{ version: 3, lists: [{ title, cards: [{ title, url, customTitle, customDescription }] }] }`.

## Development Commands (once initialized)

```bash
npm install        # Install dependencies
npm run dev        # Dev server (note: extension must be loaded unpacked in Chrome, not via dev server)
npm run build      # Build extension output to dist/
```

To test in Chrome: build first, then load `dist/` as an unpacked extension at `chrome://extensions`.

## Architecture (planned)

- `src/newtab/` — main New Tab page entry point
- `src/components/` — React components: `Navbar`, `Board`, `List`, `Card`, `Sidebar`
- `src/utils/storage.js` — `chrome.storage.local` read/write helpers
- `public/manifest.json` — MV3 manifest
- Favicons via `chrome://favicon/size/16@2x/url/<encoded-url>` (local, no third-party API)

## Key Design Decisions

- **Notion-inspired UI**: neutral backgrounds, rounded borders, Inter/Roboto font, light + dark mode via CSS variables
- **No cloud dependency**: all data stays in `chrome.storage.local`; import/export via JSON file
- **Sidebar**: right panel showing live open tabs, drag-to-save into collections
