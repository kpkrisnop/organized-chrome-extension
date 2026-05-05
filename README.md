# Organized

A local-first Chrome extension that replaces the New Tab page with a personal bookmark manager — inspired by Toby. All data stays in your browser via `chrome.storage.local`; nothing is sent to any server.

![Organized screenshot](public/organized_icon.svg)

## Features

- **Collections** — group links into named lists, drag to reorder cards and lists
- **Open Tabs sidebar** — see all your current tabs; drag any tab into a collection to save it
- **Live tab updates** — the sidebar refreshes automatically as you open or close tabs
- **Import / Export** — backup and restore your collections as a JSON file
- **Light & Dark mode** — toggle via the navbar
- **No cloud dependency** — everything stored locally in `chrome.storage.local`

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

- Node.js 18+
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
4. Open a new tab — Organized replaces it

### Development

```bash
npm run dev   # Vite dev server (for component development)
npm run build # Rebuild the extension
```

> After rebuilding, click the reload icon on `chrome://extensions` to pick up changes.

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
          "customDescription": ""
        }
      ]
    }
  ]
}
```

## Permissions

| Permission | Reason |
|---|---|
| `tabs` | Read open tabs for the sidebar |
| `storage` | Persist collections locally |

## License

MIT
