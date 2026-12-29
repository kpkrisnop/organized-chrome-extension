import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { exportBoard } from '../utils/exportFile'
import { pageKey } from '../utils/helpers'
import { readImportFile } from '../utils/importFile'
import { NEW, countLinks, listsOf, planImport, startItems } from '../utils/importPlan'
import { loadConnection, loadLists, onStorageChange, touchesOverview } from '../utils/storage'
import Icon from './Icon'

const MOST_LINKS = 100 // of one collection, in the preview
const MOST_NAMES = 6 // of removed links

const count = (n, word) => `${n.toLocaleString()} ${word}${n === 1 ? '' : 's'}`
const nameOf = (card) => card.customTitle || card.title || card.url

/** Every board as it is stored, also when a sync or another tab changes one: [{ board, lists, connection }], or null while loading. */
function useStoredBoards(boards) {
  const [all, setAll] = useState(null)
  useEffect(() => {
    let latest = 0
    let isOpen = true
    async function load() {
      const mine = ++latest
      const loaded = await Promise.all(boards.map(async (board) => {
        const [lists, connection] = await Promise.all([loadLists(board.id), loadConnection(board.id)])
        return { board, lists: lists ?? [], connection }
      }))
      if (isOpen && mine === latest) setAll(loaded)
    }
    load()
    const stop = onStorageChange((changes) => { if (touchesOverview(changes)) load() })
    return () => { isOpen = false; stop() }
  }, [boards])
  return all
}

async function readFiles(files) {
  const read = await Promise.all(files.map(async (file) => {
    const result = await file.text().then((source) => readImportFile(source, file.name), () => ({ error: 'This file could not be read. Nothing was imported. Try again, or choose another copy.' }))
    return { ...result, file: file.name }
  }))
  const bad = read.find((r) => r.error)
  return bad ? { error: files.length > 1 ? `${bad.file}: ${bad.error}` : bad.error } : { files: read }
}

/**
 * Reads files, shows what is inside, and saves nothing before that is confirmed.
 * boards: those that exist, none on the welcome page. targetId: the board to be restored, when it was chosen before.
 * onImport: gets [{ name, lists, to }], gives { done: [{ id, name, links, isNew }], error }. onPreview: whether the preview is shown.
 */
export default function ImportPane({ boards, targetId, onImport, onPreview, onDone, onOpenBoard, onCancel }) {
  const [files, setFiles] = useState(null)
  const [error, setError] = useState('')
  const [result, setResult] = useState(null)
  const stored = useStoredBoards(boards)
  const target = boards.find((b) => b.id === targetId)
  const isFirst = !boards.length

  // The button that was pressed is gone, so the keyboard goes on from the top of what came instead.
  const ref = useRef(null)
  const stage = result ? 'done' : files ? 'preview' : 'choose'
  const lastStage = useRef(stage)
  useEffect(() => {
    if (lastStage.current !== stage) ref.current?.focus()
    lastStage.current = stage
  }, [stage])

  function show(next) {
    setFiles(next)
    setResult(null)
    setError('')
    onPreview?.(Boolean(next))
  }

  async function take(chosen) {
    if (!chosen.length) return
    const read = await readFiles(chosen)
    if (read.error) setError(read.error)
    else show(read.files)
  }

  return (
    <div className="im" ref={ref} tabIndex={-1}>
      {result ? <Done result={result} onOpenBoard={onOpenBoard} onAgain={() => show(null)} />
        : files ? (stored && (
          <Preview
            files={files}
            stored={stored}
            target={target}
            isFirst={isFirst}
            onAgain={() => show(null)}
            onCancel={() => { show(null); onCancel?.() }}
            onImport={async (chosen) => { setResult(await onImport(chosen)); onDone?.() }}
          />
        )) : <Choose error={error} onFiles={take} />}
    </div>
  )
}

function Choose({ error, onFiles }) {
  const [isOver, setIsOver] = useState(false)
  const inputRef = useRef(null)
  const onFilesNow = useRef(onFiles)
  onFilesNow.current = onFiles

  // Chrome opens a file that is dropped beside the box, in place of this page. So the whole page takes it.
  useEffect(() => {
    const hasFiles = (e) => e.dataTransfer?.types.includes('Files')
    const over = (e) => { if (hasFiles(e)) { e.preventDefault(); setIsOver(true) } }
    const leave = (e) => { if (!e.relatedTarget) setIsOver(false) }
    const drop = (e) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      setIsOver(false)
      onFilesNow.current([...e.dataTransfer.files])
    }
    document.addEventListener('dragover', over)
    document.addEventListener('dragleave', leave)
    document.addEventListener('drop', drop)
    return () => {
      document.removeEventListener('dragover', over)
      document.removeEventListener('dragleave', leave)
      document.removeEventListener('drop', drop)
    }
  }, [])

  return (
    <>
      <div className={`import-dropzone${isOver ? ' import-dropzone--over' : ''}`} onClick={() => inputRef.current?.click()}>
        <p className="import-dropzone-label">Drop your file here, or click to choose</p>
        <p className="import-dropzone-sub">You see what is inside before anything is saved</p>
        <input
          ref={inputRef}
          type="file"
          accept=".json,.html,.htm"
          multiple
          aria-label="Choose files to import"
          onClick={(e) => e.stopPropagation()} // the box around it would open the file window again
          onChange={(e) => {
            const chosen = [...e.target.files]
            e.target.value = '' // so choosing the same file twice still counts
            onFiles(chosen)
          }}
        />
      </div>
      {error && <p className="settings-error" role="alert">{error}</p>}
      <p className="im-where">Where to get the file</p>
      <div className="im-from">
        <p><b>Tabonize</b>A file from Export</p>
        <p><b>Toby</b>Export the workspace as JSON. Each space becomes a board</p>
        <p><b>Chrome and other browsers</b>Bookmark manager &gt; ⋮ &gt; Export bookmarks</p>
      </div>
    </>
  )
}

function Preview({ files, stored, target, isFirst, onAgain, onCancel, onImport }) {
  const [items, setItems] = useState(() => startItems(files, target))
  const [isJoined, setIsJoined] = useState(false)
  const [skips, setSkips] = useState(false)
  const [showsSkipped, setShowsSkipped] = useState(false)
  const [isBusy, setIsBusy] = useState(false)

  const { planned, known, duplicates } = useMemo(() => planImport(items, stored, { isJoined, skips }), [items, stored, isJoined, skips])
  const chosen = planned.filter((p) => p.item.isOn && p.lists.length)
  const total = chosen.reduce((n, p) => n + countLinks(p.lists), 0)
  const fresh = chosen.filter((p) => !p.target)
  const replaces = chosen.filter((p) => p.target)
  const leftOut = items.flatMap((item) => item.skipped)
  const notes = files.flatMap((f) => f.notes)

  /** changes: from the item to what is different */
  const change = useCallback((id, changes) => setItems((all) => all.map((item) => (item.id === id ? { ...item, ...changes(item) } : item))), [])

  async function run() {
    setIsBusy(true)
    await onImport(chosen.map(({ item, target, lists }) => ({ name: item.name, lists, to: target?.board.id ?? null })))
  }

  return (
    <>
      {files.map((f, i) => (
        <div className="im-file" key={i}>
          <Icon name="board" />
          <div>
            <b>{f.file}</b>
            <small>
              {f.from} · {count(f.boards.length, 'board')}, {count(f.boards.reduce((n, b) => n + b.lists.length, 0), 'collection')}, {count(f.boards.reduce((n, b) => n + countLinks(b.lists), 0), 'link')}
            </small>
          </div>
          {i === 0 && <button className="btn" onClick={onAgain}>Choose another file</button>}
        </div>
      ))}

      {(items.some((item) => item.joined) || duplicates > 0) && (
        <div className="im-options">
          {items.some((item) => item.joined) && (
            <>
              <span>Folders inside folders</span>
              <div className="choice" role="radiogroup" aria-label="Folders inside folders">
                {[[false, 'Own collections'], [true, 'Join with the outer folder']].map(([value, label]) => (
                  <label key={label}>
                    <input type="radio" name="im-nested" checked={isJoined === value} onChange={() => setIsJoined(value)} />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </>
          )}
          {duplicates > 0 && (
            <label className="im-check">
              <input type="checkbox" checked={skips} onChange={(e) => setSkips(e.target.checked)} />
              Skip {count(duplicates, 'link')} already on your boards
            </label>
          )}
        </div>
      )}

      <div className="im-boards">
        {planned.map(({ item, target: replaced, lists, compared }) => (
          <section className="im-board" key={item.id} aria-label={item.name}>
            <div className={`im-head${item.isOn ? '' : ' im-off'}`}>
              <input type="checkbox" checked={item.isOn} aria-label={`Import ${item.name}`} onChange={() => change(item.id, (old) => ({ isOn: !old.isOn, ...(takenBy(items, item) && { to: NEW }) }))} />
              <div className="im-name">
                {replaced ? <b>{item.name}</b> : (
                  <input type="text" value={item.name} aria-label="Name of the new board" title="Click to rename" onChange={(e) => { const name = e.target.value; change(item.id, () => ({ name })) }} />
                )}
              </div>
              <span className="im-count">{count(lists.length, 'collection')} · {count(countLinks(lists), 'link')}</span>
              {!isFirst && (
                <select
                  className="settings-field"
                  aria-label={`Where ${item.name} goes`}
                  value={replaced ? item.to : NEW}
                  disabled={!item.isOn}
                  onChange={(e) => { const to = e.target.value; change(item.id, () => ({ to })) }}
                >
                  <option value={NEW}>New board</option>
                  {stored.map(({ board }) => (
                    <option key={board.id} value={board.id} disabled={Boolean(takenBy(items, { ...item, to: board.id }))}>Replace “{board.name}”</option>
                  ))}
                </select>
              )}
              <button className="icon-btn" aria-expanded={!item.isFolded} aria-label={`Collections of ${item.name}`} onClick={() => change(item.id, (old) => ({ isFolded: !old.isFolded }))}>
                <Icon name={item.isFolded ? 'right' : 'down'} />
              </button>
            </div>
            {compared && <Warning target={replaced} {...compared} />}
            {!item.isFolded && (
              <div className="im-lists">
                {listsOf(item, isJoined).map((list) => (
                  <Collection
                    key={list.id}
                    list={list}
                    itemId={item.id}
                    isOn={!item.off.includes(list.id)}
                    isOff={!item.isOn}
                    isFolded={item.folded.includes(list.id)}
                    skipped={skips && !replaced ? known : null}
                    onChange={change}
                  />
                ))}
              </div>
            )}
          </section>
        ))}
      </div>

      {(leftOut.length > 0 || notes.length > 0) && (
        <div className="im-left-out">
          {notes.map((note, i) => <p key={i}>{note}</p>)}
          {leftOut.length > 0 && (
            <button aria-expanded={showsSkipped} onClick={() => setShowsSkipped(!showsSkipped)}>
              {count(leftOut.length, 'item')} {leftOut.length === 1 ? 'is' : 'are'} left out <Icon name={showsSkipped ? 'down' : 'right'} size={13} />
            </button>
          )}
          {showsSkipped && (
            <ul className="im-links">{leftOut.map(({ title, why }, i) => <li key={i}><span>{title}</span><em>{why}</em></li>)}</ul>
          )}
        </div>
      )}

      <div className="im-foot">
        <p role="status">
          {total === 0 ? 'Nothing is chosen' : [
            count(total, 'link'),
            [fresh.length && count(fresh.length, 'new board'), replaces.length && `replaces ${replaces.map((p) => `“${p.target.board.name}”`).join(', ')}`].filter(Boolean).join(', '),
          ].join(' · ')}
        </p>
        <button className="btn" disabled={isBusy} onClick={onCancel}>Cancel</button>
        <button className={`btn ${replaces.length ? 'btn--delete' : 'btn--main'}`} disabled={isBusy || total === 0} onClick={run}>
          {!replaces.length ? 'Import' : fresh.length ? 'Import and replace' : `Replace the ${replaces.length === 1 ? 'board' : 'boards'}`}
        </button>
      </div>
    </>
  )
}

/** Another item that already replaces the same board. */
const takenBy = (items, item) => item.to !== NEW && items.find((other) => other.id !== item.id && other.isOn && other.to === item.to)

const flip = (ids, id) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id])

const Collection = memo(function Collection({ list, itemId, isOn, isOff, isFolded, skipped, onChange }) {
  const more = list.cards.length - MOST_LINKS
  return (
    <>
      <div className={`im-list${isOn && !isOff ? '' : ' im-off'}`}>
        <input type="checkbox" checked={isOn} disabled={isOff} aria-label={`Import ${list.title}`} onChange={() => onChange(itemId, (item) => ({ off: flip(item.off, list.id) }))} />
        <button aria-expanded={!isFolded} onClick={() => onChange(itemId, (item) => ({ folded: flip(item.folded, list.id) }))}>
          <span>{list.title}</span><Icon name={isFolded ? 'right' : 'down'} size={13} />
        </button>
        <span className="im-count">{count(list.cards.length, 'link')}</span>
      </div>
      {!isFolded && (
        <ul className="im-links">
          {list.cards.slice(0, MOST_LINKS).map((card) => (
            <li key={card.id} className={skipped?.has(pageKey(card.url)) ? 'im-skipped' : undefined}>
              <LinkIcon card={card} />
              <span>{nameOf(card)}</span>
              <em>{card.customDescription || pageKey(card.url)}</em>
            </li>
          ))}
          {more > 0 && <li><em>and {more.toLocaleString()} more</em></li>}
        </ul>
      )}
    </>
  )
})

/** Only an icon that is in the file. Loading the others would tell Google about links that are not even saved. */
function LinkIcon({ card }) {
  if (card.favIconUrl?.startsWith('data:image/')) return <img className="im-icon" src={card.favIconUrl} alt="" />
  return <span className="im-icon" aria-hidden="true">{(nameOf(card).match(/[\p{L}\p{N}]/u)?.[0] ?? '?').toUpperCase()}</span>
}

function Warning({ target: { board, connection }, both, added, removed }) {
  const names = removed.slice(0, MOST_NAMES).map(nameOf).join(', ')
  return (
    <div className="im-warning">
      <p>
        <b>“{board.name}” will look like this file.</b> {count(both, 'link')} in both, {added.toLocaleString()} added, {removed.length ? <b>{removed.length.toLocaleString()} removed</b> : 'none removed'}.
      </p>
      {removed.length > 0 && <p>Removed: {names}{removed.length > MOST_NAMES && ` and ${(removed.length - MOST_NAMES).toLocaleString()} more`}</p>}
      {removed.length > 0 && connection && <p>In the Notion database “{connection.name}” {removed.length === 1 ? 'it moves' : 'they move'} to the trash.</p>}
      <p>This cannot be undone.</p>
      <div className="settings-actions"><button className="btn" onClick={() => exportBoard(board)}>Export “{board.name}” first</button></div>
    </div>
  )
}

function Done({ result: { done, error }, onOpenBoard, onAgain }) {
  return (
    <>
      <div className="im-done">
        <h3>{!error ? 'Done' : done.length ? 'Not everything was saved' : 'Nothing was saved'}</h3>
        {error && <p className="settings-error" role="alert">{error}</p>}
        {done.map(({ id, name, links, isNew }) => (
          <div className="im-list" key={id}>
            <b>{name}</b>
            <span className="im-count">{isNew ? 'New board' : 'Restored'} · {count(links, 'link')}</span>
            <button className="btn" aria-label={`Open ${name}`} onClick={() => onOpenBoard(id)}>Open</button>
          </div>
        ))}
        <div className="settings-actions"><button className="btn" onClick={onAgain}>Import another file</button></div>
      </div>
      {done.some((d) => d.isNew) && <p className="settings-hint">New boards are only in this browser. To sync one with Notion, connect it in Boards.</p>}
    </>
  )
}
