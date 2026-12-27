import { useState } from 'react'
import { pushBackup, configForBoard } from '../utils/backup'

function formatWhen(ts) {
  if (!ts) return 'Never'
  return new Date(ts).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
}

export default function BackupSettings({ config, lists, boardId, onSave, onClose }) {
  const [enabled, setEnabled] = useState(config.enabled)
  const [repo, setRepo] = useState(config.repo)
  const [path, setPath] = useState(config.path)
  const [token, setToken] = useState(config.token)
  const [status, setStatus] = useState('')
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)

  function draft() {
    return { ...config, enabled, repo: repo.trim(), path: path.trim(), token: token.trim() }
  }

  async function handleBackupNow() {
    setBusy(true)
    setStatus('')
    const now = Date.now()
    try {
      const { skipped } = await pushBackup(lists, configForBoard(draft(), boardId))
      onSave({ ...draft(), lastRun: now, lastAttempt: now, lastError: '' })
      setFailed(false)
      setStatus(skipped ? 'Already up to date — nothing changed.' : 'Backed up.')
    } catch (e) {
      onSave({ ...draft(), lastAttempt: now, lastError: e.message })
      setFailed(true)
      setStatus(e.message)
    }
    setBusy(false)
  }

  return (
    <div className="edit-dialog-overlay" onClick={onClose}>
      <div className="edit-dialog" onClick={(e) => e.stopPropagation()}>
        <p className="edit-dialog-title">Backup</p>

        <label className="backup-toggle">
          <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
          <span>Back up to GitHub after every change</span>
        </label>

        <label className="edit-dialog-label">Repo</label>
        <input
          className="edit-dialog-input"
          value={repo}
          onChange={(e) => setRepo(e.target.value)}
          placeholder="owner/name"
          spellCheck={false}
        />

        <label className="edit-dialog-label">File path in repo</label>
        <input
          className="edit-dialog-input"
          value={path}
          onChange={(e) => setPath(e.target.value)}
          placeholder="organized.json"
          spellCheck={false}
        />

        <label className="edit-dialog-label">Access token</label>
        <input
          className="edit-dialog-input"
          type="password"
          value={token}
          onChange={(e) => setToken(e.target.value)}
          placeholder="github_pat_…"
          spellCheck={false}
        />
        <p className="backup-hint">
          Use a{' '}
          <a
            href="https://github.com/settings/personal-access-tokens/new"
            target="_blank"
            rel="noreferrer"
          >
            fine-grained token
          </a>{' '}
          limited to this one repo, with <strong>Contents: Read and write</strong>. It is
          stored unencrypted in this browser profile — anyone with access to the profile
          can read it, so scope it to the backup repo and nothing else.
        </p>

        {boardId !== 'main' && (
          <p className="backup-hint">This board goes to {configForBoard(draft(), boardId).path}.</p>
        )}
        <p className="backup-status">Last backup: {formatWhen(config.lastRun)}</p>
        {status && (
          <p className={failed ? 'backup-status backup-status--error' : 'backup-status'}>{status}</p>
        )}

        <div className="edit-dialog-actions">
          <button className="card-input-save" onClick={handleBackupNow} disabled={busy}>
            {busy ? 'Backing up…' : 'Back up now'}
          </button>
          <button
            className="card-input-cancel"
            onClick={() => {
              onSave(draft())
              onClose()
            }}
          >
            Save
          </button>
        </div>
      </div>
    </div>
  )
}
