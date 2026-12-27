# No GitHub backup: Export is the only backup

Up to 1.1.0 every change could be pushed to a file in a private GitHub repo. KP
discontinued it, and 2.0.0 removes it before the settings are rebuilt.

## Decisions

- **Export is now the only backup.** Notion sync does not replace it: a sync
  copies deletions too. The Notion trash helps for a while, but only for boards
  that are connected.
- **The stored key `organized_backup` is deleted on every start.** It holds a
  GitHub token, unencrypted. A token nobody uses should not stay in the browser.
- **Nothing is deleted on GitHub.** The repo and the files in it stay, and the
  token stays valid until it is revoked there.

## Consequences

Nothing makes a copy by itself any more. Whoever wants one has to press Export,
once per board.

A file the old backup wrote has the same format as an Export, so Import still
reads it.
