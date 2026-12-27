import { useEffect, useState } from 'react'
import { generateId } from '../utils/helpers'
import { MAIN, loadBoards, loadConnection, loadKeys, saveConnection, saveKeys } from '../utils/storage'
import { adoptDatabase, checkKey, createDatabase, explain, findTargets, readSource } from '../utils/notion'
import { collectionName } from '../utils/merge'
import { previewConnection } from '../utils/sync'

const NEW_KEY = '+new'
const links = (n) => `${n} link${n === 1 ? '' : 's'}`
const keyLabel = (k) => (k.workspace ? `${k.name} (${k.workspace})` : k.name)

export default function BoardSettings({ board, boards, lists, connection, status, progress, onRename, onRemove, onSync, onClose }) {
  const [name, setName] = useState(board.name)

  function commitName() {
    const next = name.trim()
    if (next && next !== board.name) onRename(next)
    else setName(board.name)
  }

  function handleRemove() {
    const where = connection
      ? `Its links are deleted from this browser. The Notion database "${connection.name}" stays.`
      : 'It is not in Notion: its links are gone for good. Export the board first if you want to keep them.'
    if (confirm(`Remove the board "${board.name}"?\n\n${where}`)) onRemove()
  }

  return (
    <div className="edit-dialog-overlay" onClick={onClose}>
      <div className="edit-dialog" role="dialog" aria-label="Board settings" onClick={(e) => e.stopPropagation()}>
        <p className="edit-dialog-title">Board</p>

        <label className="edit-dialog-label" htmlFor="board-name">Name</label>
        <input
          id="board-name"
          className="edit-dialog-input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={commitName}
          onKeyDown={(e) => { if (e.key === 'Enter') e.target.blur() }}
        />

        <p className="board-section">Notion</p>
        {connection
          ? <Connected board={board} connection={connection} status={status} progress={progress} onSync={onSync} />
          : <Connect board={board} name={name.trim() || board.name} boards={boards} lists={lists} />}

        <div className="edit-dialog-actions">
          <button className="card-input-cancel" onClick={() => { commitName(); onClose() }}>Done</button>
          {board.id !== MAIN && (
            <button className="card-input-cancel board-remove" onClick={handleRemove}>Remove board</button>
          )}
        </div>
      </div>
    </div>
  )
}

/** Runs one action at a time and shows what went wrong. */
function useAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function act(work) {
    setBusy(true)
    setError('')
    try { await work() } catch (e) { setError(explain(e)) }
    setBusy(false)
  }
  return { busy, error, act }
}

function KeyInput({ label, busy, onSubmit }) {
  const [token, setToken] = useState('')
  return (
    <>
      <input
        className="edit-dialog-input"
        type="password"
        value={token}
        onChange={(e) => setToken(e.target.value)}
        placeholder="ntn_…"
        aria-label="Notion API token"
        spellCheck={false}
        autoComplete="off"
      />
      <div className="edit-dialog-actions">
        <button className="card-input-save" disabled={busy || !token.trim()} onClick={() => onSubmit(token.trim())}>
          {busy ? 'Checking…' : label}
        </button>
      </div>
    </>
  )
}

function Connected({ board, connection, status, progress, onSync }) {
  const [replacing, setReplacing] = useState(false)
  const { busy, error, act } = useAction()

  const replaceKey = (token) => act(async () => {
    const about = await checkKey(token)
    const keys = await loadKeys()
    // Other boards can use the same key: the new one must open their databases too.
    for (const other of await connectionsWith(connection.keyId)) await readSource(token, other.dataSourceId)
    await saveKeys(keys.some((k) => k.id === connection.keyId)
      ? keys.map((k) => (k.id === connection.keyId ? { ...k, ...about, token } : k))
      : [...keys, { id: connection.keyId, ...about, token }])
    setReplacing(false)
    onSync()
  })

  // A new connection id makes the sync forget what it knew, so every row counts as new here.
  const getBack = () => act(async () => {
    await saveConnection(board.id, { ...connection, conn: generateId() })
    await onSync()
  })

  const disconnect = () => act(async () => {
    if (confirm(`Stop syncing with "${connection.name}"?\n\nThe links stay here and in Notion. Changes are no longer sent either way.`)) {
      await saveConnection(board.id, null)
    }
  })

  return (
    <>
      <p className="dialog-hint">
        Synced with{' '}
        <a href={`https://www.notion.so/${(connection.databaseId || connection.dataSourceId).replace(/-/g, '')}`} target="_blank" rel="noreferrer">
          {connection.name}
        </a>
        . Every link is a row; changes go both ways.
      </p>
      <p className="dialog-status">
        {progress
          ? progress.total ? `Sending ${progress.done} of ${progress.total}…` : 'Syncing…'
          : `Last sync: ${status.at ? new Date(status.at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : 'not yet'}`}
      </p>
      {(error || (status.error && !progress)) && <p className="dialog-status dialog-status--error">{error || status.error}</p>}

      {status.askRemove && !progress ? (
        <div className="edit-dialog-actions">
          <button className="card-input-save" disabled={busy} onClick={() => onSync({ keep: true })}>Keep them</button>
          <button className="card-input-cancel board-remove" disabled={busy} onClick={() => onSync({ mayRemove: status.askRemove })}>
            Remove {links(status.askRemove)} here
          </button>
        </div>
      ) : status.ask && !progress ? (
        <div className="edit-dialog-actions">
          <button className="card-input-save" disabled={busy} onClick={getBack}>Get them back</button>
          <button className="card-input-cancel board-remove" disabled={busy} onClick={() => onSync({ mayTrash: status.ask })}>
            Move {links(status.ask)} to the Notion trash
          </button>
        </div>
      ) : (
        <div className="edit-dialog-actions">
          <button className="card-input-save" disabled={busy || !!progress} onClick={() => onSync()}>Sync now</button>
          <button className="card-input-cancel" onClick={() => setReplacing(!replacing)}>Replace the key</button>
          <button className="card-input-cancel" disabled={busy} onClick={disconnect}>Disconnect</button>
        </div>
      )}
      {replacing && <KeyInput label="Replace" busy={busy} onSubmit={replaceKey} />}
    </>
  )
}

async function connectionsWith(keyId) {
  const all = await Promise.all((await loadBoards()).map((b) => loadConnection(b.id)))
  return all.filter((c) => c?.keyId === keyId)
}

function Connect({ board, name, boards, lists }) {
  const [keys, setKeys] = useState(null)
  const [keyId, setKeyId] = useState('')
  const [targets, setTargets] = useState(null) // { databases, pages }
  const [target, setTarget] = useState('') // "db:<id>" or "page:<id>"
  const [numbers, setNumbers] = useState(null) // what would be joined; asked before it is done
  const { busy, error, act } = useAction()

  const key = keys?.find((k) => k.id === keyId)
  const mine = lists.reduce((n, l) => n + l.cards.length, 0)

  useEffect(() => {
    loadKeys().then((saved) => {
      setKeys(saved)
      setKeyId(saved[0]?.id ?? NEW_KEY)
    })
  }, [])

  const look = () => act(async () => {
    setTargets(null)
    setTarget('')
    setNumbers(null)
    const databases = await findTargets(key.token, 'data_source')
    const used = await Promise.all(boards.map(async (b) => ({ board: b.name, id: (await loadConnection(b.id))?.dataSourceId })))
    setTargets({ databases: databases.map((d) => ({ ...d, usedBy: used.find((u) => u.id === d.id)?.board })), pages: [] })
    const pages = await findTargets(key.token, 'page')
    setTargets((t) => ({ ...t, pages }))
  })

  useEffect(() => { if (key) look() }, [key?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const addKey = (token) => act(async () => {
    const about = await checkKey(token)
    const entry = keys.find((k) => k.token === token) ?? { id: generateId(), token, ...about }
    const next = [...keys.filter((k) => k.id !== entry.id), entry]
    await saveKeys(next)
    setKeys(next)
    setKeyId(entry.id)
  })

  const removeKey = () => act(async () => {
    const users = await connectionsWith(keyId)
    if (users.length) throw new Error(`This key is in use for "${users[0].name}". Disconnect that board first.`)
    if (!confirm(`Remove the key "${key.name}" from this browser?\n\nIt keeps working in Notion until you delete it there.`)) return
    const next = keys.filter((k) => k.id !== keyId)
    await saveKeys(next)
    setKeys(next)
    setTargets(null)
    setKeyId(next[0]?.id ?? NEW_KEY)
  })

  const connect = () => act(async () => {
    const [kind, id] = [target.slice(0, target.indexOf(':')), target.slice(target.indexOf(':') + 1)]
    const names = [...new Map(lists.map((l) => [collectionName(l.title).toLowerCase(), collectionName(l.title)])).values()].slice(0, 100)
    let database
    if (kind === 'page') {
      database = await createDatabase(key.token, id, name, names)
    } else {
      database = await adoptDatabase(key.token, id, names)
      if (!numbers) {
        const found = await previewConnection(key.token, id, lists)
        if (found.there && found.here) return setNumbers(found)
      }
    }
    // The page starts the sync when it sees the connection.
    await saveConnection(board.id, { conn: generateId(), keyId, ...database })
  })

  if (!keys) return null
  return (
    <>
      <label className="edit-dialog-label" htmlFor="notion-key">Key</label>
      <select id="notion-key" className="edit-dialog-input" value={keyId} onChange={(e) => { setKeyId(e.target.value); setTargets(null); setNumbers(null) }}>
        {keys.map((k) => <option key={k.id} value={k.id}>{keyLabel(k)}</option>)}
        <option value={NEW_KEY}>Add a key…</option>
      </select>

      {keyId === NEW_KEY && (
        <>
          <KeyInput label="Add key" busy={busy} onSubmit={addKey} />
          <p className="dialog-hint">
            In Notion's{' '}
            <a href="https://app.notion.com/developers/connections" target="_blank" rel="noreferrer">developer portal</a>
            , make a connection with an <strong>API token</strong> that may read, update and insert content. Then open the
            database (or a page for a new one) in Notion and add the connection under <strong>••• &gt; Connections</strong>.
            The key is stored unencrypted in this browser profile, so give it access to nothing else.
          </p>
        </>
      )}

      {key && (
        <>
          <label className="edit-dialog-label" htmlFor="notion-target">Database</label>
          <select
            id="notion-target"
            className="edit-dialog-input"
            value={target}
            disabled={!targets}
            onChange={(e) => { setTarget(e.target.value); setNumbers(null) }}
          >
            <option value="">{targets ? 'Choose…' : busy ? 'Loading…' : 'Nothing found'}</option>
            {targets?.databases.map((d) => (
              <option key={d.id} value={`db:${d.id}`} disabled={!!d.usedBy}>
                {d.title}{d.usedBy ? ` (used by the board "${d.usedBy}")` : ''}
              </option>
            ))}
            {targets?.pages.map((p) => <option key={p.id} value={`page:${p.id}`}>New database in the page "{p.title}"</option>)}
          </select>
          {targets && !busy && !targets.databases.length && !targets.pages.length && (
            <p className="dialog-hint">This key sees nothing yet. In Notion, open a database or page, then ••• &gt; Connections, and add it.</p>
          )}
          {numbers && (
            <p className="dialog-status">
              Notion has {links(numbers.there)}, this board has {links(numbers.here)}, and {numbers.both} of them are the same.
              Both sides will then have all of them. Where the same link differs, Notion's version is kept.
            </p>
          )}
          <div className="edit-dialog-actions">
            <button className="card-input-save" disabled={busy || !target} onClick={connect}>
              {numbers ? 'Join them' : target.startsWith('page:') && mine ? `Create and send ${links(mine)}` : 'Connect'}
            </button>
            <button className="card-input-cancel" disabled={busy} onClick={look}>Look again</button>
            <button className="card-input-cancel" disabled={busy} onClick={removeKey}>Remove key</button>
          </div>
        </>
      )}
      {error && <p className="dialog-status dialog-status--error">{error}</p>}
    </>
  )
}
