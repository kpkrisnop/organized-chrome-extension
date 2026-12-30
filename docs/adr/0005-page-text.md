# The text of saved pages stays on this computer, and search in it is exact

Search only knew what was on a card. For many links, such as a post on Facebook,
that is next to nothing. Someone who searched and found nothing could not know
whether they had the link. Since 2.3.0 Tabonize can save the text of each page
and search in it.

## Decisions

- **Off until the user turns it on.** The text includes pages with a sign-in, and
  it is not encrypted. The setting says both. Chrome's permission for all websites
  is asked for right after that click, and shared with website details.
- **Only in this browser.** Not in Notion: a row for each page would be large and
  slow, and it would send private pages to another company. Not in an export, which
  is there to bring boards back.
- **One text for each address, apart from the boards.** A sync, a move, an undo or an
  import never touches it, and it can never damage a board. Texts without a link are
  removed once they are a day old.
- **`chrome.storage.local`, not IndexedDB.** 2,000 pages with 18 MB of text load in
  about 0.1 seconds.
- **Exact search, and it says what it could not search.** No typing mistake is guessed
  in page text. "You have no link with this word" appears only when every link was
  searched in full. The others are listed with the reason.
- **An address that does something when it is opened is never downloaded,** such as
  one that signs you out. An open tab can still be read.
- **No search by meaning yet.** In a test with 30 questions in other words than the
  pages used, a small language model had the right link in its first five answers 23
  times. It also gave answers for everything that was not there, so it can never
  support "you have no link".

## Consequences

A page is as it was on the day it was read. **Read page again** renews it.

Some pages cannot be read by downloading them: they need a sign-in, or are drawn by
scripts. They are read when the user opens the link from the board or the search.

Menus, footers and buttons are not saved. Lines that three or more pages of one website
share are found too, but come last, because they are mostly notices.

What you see with a sign-in and what a stranger sees can be two pages at one address. A
text read in an open tab is therefore never replaced by a downloaded one.

Another computer has the same boards through Notion, but not the page text. It has
to read the pages itself.
