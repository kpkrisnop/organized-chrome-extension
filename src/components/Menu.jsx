import { useEffect, useRef, useState } from 'react'
import Icon from './Icon'

/** A button that opens a list of actions. items: { label, icon, checked, onSelect }, or null for a line. */
export default function Menu({ className, label, title, items }) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef(null)
  const buttonRef = useRef(null)

  const entries = () => [...rootRef.current.querySelectorAll('.menu-item')]

  useEffect(() => {
    if (!open) return
    const checked = items.filter(Boolean).findIndex((i) => i.checked)
    entries()[Math.max(checked, 0)]?.focus()
    const onPointerDown = (e) => { if (!rootRef.current.contains(e.target)) setOpen(false) }
    document.addEventListener('pointerdown', onPointerDown, true)
    return () => document.removeEventListener('pointerdown', onPointerDown, true)
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  function close() {
    setOpen(false)
    buttonRef.current?.focus()
  }

  function handleKeyDown(e) {
    if (!open) return
    if (e.key === 'Escape') { e.preventDefault(); close() }
    if (e.key === 'Tab') setOpen(false)
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const all = entries()
      const at = all.indexOf(document.activeElement)
      all[(at + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length].focus()
    }
  }

  return (
    <div className="menu-root" ref={rootRef} onKeyDown={handleKeyDown}>
      <button ref={buttonRef} className={className} title={title} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        {label}
      </button>
      {open && (
        <div className="menu" role="menu">
          {items.map((item, i) => (item ? (
            <button
              key={i}
              className="menu-item"
              role={item.checked === undefined ? 'menuitem' : 'menuitemradio'}
              aria-checked={item.checked}
              tabIndex={-1}
              onClick={() => { close(); item.onSelect() }}
            >
              <Icon name={item.icon} size={14} />
              <span className="menu-label">{item.label}</span>
              {item.checked && <Icon name="check" size={14} />}
            </button>
          ) : <hr key={i} />))}
        </div>
      )}
    </div>
  )
}
