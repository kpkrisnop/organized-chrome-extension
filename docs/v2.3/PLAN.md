# Tabonize v2.3.0: build plan

KP approved this plan and the mock on 2026-12-30. It comes from issue #63: a layout and size for each collection, and more data from a link. One pull request per step, on branches `v2.3/<step>-<word>`.

- **The mock:** `docs/v2.3/mock.html`, made in step 0 with sample data. Its code is a throwaway. When they differ, this file wins.
- **The rules of [the v2 plan](../v2/PLAN.md) still hold**: "Working together" and "Rules that protect people's links".

## The goal

Search finds a link by anything its page says. When it finds nothing, you can trust that: it says how many links it could not search in full, and lists them.

No AI and no server. Page text stays on this computer.

## Progress

- [x] 0. Mock: search, welcome page, collection menu
- [x] 1. Layout and size for each collection
- [x] 2. Better details from Facebook and similar websites
- [x] 3. Read and store page text
- [x] 4. Get the text: new links, old links, links you open
- [x] 5. Search in page text
- [x] 6. Offer it on the welcome page
- [x] 7. Code check
- [x] 8. Language check (done with humanizer; only KP can start unslop, so that part is open)
- [x] 9. Release 2.3.0 (upgrade from 2.2.0 tested on 2026-12-30; KP publishes it)

## Who does what

KP's Claude does all steps (KP, 2026-12-30), and KP publishes the release.

- **Step 7:** nobody checks their own code, so a separate agent that wrote none of it does the check.
- **Order:** step 3 starts after step 2 is merged, because both change `site.js`. Step 1 and the first part of step 5 (the fixes to today's search) depend on nothing and can run beside the others.

## What KP decided

- Text from pages you are signed in to may be saved, off until the user allows it. It is stored unencrypted on that computer, and the setting says so.
- No copies of pictures in this version.
- Semantic search is for the next version.

## 1. Layout and size for each collection

- The ⋯ menu of a collection gets **Layout** and **Size**, built like **Sort links**. The first choice is **Same as the board: Compact**, then all layouts or sizes. Each can be set without the other.
- Stored in `organized_view:<board>` as `look: { own: { [collection id]: { layout, size } } }`, next to `sort`. Pure functions with tests, like `sortOf` and `chooseOwnSort`. Unknown values count as missing. It is a view: it never starts a sync and is not in Export.
- Changing the board's layout or size leaves collections with their own alone.
- `data-layout` and `data-size` move from the board to each collection. They must not stay on the board as well: `[data-layout="list"] .card` would then also match a collection that shows Cards. `medium` has no CSS rule of its own today, so check that Medium works on a board that is Large.
- `List.jsx` takes the note, the picture, the tile and the drag strategy from the collection's own layout.

**Done when** a board shows all five layouts at once in light and dark, a card can be dragged between any two of them, a collapsed collection still works, and the choice survives a restart.

## 2. Better details

- Without a sign-in, a Facebook post gives its author, a picture and about 200 characters. The title becomes `Author: "first words…"` when the page title says nothing more. A title the user typed is never changed.
- Remove the number of notifications in front of a title: `(13) Name` becomes `Name`. Only for a title read from an open tab, and only at the start.
- A tab where you are signed in can have fewer details than the public page. When the tab gives no description and no picture, also try the download, and keep the better value of each field.
- Tests use made-up pages, never a real post.

**To find out first:** what a Facebook tab with a sign-in gives. That was not tested.

## 3. Read and store page text

**The setting:** `pageText`: `null` (not asked), on or off. Off until the user allows it, with the same optional permission as website details. The text next to it says: "Saves the text of your pages on this computer, so search can find them. This includes pages you are signed in to, and it is not encrypted. It is never sent to Notion or anywhere else."

**Storage**
- A new key for each page, `organized_page:<pageKey>`: `{ text, from, at }`, or `{ why, at }` when it could not be read. By address and not by card: a link saved on two boards has one text, and moving, undo or a sync changes nothing.
- It is not part of the board: no sync, no edit of the card, not in `tabonize.json`.
- On start, remove texts that no link on any board uses, but not in the first day after they were saved.
- **Delete all page text** is in Settings, with the space it uses. Turning the setting off asks whether to delete it.
- Measure loading at 500, 2,000 and 5,000 links. If it takes over 300 ms at 2,000, stop and propose IndexedDB in the pull request.

**What is kept**
- The whole text of the page, up to 200,000 characters. A shorter limit would break the promise of the search.
- Without scripts, styles, menus, headers, footers, sidebars, buttons and lists of choices.
- A page on a private network is tried like any other. Only when that fails is this the reason.
- Lines that three or more pages of the same website share come last in the search. They are not left out: a word that is only there would then be reported as missing.
- YouTube: only the title and description. Comments and recommended videos are noise.
- It is text from strangers: show it as text, never as HTML.

**Not read, each with its reason:** sign-in page, refused by the website, page gone, private network, no web page, almost no text. A page that sends you on to a sign-in page must never be saved as the text of the link.

**Tests:** each reason, a page with menus, a Thai page that is not UTF-8, a page over the limit, one text for two cards, and the removal of unused texts.

## 4. Get the text

| Link | How |
|---|---|
| Toolbar button, dragged tab, saved window | From the open tab, right away |
| Pasted link | From an open tab with that page, otherwise by download without cookies |
| Import, Restore, a row from Notion | **Fill in** in Settings, never by itself |
| Text is missing and you open the link from the board in a new tab | From that tab, once it has loaded |

- **Fill in** reads details and text in one go. It says how many it could not read and why, and can be stopped.
- A download never uses cookies. Skip addresses that do something when opened: sign out, unsubscribe, confirm, or a one-time key in the address.
- The last row helps with pages that only a browser can show. It needs the New Tab page to stay open, so it does not work with **open in this tab**. There is no background worker, see ADR 0001.
- The card menu gets **Read page again** and **Remove page text**. A removed one is not read again by itself.

**Done when** each row of the table works in a separate Chrome profile, and nothing is read while the setting is off or the permission is gone.

## 5. Search in page text

**First, fix today's search.** This helps everyone, also without page text:
- Letters in order and typing mistakes count only in titles. In long descriptions they match almost anything.
- Links: show the count and all matches, not 8 without saying so. Long lists are drawn in parts.
- Search also the original title of a renamed link and the name of its board.

**Then the page text**
- Exact, without regard to case. Every word must be on the card or in the page. No word is dropped and no typing mistake is guessed.
- Order: matches on the card first, then **Only in the page**, best first: whole words, words close together, several places.
- A match in the page shows the passage around it with the words marked.
- Letters in order and typing mistakes give a group of their own, **Similar titles**, last. It does not count as found.
- The last line: **311 of 502 links searched in full.** It opens a list of the others with the reason and an **Open** button.
- When nothing was found, the text says only what is true: "311 links do not have it anywhere. 191 others could only be searched by title, note and description." **No link found** is its title. **You have no link with this word** appears only when all links were searched in full.
- Filters and regex work as before. A regex does not search the page text in this version.
- Pure code with tests in `npm test`: Thai without spaces, words split between card and page, no match, a word in 5,000 pages.
- Under 50 ms for a search over 2,000 links. Loading the texts must not delay the first letter typed in ⌘K.

**Done when** `goclas`, `googel drvie` and the other cases of the v2 plan still work, and a search for a word in one page finds exactly that link.

## 6. Welcome page

- After an import or **Start with an empty board**, one page offers **Website details** and **Search in page text**, each with a switch that is on, what it does and what stays private. It says what Chrome will ask. One button turns on what is chosen, one skips. Chrome asks right after the click.
- After an import it also offers **Fill in now**, with the number of links and progress. The board can be used meanwhile.
- Someone who comes from 2.2.0 sees the offer once in ⌘K, not as a window.

## 7. Code check

Everything since 2.2.0. Look hardest at what is read from pages with a sign-in, and that no page text reaches Notion, an export or the page as HTML.

## 8. Language check

KP asked for it on 2026-12-30. After step 7 and before the release, a separate agent goes through every text a user can read: the board, menus, tooltips, search, Settings, the save window, the welcome page, messages and errors, the manifest, `README.md` and `docs/notion.md`. It uses the skills **humanizer** and **unslop**.

- Plain and short, one word for one thing (`CONTEXT.md`), no text that promises more than the app does.
- Warnings about losing links or saving private text keep every fact they have now.
- It changes only texts, and the tests that quote them.

## 9. Release

Version 2.3.0 and the upgrade test from 2.2.0 in the same folder. Update `README.md` (also Permissions and what is stored), `CLAUDE.md` and `CONTEXT.md`. An ADR for page text. KP exports every board first and publishes the release.

## 10. Updates page and progress bar

KP asked for both on 2026-12-30, after trying the build. The bar of **Fill in saved links** looked full from the start in the dark theme. **Settings > Updates** checks for a new version, downloads it, shows the changelog and links to GitHub. It asks GitHub only when that page is opened.

KP then reported three more things from the same build:
- A word in a Facebook post was not found. Facebook sends a download only the first 200 letters, so **Read in tabs** opens what a download could not read, on a click. Facebook's fields to sign in also made Tabonize refuse the text it had read.
- The list of links that were not searched could not be scrolled, and it pushed the results away.
- **Manual order** is shown next to a collection, like every other sort.

## 11. A line in the top bar

KP asked for it on 2026-12-30 and approved a mock. One quiet line in the middle of the top bar, the first of these that applies:

1. **Reading 42 of 180** with a bar and **Stop**, for **Fill in saved links** and **Read in tabs**.
2. **Done**, with how many more links are searched in full, or **Reading stopped**. It goes away after 6 seconds, which start when you look at the page.
3. **Another page is reading your links**, when Tabonize is open twice. Only one page reads at a time.
4. **Search can look inside your pages**, until page text is answered anywhere. **Set up** opens the page of step 6. Nothing is turned on from the bar.
5. **180 more links could be searched in full**: those that a download could not read and a tab may. **Read in tabs** asks first.

- Closing 4 or 5 hides that line for good on this computer. 5 comes back only when a later import or restore brings links that a download could not read.
- Under 1100 px it is one button that opens the same line.
- **Read in tabs** never closes a tab you went to. A link whose page did not show in its tab, such as one that was too slow, is offered again after a day.
- One line fades into the next, and the bar is seen full before **Done**. With less motion in the system settings only the opacity changes.

## Next version, not in this one

- **Semantic search** (KP, 2026-12-30): finds the same idea in other words, and an English page from a Thai query. Off by default, in a separate group **Related** labelled as guesses. It never changes "nothing found".
  - Tested with `multilingual-e5-small` on 502 links and 30 queries written to use other words than the pages: the right link was in the top 5 for 23, against 8 for exact search. 17 without correcting for pages that match everything, so that correction is needed.
  - For things that are not saved it still gives links, and no score separates the two.
  - Cost: about 135 MB for the model and 15 to 29 MB for the runtime, about 260 ms for each piece of text in Chrome, so 11 to 13 minutes for those links.
- Suggesting a filter when you type a website, collection or date.
- Copies of pictures on this computer. Facebook's picture addresses expire, and the card then shows a tile.
- Not planned: AI answers or summaries, page text in Notion.
