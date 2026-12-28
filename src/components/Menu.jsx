import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Icon from './Icon'

const EDGE = 8

/** A button that opens a list of actions. items: { label, icon, checked, onSelect }, { colors, value, onSelect }, { label, icon, items } for a second list, { heading }, or null for a line. */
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
      {open && <MenuList items={items} at={buttonRef.current.getBoundingClientRect()} button={buttonRef.current} onClose={() => setOpen(false)} />}
    </>
  )
}

/** The list alone. at: { left, top, bottom }. It is drawn in the body: a collection scrolls and would cut it off. */
export function MenuList({ items, at, button, onClose }) {
  const ref = useRef(null)
  const [shown, setShown] = useState(items)
  const entries = () => [...ref.current.querySelectorAll('button')]

  useLayoutEffect(() => {
    const menu = ref.current
    const { left, top, bottom } = at
    const above = bottom + 4 + menu.offsetHeight > innerHeight - EDGE && top > menu.offsetHeight + EDGE
    menu.style.left = `${Math.max(EDGE, Math.min(left, innerWidth - menu.offsetWidth - EDGE))}px`
    menu.style.top = `${above ? top - 4 - menu.offsetHeight : bottom + 4}px`
    const first = menu.querySelector('.menu-item[aria-checked="true"]') ?? entries()[0]
    first?.focus({ preventScroll: true })
  }, [shown]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const isOutside = (e) => !ref.current?.contains(e.target)
    const closeOutside = (e) => { if (isOutside(e) && !button?.contains(e.target)) onClose() }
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
    button?.focus({ preventScroll: true })
  }

  function handleKeyDown(e) {
    e.stopPropagation()
    if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); close() }
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]
    if (step) {
      e.preventDefault()
      const all = entries()
      const at = all.indexOf(document.activeElement)
      all[(at + step + all.length) % all.length].focus()
    }
  }

  return createPortal(
    // React passes these events on to the collection the button is in, which would start a drag.
    <div ref={ref} className="menu" role="menu" onKeyDown={handleKeyDown} onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()} onContextMenu={(e) => { e.preventDefault(); e.stopPropagation() }}>
      {shown.map((item, i) => (item?.colors ? (
        <Colors key={i} {...item} onSelect={(color) => { close(); item.onSelect(color) }} />
      ) : item?.heading ? (
        <p key={i} className="menu-heading">{item.heading}</p>
      ) : item ? (
        <button
          key={i}
          className={`menu-item${item.isDanger ? ' menu-item--danger' : ''}`}
          role={item.checked === undefined ? 'menuitem' : 'menuitemradio'}
          aria-checked={item.checked}
          tabIndex={-1}
          onClick={() => { if (item.items) setShown(item.items); else { close(); item.onSelect() } }}
        >
          {item.icon && <Icon name={item.icon} size={14} />}
          <span className="menu-label">{item.label}</span>
          {item.checked && <Icon name="check" size={14} />}
          {item.items && <Icon name="right" size={12} />}
        </button>
      ) : <hr key={i} />))}
    </div>,
    document.body
  )
}

function Colors({ colors, value, onSelect }) {
  return (
    <div className="menu-colors">
      {[null, ...colors].map((color) => (
        <button
          key={color ?? 'none'}
          data-color={color}
          role="menuitemradio"
          aria-checked={(value ?? null) === color}
          aria-label={color ? `Colour: ${color}` : 'No colour'}
          title={color ? color[0].toUpperCase() + color.slice(1) : 'No colour'}
          tabIndex={-1}
          onClick={() => onSelect(color)}
        />
      ))}
    </div>
  )
}
