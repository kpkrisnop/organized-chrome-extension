<img src="public/icon.svg" width="72" alt="Tabonize logo">

# Tabonize

Tabonize is a Chrome extension that turns the New Tab page into a board of your links. You sort them into collections, add a note about why you saved them, and find them again with a quick search. It was called Organized up to version 1.1.0.

Your boards are stored in your browser, and you don't need an account. If you like, a board can sync with your own Notion database.

![A web page is saved with a note from the Tabonize toolbar button and appears on the board in a new tab. An open tab is dragged into a collection. A file from Toby is dropped on the import page, which shows the boards, collections and links in it, and after Import they are new boards. A ⌘K search with a typing mistake then finds the saved page](docs/demo/demo.gif)

*Illustrated demo with sample data.*

[Install](#install) · [Keep your boards safe](#keep-your-boards-safe) · [Update](#update) · [Using it](#using-it) · [Notion sync](#notion-sync) · [Privacy](#privacy) · [Permissions](#permissions) · [For developers](#for-developers)

## Install

Choose a place where the folder can stay for good. Moving it later loses your boards.

1. Download the zip of the newest version from [Releases](https://github.com/kpkrisnop/tabonize/releases) and unzip it there. You get a folder called `tabonize`.

   Or build it yourself, with [Node.js](https://nodejs.org) 20 or newer and Git:

   ```bash
   git clone https://github.com/kpkrisnop/tabonize.git
   cd tabonize
   npm install
   npm run build
   ```

2. Open `chrome://extensions` and turn on **Developer mode**, at the top right.
3. Click **Load unpacked** and choose the `tabonize` folder from the zip, or the `dist` folder that the build made.
4. Open a new tab. Start with an empty board, load one from Notion, or drop in a file from Tabonize, Toby or your browser's bookmarks.

To save pages from the toolbar, pin Tabonize from Chrome's puzzle menu.

## Keep your boards safe

> [!WARNING]
> Chrome ties your boards to the folder you loaded the extension from. You lose them if you:
>
> - click **Remove** on `chrome://extensions`
> - move or rename the folder, or a folder it is in
> - load the extension from a different folder

**An exported file is the only backup.** Tabonize never makes one by itself. Notion sync is not a backup, because it copies deletions too.

To export everything, open **Settings > Boards** and click **Export all**. You get one file with all your boards, `tabonize-all-boards.json`. It holds no Notion keys, connections or settings.

For a single board, press the pencil next to it and click **Export**. The first board becomes `tabonize.json`, and the others have their name in it, such as `tabonize-Work.json`.

To put a board back to an exported copy, click **Restore from a file…** in the same place. A file with all boards works too: choose the one you want. You first see which links stay, come and go. Restoring replaces everything on that board, and if it is connected to Notion, the change goes there too. Old `organized.json` files still work.

## Update

**Settings > Updates** shows if there is a newer version and what changed. It has buttons for the backup, the download and the reload. You replace the files yourself:

1. Export all boards.
2. Used the zip? Replace the files inside your `tabonize` folder with the ones from the new zip, and keep the folder where it is.

   Built it yourself? In the same folder as before, run:

   ```bash
   git pull
   npm install
   npm run build
   ```

3. On `chrome://extensions`, press the reload icon on Tabonize. Then reload any New Tab pages that are still open.

### From version 2.0.0, if you sync with Notion

Update Tabonize on every computer. The first sync with 2.1.0 renames a column in your Notion database, and 2.0.0 then stops syncing with it. It shows an error and removes nothing. [The Notion guide](docs/notion.md#update-from-200) has the details.

### From version 1.x

Do the same, and make sure the new version ends up in the folder Chrome already uses. If you loaded a copy of `dist` from somewhere else, replace the files inside that copy and keep the folder where it is. Then press the reload icon.

Your boards, Notion connections and theme stay as they were. The online backup from 1.x is gone, and Tabonize deletes the access token it had stored in your browser. The token itself stays valid until you revoke it on GitHub.

## Using it

### Save links

- The toolbar button saves the page you are on. You can change the title, add a note, and pick the board and collection.
- The panel on the right lists your open tabs. Drag one into a collection to save it. To cancel, press Esc or drop it back on the panel.
- **Save window as collection**, in the **+** menu, saves all tabs of a window at once.
- **Add link** under a collection takes a link you paste.

If you save a page with the toolbar button or **New link** and already have it, Tabonize tells you where. **Find duplicate links** in the settings lists every address you saved more than once. You choose what to delete.

### Bring links from elsewhere

**Settings > Boards > Import and restore** reads these files, and so does the welcome page:

- **Toby:** export the workspace as JSON. Each space becomes a board. Tags are left out.
- **Chrome and other browsers:** export the bookmarks as an HTML file. They become one board, with a collection for each folder.
- **Tabonize:** a file from **Export**.

You see everything that is inside, and choose what you want. Nothing is saved before you press **Import**, and your other boards stay as they are.

### Tidy up

Point at a link and tick its box to select it. After that, a click selects more links, and Shift-click selects everything in between. The bar at the bottom moves, opens or deletes them all at once. **Undo** puts them back where they were.

The star on a link makes it a favourite. The sort button can put favourites first.

### Find them again

Press ⌘K, or Ctrl+K on Windows and Linux. The search covers the links on all your boards, their notes and website details, your open tabs and your collections. It copes with typing mistakes in titles, and it can also run commands or search the web.

Turn on **Settings > Links and tabs > Search in page text** to find a link by anything its page says. Tabonize then saves the text of your pages on this computer. Links it finds that way are listed under **Only in the page**, with the passage around your words.

A line below the results says how many of your links were searched in full. Click it to see the others and the reason, such as a page that needs a sign-in. Open a link from that list or from your board, and Tabonize reads the page in the new tab.

**Fill in saved links**, in the same place in the settings, reads the pages of links you already have. While it runs, a line at the top of the board shows how far it is, and you can stop it there. The same line can offer to set up the search in page text, or to read links in tabs. Close it, and it stays away, except that the one about tabs can come back after an import. **Read page again** and **Remove page text** are in the menu you get with a right-click on a link.

The filter button in the search narrows the links down by collection, website, favourites and the day they were added, with or without words. With **Regex** on, what you type is a regular expression: `^[a-c]` finds every title from A to C. A regular expression does not search the text of pages.

In a fresh tab, click the page once before you press the keys. Until then, Chrome sends them to its address bar.

| Keys | What they do |
|---|---|
| ⌘K or Ctrl+K | Search |
| `/` | Search, when you are not typing |
| ⌘, or Ctrl+, | Settings |

### Arrange your boards

- Drag links and collections to reorder them.
- The sort button in the top bar shows collections and links from A to Z, from Z to A, or by the day they were added. This only changes the view in this browser. **Manual order** brings your own order back.
- **Sort links** in the ⋯ menu of a collection gives that collection a sort of its own. It then no longer follows the sort button.
- When you drag a link inside a sorted collection, or move a sorted collection, Tabonize asks first. When you break the sort, the order you see becomes the manual order. **Settings > Appearance** turns the question off.
- Click a collection's title to collapse it. The button next to the sort button collapses or expands all of them, and so does Option-click or Alt-click on a title.
- **Layout** and **Size** in the ⋯ menu of a collection give that collection a look of its own. The others keep following the board.
- The ⋯ menu of a collection gives it a colour, or opens all its links as a tab group.
- Drop an open tab on a link to save it in front of that link. **Settings > Links and tabs** says whether other new links go to the bottom or the top, and where the toolbar button saves.
- **Save window as collection** keeps the tabs open. **Close tabs after saving a window** in Settings closes them, except pinned ones. Text you typed in those pages can be lost.
- You can have several boards, and switch between them in the top bar.
- **Settings > Appearance** has five card layouts, three sizes, and a light, a dark and a system theme. The appearance button in the top bar changes the layout and the size too.
- **Website details** show the description, picture, author and date of a website. Turn them on in **Settings > Links and tabs**. **Fill in saved links** adds them to links you already have.

## Notion sync

You can connect each board to its own Notion database. Every link becomes a row, and changes go both ways. You can keep working offline.

Only the board you have open syncs by itself. A link saved with the toolbar button goes to Notion when a New Tab page shows its board.

Deleting a link here moves its row to the Notion trash, and trashing the row deletes the link here. [The Notion guide](docs/notion.md) explains how to connect a board and what happens when both sides change.

## Privacy

Your boards stay in this browser, and in your own Notion database if you connect one. Some requests do go to other companies and websites:

- **Icons.** A link or open tab without an icon of its own gets one from Google's icon service, which then sees the name of that website. **Settings > Appearance > Get missing icons from Google** turns this off. Names from a home or office network are never sent. A link saved from an open tab uses the icon address the website gave, so that icon can come from the website itself.
- **Website details.** The toolbar button reads the name, description, picture address, author and date from the page you are on. For links you save in other ways, this is off until you turn on **Website details**. Tabonize then reads the open tab, or downloads the page without your cookies. This can happen as soon as you paste a link in the **New link** window, before you save it. **Fill in saved links** does the same for older links, when you start it. **Read in tabs** opens links that could not be read by download in background tabs, reads their page text and closes them. A tab you go to meanwhile stays open. You are signed in there as usual, the websites see a visit, and the links appear in your history. It runs only when you click it.
- **Page text.** This is off until you turn on **Search in page text**. Tabonize then saves the text of the pages you save, on this computer. That includes pages you are signed in to, such as mail, and the text is not encrypted. It is never sent to Notion or anywhere else, and it is not in an exported file. It reads a page in its open tab, or downloads it without your cookies. It does not download addresses that look like they sign you out, end a subscription or hold a one-time key. When you delete a link, its text is removed the next time you open Tabonize. Text that was saved less than a day ago stays until it is a day old. **Delete all page text** in the settings removes all of it at once.
- **Pictures.** They load from the websites themselves, in the Cards and Gallery layouts and in the preview when you save a link. A website can see that its picture was loaded, but Tabonize doesn't tell it which page asked. **Settings > Appearance > Show pictures** turns them off.
- **Notion.** Your Notion key is stored unencrypted in this browser profile, and is sent only to `api.notion.com`.
- **Updates.** Opening **Settings > Updates** asks `api.github.com` for the list of versions. Your boards are not sent. GitHub sees your IP address, as with any request. Tabonize never checks by itself.

If you search the web from ⌘K, your words go to the search engine you chose in Chrome.

## Permissions

| Permission | Why Tabonize needs it |
|---|---|
| `tabs` | To list your open tabs, save them, and switch to a page that is already open |
| `storage` | To keep your boards and settings in this browser |
| `unlimitedStorage` | To store more than Chrome's usual 10 MB |
| `activeTab` | To read the page you are on when you press the toolbar button |
| `scripting` | To read a page's name, description, picture address, author and date, from the toolbar button or from an open tab if you turned on Website details. Also its text, if you turned on Search in page text |
| `search` | To search the web from ⌘K with the search engine you chose in Chrome |
| `https://api.notion.com/*` | To sync the boards you connect to Notion |

Chrome asks you about these two only when you use the feature. You can say no, and everything else still works.

| Optional permission | Why Tabonize asks |
|---|---|
| `https://*/*` and `http://*/*` (all websites) | To read website details for links you save without the toolbar button, and the text of pages. Website details and Search in page text share this permission |
| `tabGroups` | To give a tab group the name and colour of its collection. Without it, the group opens without a name |

## For developers

Tabonize uses React, Vite, plain CSS and dnd-kit, on Manifest V3.

```bash
npm install
npm run build   # builds the extension into dist/
npm test        # runs the tests, with a simulated Notion
npm run dev     # Vite dev server; extension features need the build loaded in Chrome
```

Try your changes in a separate Chrome profile, away from your own boards. [CONTEXT.md](CONTEXT.md) explains the words used in the code, and [docs/adr](docs/adr) the reasons behind the bigger decisions.

### Export file

```json
{
  "version": 3,
  "lists": [
    {
      "title": "Collection name",
      "color": "blue",
      "added": "2026-12-28T09:30:00.000Z",
      "cards": [
        {
          "title": "Page title",
          "url": "https://example.com",
          "customTitle": "My label",
          "customDescription": "My note",
          "starred": true,
          "added": "2026-12-28T09:30:00.000Z",
          "site": {
            "name": "Example",
            "description": "What the website says about itself",
            "image": "https://example.com/picture.png",
            "author": "Ann Example",
            "published": "2026-12-01"
          }
        }
      ]
    }
  ]
}
```

A file from **Export all** has `"boards": [{ "name": "Board name", "lists": [] }]` in place of `lists`.

`color`, `added`, `starred` and `site` are optional. A colour is `red`, `orange`, `yellow`, `green`, `blue`, `purple` or `pink`. Exported files also contain an `id` for each collection and link, and sometimes the address of an icon in `favIconUrl`. Import makes new ids.

## License

[MIT](LICENSE)
