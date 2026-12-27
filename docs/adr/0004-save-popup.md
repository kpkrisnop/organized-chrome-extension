# The toolbar window writes to a board, and still no background worker

[ADR 0001](0001-no-background-worker.md) asks to look again when something other
than the New Tab page writes to a board. Since 2.0.0 the window of the toolbar
button does: it saves the website you are on.

## Decisions

- **The window writes through `updateLists`,** like the New Tab page. Both run in
  the same origin, so the lock covers them, and each change is applied to what is
  stored now. Open New Tab pages follow through `chrome.storage.onChanged`.
- **The window does not sync.** It can close at any moment, and a sync that is cut
  off halfway costs more than one that starts later.
- **Still no background worker.** Nothing is lost without one. A link that is saved
  is in storage. A sync compares the whole board with what Notion had, so it does
  not need to know what changed, or when.

## Consequences

When the board is open in a New Tab page, that page notices the change and sends
it within seconds. Otherwise the link goes to Notion the next time that board is
opened. The window says so.

Until then other computers do not see the link. When that becomes a problem, a
worker that calls `syncBoard` is the next step: `syncBoard` already takes a lock
per board.
