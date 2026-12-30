# Sync a board with Notion

Each board can have its own Notion database. Every link is one row. Edit, add, move and delete on either side.

## Connect

1. In Notion's [developer portal](https://app.notion.com/developers/connections), make a new connection with an **API token**. Allow it to read, update and insert content.
2. In Notion, open an empty database, or a page in which Tabonize may make one. Under **••• > Connections**, add your connection. The key then has access to this and nothing else.
3. In Tabonize, open **Settings > Notion keys**, click **Add a key**, paste the token and click **Add key**.
4. In **Settings > Boards**, press the pencil of a board. Choose the key and the database, or **New database in the page …**, and click **Connect**. If both sides already have links, Tabonize shows the numbers first and joins them after **Join them**.

The first sync sends about 2 to 3 links per second. Keep the tab open. If you close it, the sync continues the next time you open the board.

To use the same links on another computer or in another Chrome profile, do steps 3 and 4 there with the same database.

**Change connection** connects a board to another database, or to the same one with another key. It counts as disconnecting and connecting again: nothing changes in the old database, and Tabonize asks before it joins links on both sides.

To replace a key, open it in **Settings > Notion keys**, paste the new token and click **Replace key**. The new token must have access to every database that used the old one.

## Columns

| Column | Meaning |
|---|---|
| Name | The title of the link |
| URL | The link. `example.com` works too. A row without a usable link is left alone. |
| Collection | The collection. A new option makes a new collection, at the end of the board unless it has a Collection Order. |
| Description | The note of the link |
| Link Order | The position inside its collection. Empty means at the end. |
| Collection Order | The position of the collection on the board, the same number on all its rows |
| Image, Site, Site Description, Author, Published | What the website says about itself. Only `https` pictures. |
| Added | When the link was saved |
| Favourite | Ticked for a link with a star |

The first five are needed for syncing. Tabonize adds the others by itself. If you have a column with one of those names but another type, Tabonize leaves it alone and does not sync that detail.

Other columns are yours. Do not rename the columns in this table or change their type. Only the title column may have any name. In Notion, group a view by Collection and sort by Link Order to see the board as it is here.

### Update from 2.0.0

The first sync with 2.1.0 renames **Order** to **Link Order**, adds the new columns and fills them, about one row per second. **Update every computer:** 2.0.0 stops syncing with the database after that. It shows an error and removes nothing.

The first computer that syncs gives its order of collections to the others. If the options of the Collection column have the better order, press **Settings > Boards > Use the order in Notion** on that board.

## Rules

- **When:** the open board syncs when a tab opens or is shown again, every minute while it is visible, and about 3 seconds after an edit. The sync button and **Sync now** do it at once. Other boards sync when you open them, press **Sync now**, connect them, import into them or delete a duplicate link there. A link saved with the toolbar button is sent when a New Tab page shows its board.
- **Both sides changed the same link:** changes to different fields are both kept. The same field: the change made in Tabonize wins. The order of links and of collections: Notion wins.
- **To move a collection in Notion**, change Collection Order on all its rows, or on most of them. Sorting on one computer (A to Z, by date) only changes the view there and is not sent. When you change a sorted order by hand and keep it, that is the new order of the links or collections, and it is sent.
- **The same link added on two computers:** it becomes one if name and note agree. Otherwise both stay.
- **Deleted on one side, edited on the other:** the edit wins and the link stays.
- **Typing in Notion during a sync:** each row is looked at again just before it is changed or trashed, and what was typed is merged first.
- **Undo** brings the same row back from the Notion trash, with your own columns.
- **A full workspace:** edits are still sent. If more than half of the board was replaced, the old rows stay until there is room.
- **Deleting** moves the row to the Notion trash, and trashing a row removes the link here.
- **More than half of a board (and more than 10 links) removed at once:** Tabonize asks before it trashes the rows. The same the other way: if that many rows are gone from Notion, it asks before it removes the links here, and sends nothing until you answer. Links that you keep get new rows; the old ones stay as they are, with your own columns.
- **Notion cannot be read, the database is in the trash, or every row is gone:** nothing is removed here. That includes the only link of a board: if it was removed on purpose, disconnect and connect again.
- **Emptied Name, URL or Collection** in Notion is filled in again. If you empty a Description there, the note here is emptied too.
- **Import** into a connected board changes Notion too. The same link in the same collection keeps its row.

## Limits

- The colour of the collections and empty collections are not in Notion. Each computer keeps its own.
- When the last link of a collection is moved or removed in Notion, the collection disappears here.
- Commas in a collection name become spaces in Notion. Names that differ only by case are one collection there.
- A link over 2000 characters, or one other computers would refuse (`javascript:`, `data:`), is left empty in Notion. If the row had a link before, Notion keeps the old one.
- A title over 2000 or a note over 50,000 characters is cut in Notion and on other computers.
- A free Notion workspace with two or more members has a limited number of blocks, and each row is one.
- A link can end up there twice when it was changed in two places before they knew of each other. No link is lost. It can happen when:
  - its row was removed while two computers gave it different names
  - it was deleted here, edited on another computer, and then brought back with Undo
  - the connection dropped while it was sent as a new row, and its address was changed in Notion right after

  Tabonize keeps both, because it cannot tell them from a link that you saved twice. **Settings > Boards > Find duplicate links** shows them when the address is the same.
- The key is stored unencrypted in this browser profile and is sent only to api.notion.com.
