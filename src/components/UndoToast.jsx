import { useEffect, useRef } from 'react'

export default function UndoToast({ message, onUndo, onDismiss, duration = 5000 }) {
  const timerRef = useRef(null)

  useEffect(() => {
    timerRef.current = setTimeout(onDismiss, duration)
    return () => clearTimeout(timerRef.current)
  }, [onDismiss, duration])

  return (
    <div className="undo-toast">
      <span className="undo-toast-message">{message}</span>
      <button className="undo-toast-btn" onClick={onUndo}>Undo</button>
      <button className="undo-toast-close" onClick={onDismiss}>×</button>
    </div>
  )
}
