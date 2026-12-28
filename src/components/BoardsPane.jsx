import { useEffect, useRef, useState } from 'react'
import { generateId, parseTabonizeFile } from '../utils/helpers'
import { orderByNames } from '../utils/boardEdits'
import { MAIN, loadBoards, loadConnection, loadLists, saveConnection, updateLists } from '../utils/storage'
import { adoptDatabase, createDatabase, findTargets, readSource } from '../utils/notion'
import { collectionName } from '../utils/merge'
import { previewConnection } from '../utils/sync'
import { Fold, NameField, useAction } from './settingsParts'

const links = (n) => `${n} link${n === 1 ? '' : 's'}`
const when = (at) => new Date(at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
const keyLabel = (k) => (k.workspace ? `${k.name} (${k.workspace})` : k.name)

function summary({ connection, status }, keys, progress) {
  if (!connection) return 'Only in this browser'
  const key = keys.find((k) => k.id === connection.keyId)
  const synced = progress ? 'syncing…' : status.at ? `synced ${when(status.at)}` : 'not synced yet'
  return `Notion: ${connection.name} · key ${key?.name ?? 'missing'} · ${synced}`
}

export default function BoardsPane({ overview, progress, view, onView, onAddBoard, onRenameBoard, onDeleteBoard, onImport, onSync }) {
  const { boards, keys } = overview
  return (
    <>
      <div className="folds">
        {boards.map((board) => {
          const open = view.boardId === board.id
          return (
            <Fold
              key={board.id}
              title={board.name}
              about={summary(board, keys, progress[board.id])}
              warning={board.connection && !progress[board.id] && board.status.error}
              side={links(board.links)}
              open={open}
              onToggle={() => onView({ topic: 'boards', boardId: open ? undefined : board.id })}
            >
              <NameField id="board-name" value={board.name} selectAll={view.isNew} onSave={(name) => onRenameBoard(board.id, name)} />
              <Connection
                board={board}
                boards={boards}
                keys={keys}
                progress={progress[board.id]}
                onSync={onSync}
                onAddKey={() => onView({ topic: 'keys', keyId: '+new' })}
              />
              <BoardFile board={board} isLast={boards.length === 1} onImport={onImport} onDelete={onDeleteBoard} />
            </Fold>
          )
        })}
      </div>
      <button className="btn settings-add" onClick={onAddBoard}>Add a board</button>
    </>
  )
}

function Connection({ board, boards, keys, progress, onSync, onAddKey }) {
  const { connection, status } = board
  const current = connection ? `db:${connection.dataSourceId}` : ''
  const [draft, setDraft] = useState(null) // { keyId, target } while it differs from what is stored. target: "db:<id>" or "page:<id>"
  const [targets, setTargets] = useState(null) // { databases, pages }
  const [numbers, setNumbers] = useState(null) // what would be joined; asked before it is done
  const { busy, error, act } = useAction()
  const list = useAction() // apart: when Notion is slow, the board can still be disconnected and its question answered
  const lookRef = useRef(0)

  const { keyId, target } = draft ?? { keyId: connection?.keyId ?? keys[0]?.id ?? '', target: current }
  const key = keys.find((k) => k.id === keyId)
  const isChange = !!target && (target !== current || keyId !== connection?.keyId)

  // Connected or disconnected, also from another tab: what was chosen before is done or out of date.
  useEffect(() => {
    setDraft(null)
    setNumbers(null)
  }, [connection?.conn])

  const look = () => list.act(async () => {
    const mine = ++lookRef.current // another key can be chosen before Notion has answered
    setTargets(null)
    setNumbers(null)
    try {
      const databases = await findTargets(key.token, 'data_source')
      if (mine !== lookRef.current) return
      setTargets({ databases, pages: [] })
      const pages = await findTargets(key.token, 'page')
      if (mine === lookRef.current) setTargets({ databases, pages })
    } catch (e) {
      if (mine === lookRef.current) throw e
    }
  })

  useEffect(() => {
    if (key) look()
    return () => { lookRef.current++ }
  }, [key?.token]) // eslint-disable-line react-hooks/exhaustive-deps

  const connect = () => act(async () => {
    const [kind, id] = [target.slice(0, target.indexOf(':')), target.slice(target.indexOf(':') + 1)]
    for (const other of await loadBoards()) { // again: it may have been connected in another tab meanwhile
      if (other.id !== board.id && (await loadConnection(other.id))?.dataSourceId === id) throw new Error(`The board "${other.name}" already uses this database. Choose another one, or disconnect that board first.`)
    }
    const lists = (await loadLists(board.id)) ?? []
    const names = [...new Map(lists.map((l) => [collectionName(l.title).toLowerCase(), collectionName(l.title)])).values()].slice(0, 100)
    let database
    if (kind === 'page') {
      database = await createDatabase(key.token, id, board.name, names)
    } else {
      database = await adoptDatabase(key.token, id, names)
      if (!numbers) {
        const found = await previewConnection(key.token, id, lists)
        if (found.there && found.here) return setNumbers(found)
      }
    }
    await saveConnection(board.id, { conn: generateId(), keyId, ...database })
    onSync(board.id)
  })

  // A new connection id makes the sync forget what it knew, so every row counts as new here.
  const getBack = () => act(async () => {
    await saveConnection(board.id, { ...connection, conn: generateId() })
    await onSync(board.id, { force: true })
  })

  const takeOrder = () => act(async () => {
    if (!confirm(`Put the collections of "${board.name}" in the order they have in Notion?\n\nThat is the order of the options in the Collection column. It replaces the order here and on your other computers.`)) return
    const { options } = await readSource(keys.find((k) => k.id === connection.keyId)?.token, connection.dataSourceId)
    await updateLists(board.id, (lists) => orderByNames(options)(lists ?? []))
    await onSync(board.id)
  })

  const disconnect = () => act(async () => {
    if (confirm(`Stop syncing with "${connection.name}"?\n\nThe links stay here and in Notion. Changes are no longer sent either way.`)) {
      await saveConnection(board.id, null)
    }
  })

  const answer = (options) => onSync(board.id, { force: true, ...options })
  const usedBy = (id) => boards.find((b) => b.id !== board.id && b.connection?.dataSourceId === id)?.name

  if (!keys.length && !connection) {
    return (
      <div className="settings-part">
        <p className="settings-label">Notion connection (optional)</p>
        <p className="settings-hint">To sync this board with a Notion database, add a Notion key first.</p>
        <div className="settings-actions"><button className="btn" onClick={onAddKey}>Add a key</button></div>
      </div>
    )
  }

  return (
    <div className="settings-part">
      <p className="settings-label">Notion connection{!connection && ' (optional)'}</p>
      {connection && (
        <>
          <p className="settings-hint">
            Synced with{' '}
            <a href={`https://www.notion.so/${(connection.databaseId || connection.dataSourceId).replace(/-/g, '')}`} target="_blank" rel="noreferrer">
              {connection.name}
            </a>
            . Every link is a row. Changes go both ways, and so do deletions.{' '}
            <span role="status">
              {progress
                ? progress.total ? `Sending ${progress.done} of ${progress.total}…` : 'Syncing…'
                : `Last sync: ${status.at ? when(status.at) : 'not yet'}.`}
            </span>
          </p>
          {status.error && !progress && <p className="settings-error">{status.error}</p>}
          {status.askRemove && !progress ? (
            <div className="settings-actions">
              <button className="btn btn--main" disabled={busy} onClick={() => answer({ keep: true })}>Keep them</button>
              <button className="btn btn--danger" disabled={busy} onClick={() => answer({ mayRemove: status.askRemove })}>
                Remove {links(status.askRemove)} here
              </button>
            </div>
          ) : status.ask && !progress ? (
            <div className="settings-actions">
              <button className="btn btn--main" disabled={busy} onClick={getBack}>Get them back</button>
              <button className="btn btn--danger" disabled={busy} onClick={() => answer({ mayTrash: status.ask })}>
                Move {links(status.ask)} to the Notion trash
              </button>
            </div>
          ) : null}
        </>
      )}

      <div className="settings-pair">
        <div>
          <label className="settings-label" htmlFor="notion-key">Key</label>
          <select
            id="notion-key"
            className="settings-field"
            value={keyId}
            onChange={(e) => {
              const next = e.target.value
              setDraft({ keyId: next, target: next === connection?.keyId ? current : '' })
              setNumbers(null)
            }}
          >
            {!key && <option value={keyId}>Missing</option>}
            {keys.map((k) => <option key={k.id} value={k.id}>{keyLabel(k)}</option>)}
          </select>
        </div>
        <div>
          <label className="settings-label" htmlFor="notion-target">Database</label>
          <select
            id="notion-target"
            className="settings-field"
            value={target}
            onChange={(e) => { setDraft({ keyId, target: e.target.value }); setNumbers(null) }}
          >
            <option value="">{targets ? 'Choose…' : list.busy ? 'Loading…' : 'Nothing found'}</option>
            {target === current && current && !targets?.databases.some((d) => `db:${d.id}` === current) && (
              <option value={current}>{connection.name}</option>
            )}
            {targets?.databases.map((d) => (
              <option key={d.id} value={`db:${d.id}`} disabled={!!usedBy(d.id)}>
                {d.title}{usedBy(d.id) ? ` (used by the board "${usedBy(d.id)}")` : ''}
              </option>
            ))}
            {targets?.pages.map((p) => <option key={p.id} value={`page:${p.id}`}>New database in the page "{p.title}"</option>)}
          </select>
        </div>
      </div>
      {targets && !list.busy && !targets.databases.length && !targets.pages.length && (
        <p className="settings-hint">This key has no access to a database or page yet. In Notion, open one and add your connection under ••• &gt; Connections. Then click Refresh list.</p>
      )}
      {numbers && (
        <p className="settings-box">
          Notion has {links(numbers.there)}, this board has {links(numbers.here)}, and {numbers.both} of them are the same.
          Both sides will then have all of them. If the name or note of a link differs, Notion's version is kept.
        </p>
      )}
      <div className="settings-actions">
        <button className="btn btn--main" disabled={busy || !key || !isChange} onClick={connect}>
          {numbers ? 'Join them' : isChange && target.startsWith('page:') && board.links ? `Create and send ${links(board.links)}` : connection ? 'Change connection' : 'Connect'}
        </button>
        {connection && !status.ask && !status.askRemove && (
          <button className="btn" disabled={busy || !!progress} onClick={() => answer()}>Sync now</button>
        )}
        {connection && !status.ask && !status.askRemove && (
          <button className="btn" disabled={busy || !!progress} title="Puts the collections in the order of the options of the Collection column" onClick={takeOrder}>Use the order in Notion</button>
        )}
        <button className="btn" disabled={busy || list.busy || !key} onClick={look}>Refresh list</button>
        {connection && <button className="btn" disabled={busy} onClick={disconnect}>Disconnect</button>}
      </div>
      {(error || list.error) && <p className="settings-error" role="alert">{error || list.error}</p>}
    </div>
  )
}

function BoardFile({ board, isLast, onImport, onDelete }) {
  const [asking, setAsking] = useState(false)
  const fileInputRef = useRef(null)
  const { connection } = board

  async function handleExport() {
    const data = { version: 3, lists: (await loadLists(board.id)) ?? [] }
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = board.id === MAIN ? 'tabonize.json' : `tabonize-${board.name}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  function handleFile(e) {
    const file = e.target.files[0]
    e.target.value = '' // so picking the same file twice still fires onChange
    parseTabonizeFile(file).then(
      (lists) => {
        const n = lists.length
        if (confirm(`Replace the board "${board.name}" with ${n} collection${n === 1 ? '' : 's'} from this file?\n\n${connection ? `Links that are not in the file are also moved to the trash in the Notion database "${connection.name}".\n\n` : ''}This cannot be undone. To keep a copy, cancel and export the board first.`)) {
          onImport(board.id, lists)
        }
      },
      (message) => alert(message)
    )
  }

  return (
    <div className="settings-part">
      <div className="settings-actions">
        <button className="btn" onClick={handleExport}>Export</button>
        <button className="btn" onClick={() => fileInputRef.current?.click()}>Import…</button>
        <input ref={fileInputRef} type="file" accept=".json" hidden onChange={handleFile} />
        <span className="settings-space" />
        <button className="btn btn--danger" disabled={isLast} title={isLast ? 'The last board cannot be deleted' : undefined} onClick={() => setAsking(true)}>
          Delete board
        </button>
      </div>
      {asking && !isLast && (
        <div className="settings-box settings-box--danger" role="alert">
          {connection
            ? `Delete "${board.name}" from this browser? The Notion database "${connection.name}" stays as it is. Changes that were not synced yet are lost.`
            : `Delete "${board.name}"? It is not in Notion, so its ${links(board.links)} are gone for good. Export the board first if you want to keep them.`}
          <div className="settings-actions">
            <button className="btn btn--delete" onClick={() => onDelete(board.id)}>Delete board</button>
            <button className="btn" autoFocus onClick={() => setAsking(false)}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  )
}
