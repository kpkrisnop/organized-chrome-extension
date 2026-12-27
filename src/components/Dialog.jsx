import { useLayoutEffect, useRef } from 'react'

const FOCUSABLE = 'a[href], button:not(:disabled), input:not(:disabled):not([type=file]), select:not(:disabled), textarea:not(:disabled)'

/** A window over the page. Esc and a click outside call onClose, and the keyboard focus stays inside. */
export default function Dialog({ className, label, onClose, children }) {
  const ref = useRef(null)

  useLayoutEffect(() => {
    const dialog = ref.current
    const before = document.activeElement
    dialog.showModal()
    return () => {
      dialog.close()
      before?.focus?.({ preventScroll: true })
    }
  }, [])

  // The rest of the page cannot be reached while the dialog is open, but Tab would go on to Chrome's own buttons.
  function handleKeyDown(e) {
    if (e.key !== 'Tab') return
    const all = [...ref.current.querySelectorAll(FOCUSABLE)]
    const [from, to] = e.shiftKey ? [all[0], all.at(-1)] : [all.at(-1), all[0]]
    if (document.activeElement === from) {
      e.preventDefault()
      to.focus()
    }
  }

  return (
    <dialog
      ref={ref}
      className={`dialog ${className}`}
      aria-label={label}
      onKeyDown={handleKeyDown}
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}
      onCancel={(e) => { if (e.target === e.currentTarget) { e.preventDefault(); onClose() } }} // closing a file picker comes here too
    >
      {children}
    </dialog>
  )
}
