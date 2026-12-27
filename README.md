# Tabonize

A local-first Chrome extension that replaces the New Tab page with a personal bookmark manager — inspired by Toby. It was called Organized up to 1.1.0. Your links stay in your browser via `chrome.storage.local`. If you want, a board syncs with your own Notion database.

<img src="public/icon.svg" width="96" alt="Tabonize logo">

## Features

- **Collections** — group links into named lists, drag to reorder cards and lists. While you drag a collection, all of them shrink to one line. The **+** in the top bar adds a link, collection or board, and sorts collections A to Z
- **Search** — ⌘K or Ctrl+K, or `/`, finds links on all boards, open tabs, collections and commands, also with typing mistakes. In a new tab, click the page first: until then the keys go to Chrome's address bar
- **Save from any website** — the button in Chrome's toolbar saves the page you are on, with a note, to a board and collection you choose. Pin it from Chrome's puzzle menu
- **Find duplicate links** — see where the same address is saved twice, on all boards, and delete them one by one
- **Whole sets of tabs** — save a window as a collection, and open a collection as a tab group
- **Notes** — write down why you saved a link; Cards and List show it, search finds it, Notion syncs it
- **Website details** — if you allow it, a saved link gets the website's own description and picture (see [Privacy](#privacy))
- **Collapse and colour** — a click on a title folds a collection to one line; seven colours in its ⋯ menu
- **Open Tabs sidebar** — see all your current tabs; drag any tab into a collection to save it
- **Live tab updates** — the sidebar refreshes automatically as you open or close tabs
- **Boards** — several separate boards, each with its own collections
- **Notion sync** — connect a board to a Notion database: every link is a row, changes go both ways, and it keeps working offline ([how to](docs/notion.md))
- **Import / Export** — save a board as a JSON file and restore it. This is the only backup: Notion sync copies deletions too
- **Light & Dark mode** — toggle in the top bar, or follow the computer
- **Your look** — four card layouts (Compact, Cards, List, Icons) in three sizes
- **Links your way** — open them in a new tab or this one, and switch to a page that is already open
- **Settings** — boards, Notion keys, appearance and shortcuts in one window (⌘, or Ctrl+,)
- **No cloud dependency** — works fully from `chrome.storage.local`; Notion sync is optional

## Tech Stack

| Layer | Choice |
|---|---|
| UI | React 18 + Vite |
| Styling | Vanilla CSS (CSS variables for theming) |
| Drag-and-drop | @dnd-kit/core + @dnd-kit/sortable |
| Extension | Manifest V3, `newtab` override |
| Storage | `chrome.storage.local` |

## Getting Started

### Prerequisites

- Node.js 20+
- Google Chrome

### Install & Build

```bash
npm install
npm run build
```

### Load in Chrome

1. Open `chrome://extensions`
2. Enable **Developer mode** (top-right toggle)
3. Click **Load unpacked** and select the `dist/` folder
4. Open a new tab — Tabonize replaces it

### Development

```bash
npm run dev   # Vite dev server (for component development)
npm run build # Rebuild the extension
```

> After rebuilding, click the reload icon on `chrome://extensions` to pick up changes.

### Update from 1.x

1. Export every board: a file is the only backup.
2. Put the new version in the **same folder** as the old one.
3. Click the reload icon on `chrome://extensions`, then reload the open New Tab pages.

Never click **Remove**, and never load it from another folder: both lose your boards. Boards, Notion connections and the theme stay as they were. The online backup of 1.x is gone, and its stored token is deleted.

## Data Format

Import/export uses a simple JSON schema:

```json
{
  "version": 3,
  "lists": [
    {
      "title": "Collection name",
      "cards": [
        {
          "title": "Page title",
          "url": "https://example.com",
          "customTitle": "My label",
          "customDescription": "My note"
        }
      ]
    }
  ]
}
```

A collection can also have a `color`, and a link the details of its website in `site`. Files from 1.x still import.

## Permissions

| Permission | Reason |
|---|---|
| `tabs` | Read open tabs for the sidebar |
| `storage` | Persist collections locally |
| `activeTab` | Read the page you are on when you press the toolbar button |
| `scripting` | Read the description and picture of a page: with the toolbar button, or from an open tab if you turned on Website details |
| All websites (optional) | The same for a link you paste. Chrome asks when you turn on Website details; without it everything else works |
| `tabGroups` (optional) | Give a tab group the name and colour of its collection. Chrome asks the first time; without it the group has no name |
| `search` | Search the web from ⌘K with the search engine you chose in Chrome |
| `unlimitedStorage` | Go past the browser's 10 MB limit for saved boards |
| `api.notion.com` | Notion sync, only for boards you connect |

## Privacy

Your links stay in this browser, and in your own Notion database if you connect one. Some things still reach others:

- **Icons** come from Google's icon service, which sees the names of the websites you saved.
- **Pictures**, if you turn on Website details, come from the websites themselves. A website can then see that its picture was loaded, but not by which page. **Settings > Appearance > Show pictures** turns them off.
- **Website details** are read when you save a link: with the toolbar button from the page you are on, otherwise only if you turned them on, from the open tab or by downloading the page once without your cookies.

## License

MIT
