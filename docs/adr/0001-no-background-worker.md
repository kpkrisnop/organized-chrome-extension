# Backups run from the New Tab page, not a background service worker

> The backup described here was removed in 2.0.0 ([ADR 0003](0003-no-github-backup.md)).
> The decision against a background worker stands, now for Notion sync ([ADR 0002](0002-notion-sync.md)).
> The toolbar window is a second writer; [ADR 0004](0004-save-popup.md) looked at this again.

Automatic backup is scheduled work, so the obvious MV3 shape is `chrome.alarms`
plus a background service worker. We deliberately did not do that: the New Tab
page is the **only** writer of the Board, so a push triggered by that page
cannot miss a change — if the data moved, the page was open. An alarm would add
a second context that needs its own storage access and its own copy of the
backup logic, to cover a case that cannot occur.

## Consequences

The backup fires on a debounce after edits settle, not on a wall-clock
schedule. If you never edit, no push happens — which is correct, because the
last backup is still current. If you edit and never reopen the page, the
debounce still fires; only closing the tab within the debounce window loses
the push, and the next edit session recovers it.

This holds **only while the New Tab page remains the sole writer.** If a
context menu item, popup, omnibox action, or content script ever writes to the
Board, this reasoning breaks and a background worker becomes necessary. Treat
adding any second writer as a trigger to revisit this decision.
