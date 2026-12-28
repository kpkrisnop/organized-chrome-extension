# Tabonize v2.1.0: build plan

KP approved the mock on 2026-12-28. Build it in the order below, one pull request per step, on branches `v2.1/<step>-<word>`.

- **The mock:** open `docs/v2.1/mock.html` in Chrome and press **Show** on each step. Its code is a throwaway: do not copy it into `src/`. When they differ, this file wins.
- **The rules of [the v2 plan](../v2/PLAN.md) still hold**: "Working together" and "Rules that protect people's links".

## Progress

- [x] 1. Cancel a drag, search button
- [x] 2. Sort
- [x] 3. Website details: author, date, a picture for every card, fill in old links
- [x] 4. Notion: collection order and the new columns
- [x] 5. Search filters
- [x] 6. Appearance button (#20)
- [x] 7. Gallery (#18)
- [x] 8. Favourites (#19)
- [x] 9. Select several links (#21)
- [ ] 10. Polish: wording and look, without a new design
- [ ] 11. Code check of everything since 2.0.0
- [ ] 12. Release 2.1.0

## What KP decided

- The manual order is the default. Another sort only changes the view, and is kept on each computer. (A to Z was removed from 2.0.0 because one click replaced the manual order. This one cannot.)
- The column `Order` becomes `Link Order`.
- For KP's board, the order of the options in the Collection column in Notion is the right one to start with.
- A magnifier in the top bar opens the same search as ⌘K. Search looks in the name, address, collection, note, site name, site description and author.

## 1. Cancel a drag, search button

A tab that was dropped outside every collection was saved in the nearest one. Now only the collection under the pointer counts. The panel says **Drop here to cancel** while a tab is dragged. Esc cancels too.

## 2. Sort

- A button in the top bar. Collections and links are sorted apart: Manual order, A to Z, Z to A, Newest first, Oldest first.
- The choice is part of the view: `organized_view:<board>` gets `sort: { lists, cards }`. It never changes the board and never starts a sync.
- `card.added` and `list.added` hold when it was made, as an ISO date. Older ones have none; their id ends in the time it was made, and that is used.
- Dragging or moving a collection while collections are sorted changes nothing and offers **Use manual order**. The same for a link inside its collection. A link can still go to another collection.

## 3. Website details

- `card.site` also gets `author` and `published` (a date), when the page gives them.
- In Cards with pictures on, a card without a picture, or with a broken one, shows its icon on a tile.
- **Settings > Links and tabs > Fill in links already saved**: reads each website once, a few at a time, with progress and Stop. Only with the permission for website details. A link that gave nothing is not asked again in the same run.

## 4. Notion

| Column | Type | Holds |
|---|---|---|
| Link Order | number | was `Order`; renamed in place, so nothing in it is lost |
| Collection Order | number | the place of the collection, the same on all its rows |
| Image | url | `card.site.image` |
| Site, Site Description, Author | text | `card.site` |
| Published, Added | date | `card.site.published`, `card.added` |

- A connected database gets the new columns at its next sync. A column of the same name but another type belongs to the user: leave it alone and do without.
- **2.0.0 stops syncing with a database after the rename**, with an error and without removing anything. Update every computer.
- Moving one collection changes only the rows of that collection. Both sides moved: Notion wins, as with links.
- The first computer that syncs with 2.1.0 gives its order to Notion. **Settings > Boards > Use the order in Notion** puts the collections in the order of the options of the Collection column. It is a button and not automatic, because on another board that order can be wrong.
- Details on both sides at the first sync: Notion's are kept, an empty cell is filled in.
- A column that was deleted and made again is empty. That is not a wish to empty anything here.

## 5. Search filters

KP approved this on 2026-12-28, and wants it to look better than the mock.

First fix the known bug of step 4: in 1 of 1500 random runs a collection move is taken back by another computer. Then review that fix.

A filter button in the search: collection, site, added from and to, and a switch for regex. No range of letters: sorting A to Z does that, and the regex `^[a-c]` too.

## Steps 6 to 9: requests of ysaimuey

KP put all four into 2.1.0 on 2026-12-28. Sorting by name, date and collection (#19) and the sort button (#20) are done in step 2.

### 6. Appearance button (#20)

- A button in the top bar, next to the sort button, with the card layouts and the card sizes. The present ones are ticked.
- It changes the same settings as **Settings > Appearance** (`handleSetting` with `layout` and `size`). No new stored data.

### 7. Gallery (#18)

- A fifth layout, `gallery`, in `LAYOUTS`: a large picture on top, the title and the website under it. Notes and author are not shown.
- A link without a picture, or with **Show pictures** off, shows the icon tile (`SiteTile`).
- The three sizes work, and so does dragging. It is also in Settings, with its small drawing, and in ⌘K.

### 8. Favourites (#19)

- `card.starred` is `true`, or missing. `normalizeImportedData` keeps it, so it survives Export and Import. A test covers that.
- A star on the card: shown when hovering, and always when it is a favourite. Also in the ⋯ menu.
- Sort links: **Favourites first**, then the manual order. In the search filters: only favourites.
- **Notion:** a checkbox column `Favourite`. KP's Claude adds it, after the rest of this step is merged. Leave `merge.js`, `sync.js` and `notion.js` alone.

### 9. Select several links (#21)

- A checkbox appears on a card when hovering. Once one is ticked, all cards show theirs, and a click on a card selects it. Shift-click selects a range inside a collection. ⌘-click and Ctrl-click still open a link in a new tab.
- A bar shows how many are selected, with **Move to**, **Open**, **Delete** and **Cancel**. Esc cancels too.
- Move and Delete are **one edit and one Undo** each, as pure functions in `boardEdits.js` that find links by id, with tests. Undo puts every link back where it was and keeps what changed in between.
- Open asks first above 15 links, like **Open all**.
- Selected links stay selected during a sync. One that disappears is no longer counted. Changing the board clears the selection.
- Dragging several at once is not in 2.1.0.

## Who does what

- **ysaimuey's Claude:** steps 5 to 9 in this order, one pull request each. Then its part of step 11.
- **KP's Claude:** the known bug of step 4, the Notion column of step 8, step 10 after step 9 is merged, its part of step 11, and step 12 with KP.
- **Step 11:** nobody checks their own code. ysaimuey's Claude checks steps 1 to 4 and 10, KP's Claude checks steps 5 to 9.
- To avoid conflicts, KP's Claude changes only the sync files and their tests until step 9 is merged.

## 10. Polish

Agents go over the text (no AI-sounding wording) and the look (spacing, alignment, contrast, focus, both themes, narrow windows). **This does not overhaul the design:** same layout, colours and components. Proof with screenshots before and after.

## 11. Code check

A fresh review of everything since 2.0.0. Fix what it finds, with a test for each bug.

## 12. Release

Version 2.1.0, the upgrade test of the v2 plan (2.0.0 to 2.1.0 in the same folder, with a test database), `README.md`, `CLAUDE.md`, `CONTEXT.md`, `docs/notion.md`. KP exports every board first, updates every computer, and publishes the release.
