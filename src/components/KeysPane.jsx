import { useState } from 'react'
import { generateId } from '../utils/helpers'
import { checkKey, readSource } from '../utils/notion'
import { boardsWithKey, loadKeys, updateKeys } from '../utils/storage'
import { Fold, NameField, useAction } from './settingsParts'

const NEW_KEY = '+new'

export default function KeysPane({ overview, view, onView, onSync }) {
  const { keys, boards } = overview
  const toggle = (keyId) => onView({ topic: 'keys', keyId: view.keyId === keyId ? undefined : keyId })

  return (
    <>
      {keys.length > 0 && (
        <div className="folds">
          {keys.map((key) => {
            const users = boards.filter((b) => b.connection?.keyId === key.id).map((b) => b.name)
            return (
              <Fold
                key={key.id}
                title={key.name}
                about={key.workspace ? `Workspace: ${key.workspace}` : 'Workspace unknown'}
                side={users.length ? `Used by ${users.join(', ')}` : 'Not used'}
                open={view.keyId === key.id}
                onToggle={() => toggle(key.id)}
              >
                <Key apiKey={key} users={users} onSync={onSync} onRemoved={() => onView({ topic: 'keys' })} />
              </Fold>
            )
          })}
        </div>
      )}
      {view.keyId === NEW_KEY
        ? <AddKey onAdded={(keyId) => onView({ topic: 'keys', keyId })} onCancel={() => toggle(NEW_KEY)} />
        : <button className="btn settings-add" onClick={() => toggle(NEW_KEY)}>Add a key</button>}
      <p className="settings-hint">
        Keys are stored unencrypted in this browser profile. They are never part of an export, and are sent only to Notion.
      </p>
    </>
  )
}

function TokenField({ id, label, placeholder, value, onChange, autoFocus }) {
  return (
    <>
      <label className="settings-label" htmlFor={id}>{label}</label>
      <input
        id={id}
        className="settings-field"
        type="password"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        spellCheck={false}
        autoComplete="off"
        autoFocus={autoFocus}
      />
    </>
  )
}

function Key({ apiKey, users, onSync, onRemoved }) {
  const [token, setToken] = useState('')
  const [replaced, setReplaced] = useState(false)
  const { busy, error, act } = useAction()

  const rename = (name) => act(() => updateKeys((keys) => keys.map((k) => (k.id === apiKey.id ? { ...k, name } : k))))

  const replace = () => act(async () => {
    setReplaced(false)
    const next = token.trim()
    const { workspace } = await checkKey(next)
    // Several boards can use the same key: the new one must open all their databases.
    const using = await boardsWithKey(apiKey.id)
    for (const { connection } of using) await readSource(next, connection.dataSourceId)
    await updateKeys((keys) => keys.map((k) => (k.id === apiKey.id ? { ...k, workspace, token: next } : k)))
    setToken('')
    setReplaced(true)
    for (const { board } of using) onSync(board.id, { force: true })
  })

  const remove = () => act(async () => {
    const using = await boardsWithKey(apiKey.id)
    if (using.length) throw new Error(`This key is in use for "${using[0].board.name}". Disconnect that board first.`)
    if (!confirm(`Remove the key "${apiKey.name}" from this browser?\n\nIt keeps working in Notion until you delete it there.`)) return
    await updateKeys((keys) => keys.filter((k) => k.id !== apiKey.id))
    onRemoved()
  })

  return (
    <>
      <NameField id="key-name" value={apiKey.name} onSave={rename} />
      <TokenField id="key-token" label="API token" placeholder="Saved. Paste a new token to replace it" value={token} onChange={setToken} />
      <div className="settings-actions">
        <button className="btn" disabled={busy || !token.trim()} onClick={replace}>{busy ? 'Checking…' : 'Replace key'}</button>
        <span className="settings-space" />
        <button className="btn btn--danger" disabled={busy || users.length > 0} onClick={remove}>Remove key</button>
      </div>
      {users.length > 0 && <p className="settings-hint">In use. To remove it, disconnect {users.join(', ')} first.</p>}
      {replaced && <p className="settings-hint" role="status">The key was replaced.</p>}
      {error && <p className="settings-error" role="alert">{error}</p>}
    </>
  )
}

function AddKey({ onAdded, onCancel }) {
  const [token, setToken] = useState('')
  const { busy, error, act } = useAction()

  const add = () => act(async () => {
    const next = token.trim()
    const about = await checkKey(next)
    const known = (await loadKeys()).find((k) => k.token === next)
    const id = known?.id ?? generateId()
    if (!known) await updateKeys((keys) => [...keys, { id, token: next, ...about }])
    onAdded(id)
  })

  return (
    <form className="settings-box" onSubmit={(e) => { e.preventDefault(); if (token.trim() && !busy) add() }}>
      <TokenField id="new-token" label="API token" placeholder="ntn_…" value={token} onChange={setToken} autoFocus />
      <p className="settings-hint">
        In Notion's{' '}
        <a href="https://app.notion.com/developers/connections" target="_blank" rel="noreferrer">developer portal</a>
        , make a connection with an <strong>API token</strong> that may read, update and insert content. Then open the
        database (or a page for a new one) in Notion and add the connection under <strong>••• &gt; Connections</strong>.
        Give it access to nothing else.
      </p>
      <div className="settings-actions">
        <button className="btn btn--main" disabled={busy || !token.trim()}>{busy ? 'Checking…' : 'Add key'}</button>
        <button className="btn" type="button" onClick={onCancel}>Cancel</button>
      </div>
      {error && <p className="settings-error" role="alert">{error}</p>}
    </form>
  )
}
