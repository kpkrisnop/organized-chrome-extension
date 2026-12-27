# Tabonize v2.0.0: build plan

KP renamed Organized to Tabonize and chose a new icon on 2026-12-27. The storage keys keep the old name, because renaming them can lose boards. Exports are now `tabonize.json`; an old `organized.json` still imports.

KP approved this plan and the mock on 2026-12-27. Build it in the order below, one pull request per step.

- **The mock:** open `docs/v2/mock.html` in Chrome. Press **Show** on each step. It shows how things look and behave. Its code is a throwaway: do not copy it into `src/`.
- **When they differ, this file wins.** The mock leaves things out, and those are listed here.
- **Read first:** `CLAUDE.md`, `CONTEXT.md` (the words to use), `docs/notion.md`, and both files in `docs/adr/`.

## Progress

Tick a step in the same pull request that finishes it.

- [x] 1. Remove GitHub backup
- [x] 2. Top bar, settings window, boards and Notion keys
- [x] 3. Add and sort
- [x] 4. Card layout and size
- [x] 5. Collapse and colour
- [x] 6. ⌘K and fuzzy search
- [x] 7. Notes and site details
- [x] 8. Save from any website
- [x] 9. Open all, save window, find duplicates
- [x] 10. Release 2.0.0

## Working together

- Branch from `main`, named `v2/<step>-<word>`, for example `v2/3-add-and-sort`. Never push to `main`.
- Every pull request: what changed and how it was checked. `npm test` and `npm run build` pass.
- **Proof KP can check by eye:** anything visible gets screenshots in light and dark, before and after, in the pull request's **Artifacts** tab. See below.
- **You review and merge your own pull requests.** KP decided this on 2026-12-27. First review the whole diff as if someone else wrote it, against this plan and the rules below, and fix what you find. Write in the pull request what the review found. Merge when the check `checks` passes, then start the next step from the new `main`.
- Still KP's: a question about what to build, and publishing the release (step 10). Ask in the pull request and wait for the answer to that question.
- Something here is wrong, unclear or harder than it looks: ask in the pull request before building something else.
- Do not add features that are not in this file. Write ideas in the pull request.
- **This repo is public.** No real bookmarks, keys, tokens, home addresses or private screenshots in commits, pull requests or test data. `organized.json` and `tabonize*.json` are ignored by git for this reason.
- Try the extension in a **separate Chrome profile**, with a Notion database made for testing. Never with KP's boards.

### Proof in the Artifacts tab

KP follows the work by looking at pictures, not by reading the diff. Pull request artifacts are a GitHub preview: each person turns them on under **profile picture > Feature preview > Pull request artifacts**.

1. Once: `gh extension install github/gh-pr-artifact`
2. Take real screenshots of the built extension, with sample data only. Look at each one before publishing: this repo is public.
3. Write `proof.md` outside the repo: one line per thing KP must check, with its picture under it. Say plainly what was not checked.
4. Publish it, and publish again under the same name after every change that makes it out of date:

```bash
gh pr-artifact publish <number> --name proof --body-file proof.md \
  --attach ./before.png --attach ./after.png
```

Put the link to the artifact in the pull request's description. If publishing fails, add the screenshots to the description instead. A cloud session may be able to do neither: then say so in the description and list what to look at. KP's Claude can add the screenshots later. The merge does not wait for them.

## Rules that protect people's links

Breaking one of these can delete somebody's bookmarks, here or in Notion.

1. **Never rename an existing storage key.** A board from 1.1.0 must open unchanged in 2.0.0.
2. **Every change to a board goes through `updateLists`** with a pure function from `boardEdits.js` that finds things by id. Undo too: it puts back what was removed or the old order. It never writes back an old copy of the board. With sync, a stale copy becomes deletions in Notion.
3. **Never add `"key"` to the manifest** and never tell anyone to Remove the extension. Both can lose the stored boards.
4. **`merge.js` stays pure.** A change in its rules needs a case in `tests/sync.test.mjs`.
5. **New fields are optional.** Files from 1.x still import, and the format stays `version: 3`. A new field on a card or collection must also be kept by `normalizeImportedData`, otherwise Import drops it.
6. **Text from websites is untrusted.** Show it as text, never as HTML. Only `https:` pictures.

## New stored data

| Key or field | Holds |
|---|---|
| `organized_settings` | `{ layout, size, showNotes, showPictures, showTabs, openIn, switchToOpenTab, siteDetails, lastTarget }`. Missing values get defaults. |
| `organized_view:<board>` | `{ collapsed: [collection ids] }`. Removed together with the board. |
| `organized_theme` | As today, and also `system`. |
| `list.color` | `red orange yellow green blue purple pink`, or missing. |
| `card.site` | `{ name, description, image }`, or missing. |

View settings are not part of Export. `color` and `site` are. None of it goes to Notion.

---

## 1. Remove GitHub backup

KP discontinued it. Do this first, so that the new settings are built without it.

- Delete `src/utils/backup.js`, `src/components/BackupSettings.jsx`, the backup effect and state in `App.jsx`, its storage helpers and its button. Remove `api.github.com` from the manifest.
- `BoardSettings.jsx` uses the CSS classes `backup-hint` and `backup-status`. Rename them, do not just delete them.
- `backup.test.mjs` also tests `normalizeImportedData`. Move that part to `tests/helpers.test.mjs` and fix `npm test`.
- **On start, remove the stored key `organized_backup`.** It holds a GitHub token.
- Docs: remove it from `README.md`, `CLAUDE.md` and `CONTEXT.md`. Add `docs/adr/0003-no-github-backup.md`: Export is now the only backup, because sync copies deletions too.

**Done when** `grep -ri "github" src public` finds nothing, and a profile that had backup turned on starts without errors and without the key.

## 2. Top bar, settings window, boards and Notion keys

Mock: steps 1 and 2. The model is OpenCart: boards are local, API keys are kept apart, and a board chooses a key and a database.

**Top bar, only this:** name, board switcher, **+** (step 3), sync, theme, settings. The switcher lists the boards, **New board** and **Manage boards**.

**Sync button:** connected, it syncs now and turns while it runs. It never opens Settings: not connected, it is off and its tooltip says where to connect. It shows a red dot after an error or when sync waits for an answer. The tooltip gives the last sync, the progress (`12/40`) or the error.

**Settings window:** floats over the page, topics on the left, search on top. Esc, the × and a click outside close it. ⌘, or Ctrl+, opens it. Keep the keyboard focus inside while it is open.

- **Boards:** every board, with its database, key, last sync and number of links. The pencil unfolds one: name, key, database, Connect or Change connection, Sync now, Disconnect, Export, Import, Delete. **Add a board** makes a local one and unfolds it with the name selected.
- **Notion keys:** name, workspace, used by which boards. Add, rename, replace, remove. A key in use cannot be removed. The token is never shown again after it is saved.
- **Appearance, Links and tabs, Shortcuts:** see the mock. A setting appears in the step that makes it work, never before.

**Not in the mock, and it must stay.** `BoardSettings.jsx` already has all of this logic: move it, do not write it again.

- The question before joining, with the numbers of links on both sides.
- **Keep them / Remove N links here** (`askRemove`), and **Get them back / Move N links to the Notion trash** (`ask`).
- The error text, the progress, **Look again**, the help for making a key, and the check that a replacement key opens every database that uses it.
- A database that another board uses cannot be chosen.
- Import asks first, and says what happens in Notion.

These now work for **any** board, not only the open one. Check each place that uses `boardId`, `lists` or `connection` from `App.jsx`.

**Changing a connection** counts as disconnect and connect: a new `conn` id, no old base, and the join question again.

**Deleting any board except the last one.** Today the first board (`MAIN`) cannot be deleted. Change `deleteBoard`, and every place that falls back to `MAIN` when a board is missing: use the first board of the list. `MAIN` keeps its old storage key. Ask before deleting; for a board without Notion say that its links are gone for good. The Notion database is never touched.

**Done when** you can add, rename, connect, change, disconnect and delete a board that is not the open one, delete `MAIN` and restart, and all sync tests pass.

## 3. Add and sort

Mock: step 3.

- **+** in the top bar: New link, New collection, New board, Save window as collection. Sorting A to Z was built and taken out on 2026-12-27: KP's order is made by hand, and one click replaced it.
- **A new board** starts with one collection called Untitled, with its name selected for typing. Settings does not open. A board added in Settings is named there.
- A new collection goes to the **top**, with its name selected for typing.
- Hovering the gap between two collections shows **+ New collection**, which adds one there. The button at the bottom stays.
- New link opens the save dialog for the topmost collection in view.
- Drag a collection by its header. **While dragging, all collections shrink to one line**, and return afterwards. It uses the `DndContext` in `App.jsx`. The heights change during the drag, so dnd-kit must measure again (`MeasuringStrategy.Always`), and the dragged header must stay under the pointer.
- The ⋯ menu: Rename, Move to top, Move to bottom, Delete.
- A move has Undo. The undo is an edit that orders the collections by a list of ids; collections it does not know keep their place.

The order of collections is not in Notion. That does not change.

**Done when** the last of 30 collections can be dragged to the top in one go, and Undo keeps a card that was added in between.

## 4. Card layout and size

Mock: step 4. Compact, Cards, List, Icons, in Small, Medium, Large. **Compact and Medium are the default and look as today.** The change shows at once, in all open tabs.

Also here: theme Light, Dark, System; hide the open tabs panel; open links in a new tab or this one; switch to a tab that is already open instead of opening it twice.

Use CSS variables and `data-layout` / `data-size` on the board, as the mock does. Dragging cards works in all four layouts: `rectSortingStrategy` is for grids, List may need `verticalListSortingStrategy`.

**Done when** all 12 combinations work in light and dark, with dragging, and with a 200 character title.

## 5. Collapse and colour

Mock: step 5.

- The arrow or the title collapses a collection. Option-click (Alt-click) does all of them. A collapsed one shows its first icons. Renaming moves to the ⋯ menu, because a click on the title now collapses.
- A tab or card can be dropped on a collapsed collection. It opens after about 0.6 s of hovering.
- Collapsing is stored per computer in `organized_view:<board>`. It must not count as a board edit, so it never starts a sync.
- Colour: seven colours or none, in the ⋯ menu. The name is stored, not the hex value. An unknown name counts as none. Check that text stays readable in both themes.

**Done when** both survive a restart, and colours survive Export and Import. A test covers `normalizeImportedData` with a good and a bad colour.

## 6. ⌘K and fuzzy search

Mock: step 6. ⌘K or Ctrl+K, and `/` when nothing is being typed.

- Finds links on **all boards** (title, note, site description, address, collection), open tabs, collections and commands. The last line searches the web.
- Enter opens a link, or switches to the tab when it is open already (setting of step 4). Arrow keys choose, Esc closes. The matching letters are marked.
- Matching goes into `src/utils/fuzzy.js`: pure, no new package, with tests. Best first: whole word, start of a word, letters in order, one or two typos.

Test at least: `googel drvie` finds Google Drive, `goclas` finds Google Classroom, `yotube` finds YouTube, `zzqqxx` finds nothing, a Thai title is found by a part of it, and 1,000 links answer in under 50 ms.

Web search needs the `search` permission (`chrome.search.query`). Check what Chrome tells the user about it.

**To find out first:** a new tab starts with the cursor in Chrome's address bar, so the page may not get ⌘K until it is clicked. Try it on Mac and Windows and write the result in the pull request. If it does not work, propose a solution before building one.

## 7. Notes and site details

Mock: step 7. The note is the existing field `customDescription`, which Notion already syncs as Description. Until now nothing showed it.

- One dialog for saving and editing: link, title, note, collection, and a preview of the site. It warns with **Already saved in …** but does not forbid.
- The ⋯ menu and right-click on a card: Edit, Copy link, Move to, Delete. This replaces the edit button that appears after hovering for one second.
- A dropped tab is saved at once. The message offers **Add note**.
- Cards and List show the note. Without a note they show the site's description. (KP: a note you wrote yourself always comes first.)

**Site details:** site name, description and picture from the page's meta tags (`og:site_name`, `og:description` or `description`, `og:image`).

- Needs `optional_host_permissions` for all websites, plus `scripting`. **Off until the user turns it on.** Chrome only asks after a click, so ask from the switch in Settings and once in the save dialog. Handle "no", and permission that is taken away later.
- An open tab: read the page itself with `chrome.scripting.executeScript`. This works better than downloading: in a test, 8 of 24 websites refused a download.
- A pasted link: `fetch` without cookies (`credentials: 'omit'`), 10 seconds, at most 1 MB, then `DOMParser`. Only `http` and `https`.
- The link is saved first; the details come afterwards as their own edit by card id. When they do not arrive, nothing happens and nothing is shown as an error.
- Never write into the note or the title the user typed. When the link of a card changes, remove `site`: in `editCard`, and in `merge.js` where `favIconUrl` is removed. Add a sync test.
- Pictures come from other websites, which can then see that you opened the board. Load them lazily, with `referrerpolicy="no-referrer"`, and mention it in the README. **Show pictures** turns them off.

Not in 2.0.0: reading details for all links that are already saved.

**Done when** saving works the same with the permission refused, and a page whose description contains `<img onerror>` shows it as plain text.

## 8. Save from any website

Mock: step 8. A button in Chrome's toolbar opens a small window over the page.

- Manifest: `action` with `popup.html`, `activeTab`, `scripting`. Vite needs a second entry page. No permission for all websites is needed here: the click allows this one page.
- Shows the preview, title, note, board and collection. The button names the target: **Save to Links**. It starts with the board and collection used last (`lastTarget`), and falls back when they are gone.
- Afterwards: **Saved to Links**, with Move to, Undo and Show on board.
- Pages Chrome does not let us read (`chrome://`, the Web Store, PDFs): save title and link only.
- It saves with `updateLists` and `addCard`, like everything else. Open New Tab pages update by themselves.
- **No background worker.** The popup does not sync. An open board notices the change; otherwise the link goes to Notion the next time that board is opened. Say so in the window, and add `docs/adr/0004-save-popup.md`, because ADR 0001 asks to look again when there is a second writer.

**Done when** a link saved with no New Tab page open appears on the board and then in Notion, once.

## 9. Open all, save window, find duplicates

- **Open all as a tab group:** named and coloured like the collection. Needs `tabGroups`. Ask first above 15 links.
- **Save window as collection:** all tabs of this window, in a new collection on top, named with the date and time and ready to rename. Skip Chrome's own pages. The tabs stay open. Also in the popup, for the window it is in.
- **Find duplicate links:** not in the mock. Put it in Settings under Boards and in ⌘K. Group the same address across all boards, ignoring `http`/`https`, `www.` and a last `/`, but not the query or the `#` part, because those can be different pages. Show where each one is. Deleting is one by one, with Undo. Never delete by itself. **Show KP a screenshot before finishing this one.**

## 10. Release 2.0.0

- `version` 2.0.0 in `package.json`, `package-lock.json` and `public/manifest.json`.
- **Upgrade test:** in a separate profile load 1.1.0 (tag `v1.1.0`), make two boards, connect one, turn on GitHub backup with a fake token. Then put 2.0.0 **in the same folder** and press Reload. Boards, connection and theme are there, and `organized_backup` is gone. A sync right after sends nothing.
- Import a file exported by 1.1.0.
- Update `README.md` (features, permissions with their reasons), `CLAUDE.md`, `CONTEXT.md` and `docs/notion.md`.
- KP exports every board first, then updates his own copy and publishes the release.
