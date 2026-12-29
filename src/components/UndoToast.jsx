import { useEffect, useState } from 'react'

const SHORT_MS = 5_000
const UNDO_MS = 10_000 // the only way back for a board without Notion

/** A short message with one action. Without a label it has none. Each new `action` gets the full time, and it waits while the pointer or the focus is on it. */
export default function UndoToast({ action, message, label, onUndo, onDismiss }) {
  const [isHeld, setIsHeld] = useState(false)
  const duration = label === 'Undo' ? UNDO_MS : SHORT_MS

  useEffect(() => {
    if (isHeld) return
    const timer = setTimeout(onDismiss, duration)
    return () => clearTimeout(timer)
  }, [action, onDismiss, duration, isHeld])

  const hold = () => setIsHeld(true)
  const release = () => setIsHeld(false)
  return (
    <div className="undo-toast" onMouseEnter={hold} onMouseLeave={release} onFocus={hold} onBlur={release}>
      <span className="undo-toast-message">{message}</span>
      {label && <button className="undo-toast-btn" onClick={onUndo}>{label}</button>}
      <button className="undo-toast-close" aria-label="Close message" onClick={onDismiss}>×</button>
    </div>
  )
}
