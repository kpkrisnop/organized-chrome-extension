import { useRef } from 'react'
import { parseOrganizedFile } from '../utils/helpers'

const NEW_BOARD = '+new'

function notionLabel({ connection, status, progress }) {
  if (!connection) return ['Connect Notion', 'Sync this board with a Notion database']
  if (progress) return [progress.total ? `Syncing ${progress.done}/${progress.total}` : 'Syncing…', 'Keep this tab open until it is done. If you close it, the sync goes on next time.']
  if (status.error) return ['Notion', status.error]
  return ['Notion', status.at ? `Synced with "${connection.name}" at ${new Date(status.at).toLocaleTimeString()}` : `Connected to "${connection.name}"`]
}

export default function Navbar({
  theme, onThemeToggle, onExport, onImport, onOpenBackup, backupStale,
  boards, boardId, onSwitchBoard, onAddBoard, notion, onOpenBoard,
}) {
  const [label, hint] = notionLabel(notion)
  const fileInputRef = useRef(null)

  function handleFile(e) {
    const file = e.target.files[0]
    e.target.value = '' // so picking the same file twice still fires onChange
    // ponytail: native confirm/alert, not a styled modal. Swap if it ever needs to look nice.
    parseOrganizedFile(file).then(
      (lists) => {
        const n = lists.length
        if (confirm(`Replace your board with ${n} collection${n === 1 ? '' : 's'} from this file?\n\n${notion.connection ? `Links that are not in the file go to the trash in the Notion database "${notion.connection.name}" too.\n\n` : ''}This cannot be undone — export first if you want a backup.`)) {
          onImport(lists)
        }
      },
      (message) => alert(message)
    )
  }

  return (
    <nav className="navbar">
      <div className="navbar-left">
        <span className="navbar-brand">Organized</span>
        <select
          className="board-select"
          value={boardId}
          onChange={(e) => (e.target.value === NEW_BOARD ? onAddBoard() : onSwitchBoard(e.target.value))}
          aria-label="Board"
        >
          {boards.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          <option value={NEW_BOARD}>+ New board…</option>
        </select>
        <button className="navbar-btn navbar-btn--icon" onClick={onOpenBoard} title="Board settings" aria-label="Board settings">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path strokeLinecap="round" strokeLinejoin="round"
              d="M10.5 6h9.75M10.5 6a1.5 1.5 0 11-3 0m3 0a1.5 1.5 0 10-3 0M3.75 6H7.5m3 12h9.75m-9.75 0a1.5 1.5 0 01-3 0m3 0a1.5 1.5 0 00-3 0m-3.75 0H7.5m9-6h3.75m-3.75 0a1.5 1.5 0 01-3 0m3 0a1.5 1.5 0 00-3 0m-9.75 0h9.75" />
          </svg>
        </button>
      </div>
      <div className="navbar-actions">
        <button
          className={notion.connection && notion.status.error && !notion.progress ? 'navbar-btn navbar-btn--warn' : 'navbar-btn'}
          onClick={onOpenBoard}
          title={hint}
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path strokeLinecap="round" strokeLinejoin="round"
              d="M16.023 9.348h4.992V4.356M2.985 19.644v-4.992h4.992m-4.993 0l3.181 3.183a8.25 8.25 0 0013.803-3.7M4.031 9.865a8.25 8.25 0 0113.803-3.7l3.181 3.182" />
          </svg>
          {label}
        </button>

        <button className="navbar-btn" onClick={() => fileInputRef.current?.click()} title="Import from JSON (replaces your board)">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path strokeLinecap="round" strokeLinejoin="round"
              d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5M7.5 7.5L12 3m0 0l4.5 4.5M12 3v13.5" />
          </svg>
          Import
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".json"
          style={{ display: 'none' }}
          onChange={handleFile}
        />

        <button className="navbar-btn" onClick={onExport} title="Export as JSON">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path strokeLinecap="round" strokeLinejoin="round"
              d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5M16.5 12L12 16.5m0 0L7.5 12m4.5 4.5V3" />
          </svg>
          Export
        </button>

        <button
          className={backupStale ? 'navbar-btn navbar-btn--warn' : 'navbar-btn'}
          onClick={onOpenBackup}
          title={backupStale ? 'Backup is out of date — open settings' : 'Backup settings'}
        >
          {backupStale ? (
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round"
                d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" />
            </svg>
          ) : (
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round"
                d="M2.25 15a4.5 4.5 0 004.5 4.5H18a3.75 3.75 0 001.332-7.257 3 3 0 00-3.758-3.848 5.25 5.25 0 00-10.233 2.33A4.502 4.502 0 002.25 15z" />
            </svg>
          )}
          Backup
        </button>

        <button className="navbar-btn" onClick={onThemeToggle} title="Toggle theme">
          {theme === 'light' ? (
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round"
                d="M21.752 15.002A9.718 9.718 0 0118 15.75 9.75 9.75 0 018.25 6c0-1.33.266-2.597.748-3.752A9.753 9.753 0 0021.75 12c0 1.074-.14 2.115-.498 3.002z" />
            </svg>
          ) : (
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round"
                d="M12 3v2.25m6.364.386l-1.591 1.591M21 12h-2.25m-.386 6.364l-1.591-1.591M12 18.75V21m-4.773-4.227l-1.591 1.591M5.25 12H3m4.227-4.773L5.636 5.636M15.75 12a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0z" />
            </svg>
          )}
        </button>
      </div>
    </nav>
  )
}
