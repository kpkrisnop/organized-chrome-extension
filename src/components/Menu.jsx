import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Icon from './Icon'

const EDGE = 8

/** A button that opens a list of actions. items: { label, icon, checked, onSelect }, or null for a line. */
export default function Menu({ className, label, title, items }) {
  const [open, setOpen] = useState(false)
  const buttonRef = useRef(null)

  return (
    <>
      <button
        ref={buttonRef}
        className={className}
        title={title}
        aria-label={typeof label === 'string' ? undefined : title}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {label}
      </button>
      {open && <MenuList items={items} button={buttonRef.current} onClose={() => setOpen(false)} />}
    </>
  )
}

/* The list is drawn in the body: a collection scrolls and would cut it off. */
function MenuList({ items, button, onClose }) {
  const ref = useRef(null)
  const entries = () => [...ref.current.querySelectorAll('.menu-item')]

  useLayoutEffect(() => {
    const menu = ref.current
    const { left, top, bottom } = button.getBoundingClientRect()
    const above = bottom + 4 + menu.offsetHeight > innerHeight - EDGE && top > menu.offsetHeight + EDGE
    menu.style.left = `${Math.max(EDGE, Math.min(left, innerWidth - menu.offsetWidth - EDGE))}px`
    menu.style.top = `${above ? top - 4 - menu.offsetHeight : bottom + 4}px`
    const checked = items.filter(Boolean).findIndex((i) => i.checked)
    entries()[Math.max(checked, 0)]?.focus({ preventScroll: true })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const isOutside = (e) => !ref.current?.contains(e.target)
    const closeOutside = (e) => { if (isOutside(e) && !button.contains(e.target)) onClose() }
    const closeOnScroll = (e) => { if (isOutside(e)) onClose() }
    document.addEventListener('pointerdown', closeOutside, true)
    document.addEventListener('scroll', closeOnScroll, true)
    window.addEventListener('resize', onClose)
    return () => {
      document.removeEventListener('pointerdown', closeOutside, true)
      document.removeEventListener('scroll', closeOnScroll, true)
      window.removeEventListener('resize', onClose)
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  function close() {
    onClose()
    button.focus({ preventScroll: true })
  }

  function handleKeyDown(e) {
    e.stopPropagation()
    if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); close() }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const all = entries()
      const at = all.indexOf(document.activeElement)
      all[(at + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length].focus()
    }
  }

  return createPortal(
    // React passes these events on to the collection the button is in, which would start a drag.
    <div ref={ref} className="menu" role="menu" onKeyDown={handleKeyDown} onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
      {items.map((item, i) => (item ? (
        <button
          key={i}
          className={`menu-item${item.isDanger ? ' menu-item--danger' : ''}`}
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
    </div>,
    document.body
  )
}
