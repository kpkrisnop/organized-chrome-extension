import { useEffect, useState } from 'react'
import { explain } from '../utils/notion'
import Icon from './Icon'

/** Runs one action at a time and shows what went wrong. */
export function useAction() {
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

/** One line of a list in Settings. The pencil unfolds what is inside. */
export function Fold({ title, about, warning, side, open, onToggle, children }) {
  return (
    <div className="fold">
      <button className="fold-head" aria-expanded={open} onClick={onToggle}>
        <span className="fold-text">
          <b>{title}</b>
          <small>{about}</small>
          {warning && !open && <small className="fold-warning">{warning}</small>}
        </span>
        <span className="fold-side">{side}</span>
        <Icon name={open ? 'close' : 'edit'} />
      </button>
      {open && <div className="fold-body">{children}</div>}
    </div>
  )
}

/** Saved when the field is left or with Enter. An empty name goes back to the old one. */
export function NameField({ id, value, selectAll, onSave }) {
  const [name, setName] = useState(value)
  useEffect(() => setName(value), [value])

  function commit() {
    const next = name.trim()
    if (next && next !== value) onSave(next)
    else setName(value)
  }

  return (
    <>
      <label className="settings-label" htmlFor={id}>Name</label>
      <input
        id={id}
        className="settings-field"
        value={name}
        autoFocus={selectAll}
        onFocus={selectAll ? (e) => e.target.select() : undefined}
        onChange={(e) => setName(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => { if (e.key === 'Enter') e.target.blur() }}
      />
    </>
  )
}
