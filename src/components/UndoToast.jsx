import { useEffect, useRef } from 'react'

/** A short message with one action. Without a label it has none. Each new `action` gets the full time. */
export default function UndoToast({ action, message, label, onUndo, onDismiss, duration = 5000 }) {
  const timerRef = useRef(null)

  useEffect(() => {
    timerRef.current = setTimeout(onDismiss, duration)
    return () => clearTimeout(timerRef.current)
  }, [action, onDismiss, duration])

  return (
    <div className="undo-toast">
      <span className="undo-toast-message">{message}</span>
      {label && <button className="undo-toast-btn" onClick={onUndo}>{label}</button>}
      <button className="undo-toast-close" aria-label="Close message" onClick={onDismiss}>×</button>
    </div>
  )
}
