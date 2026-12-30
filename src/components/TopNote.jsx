import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import Icon from './Icon'
import { readingNote } from '../utils/topNote'

const LEAVE_MS = 300 // a little longer than the fade in global.css
const FULL_MS = 550 // the bar glides to its end, and is seen full
const DONE_MS = 6_000
const KINDS = ['reading', 'done', 'elsewhere', 'offer', 'tabs']

function useIsVisible() {
  const [isVisible, setIsVisible] = useState(document.visibilityState === 'visible')
  useEffect(() => {
    const look = () => setIsVisible(document.visibilityState === 'visible')
    look()
    document.addEventListener('visibilitychange', look)
    return () => document.removeEventListener('visibilitychange', look)
  }, [])
  return isVisible
}

/** The bar fills up and stays for a moment before it turns into Done. */
function useFullBar(note) {
  const [reading, setReading] = useState(null)
  const isReading = note?.kind === 'reading'
  useEffect(() => { if (isReading) setReading(note) }, [isReading, note])
  useEffect(() => {
    if (isReading) return
    const timer = setTimeout(() => setReading(null), FULL_MS)
    return () => clearTimeout(timer)
  }, [isReading])
  const full = useMemo(() => reading && readingNote({ done: reading.total, total: reading.total }), [reading])
  return full && note?.kind === 'done' && !note.isStopped ? full : note
}

/** The line that applies and those that still fade out, by kind, so none is ever there twice. One that comes back while it fades out just turns around. */
function useLines(note) {
  const [lines, setLines] = useState({})
  const kind = note?.kind
  useEffect(() => { if (note) setLines((old) => ({ ...old, [note.kind]: note })) }, [note])
  useEffect(() => {
    const timer = setTimeout(() => setLines((old) => (old[kind] ? { [kind]: old[kind] } : {})), LEAVE_MS)
    return () => clearTimeout(timer)
  }, [kind])
  return note ? { ...lines, [kind]: note } : lines
}

/** The line in the middle of the top bar. note: what noteOf gives, the same object until it changes. In a narrow window it is one button that opens the same line. */
export default function TopNote({ note, onSetUp, onReadInTabs, onStop, onClose }) {
  const shown = useFullBar(note)
  const lines = useLines(shown)
  const kind = shown?.kind
  const last = shown ?? Object.values(lines)[0] // the button fades out as it was
  const [isHeld, setIsHeld] = useState(false)
  const ref = useRef(null)
  const popRef = useRef(null)

  // The buttons of the old line are gone, so the focus goes on to the new one.
  useLayoutEffect(() => {
    setIsHeld(false)
    const active = document.activeElement
    const hadFocus = ref.current.contains(active)
    if (!kind) popRef.current?.hidePopover()
    const place = active.closest('.note-lines')
    if (!hadFocus || (kind && !place)) return
    const next = kind && place.querySelector('.note-line:not([inert]) button')
    ;(next || document.querySelector('.navbar-actions button')).focus({ preventScroll: true })
  }, [kind])

  // The time starts when the user looks at the page, and a new onClose does not start it again.
  const isVisible = useIsVisible()
  const closeRef = useRef(onClose)
  useEffect(() => { closeRef.current = onClose })
  useEffect(() => {
    if (kind !== 'done' || isHeld || !isVisible) return
    const timer = setTimeout(() => closeRef.current(), DONE_MS)
    return () => clearTimeout(timer)
  }, [kind, isHeld, isVisible])

  const hold = {
    onMouseEnter: () => setIsHeld(true),
    onMouseLeave: () => setIsHeld(false),
    onFocus: (e) => { if (e.target.matches(':focus-visible')) setIsHeld(true) }, // not after a click with the mouse, which would hold it for good
    onBlur: () => setIsHeld(false),
  }
  const away = (run) => () => { popRef.current?.hidePopover(); run() }
  const actions = { reading: ['Stop', onStop], offer: ['Set up', away(onSetUp)], tabs: ['Read in tabs', away(onReadInTabs)] }
  const all = (
    <div className="note-lines">
      {KINDS.map((name) => lines[name] && <Line key={name} note={lines[name]} isLeaving={name !== kind} action={actions[name]} onClose={onClose} hold={hold} />)}
    </div>
  )

  return (
    <div className="note" ref={ref}>
      <span className="note-status" role="status">{shown?.status}</span>
      {last && all}
      {last && (
        <div className="note-small">
          <button
            className="icon-btn note-btn"
            data-kind={last.kind}
            data-stopped={last.isStopped}
            popovertarget="note-pop"
            inert={kind ? undefined : ''}
            title={last.text}
            aria-label={last.status || last.text}
            onClick={(e) => popRef.current.style.setProperty('--left', `${e.currentTarget.getBoundingClientRect().left}px`)}
            {...hold}
          >
            <Icon name="page" />
            <Icon name="check" />
            <span className="icon-btn-dot" />
            <svg className="note-ring" viewBox="0 0 26 26" fill="none" strokeWidth="2.5" aria-hidden="true">
              <circle cx="13" cy="13" r="11" />
              <circle cx="13" cy="13" r="11" pathLength="1" style={{ strokeDashoffset: 1 - partOf(last) }} />
            </svg>
          </button>
          <div ref={popRef} id="note-pop" className="note-pop" popover="auto" role="group" aria-label="Reading your pages">{all}</div>
        </div>
      )}
    </div>
  )
}

const partOf = ({ done, total }) => (total ? done / total : 0)

function Line({ note, isLeaving, action, onClose, hold }) {
  const { kind, text, title, isStopped, done, total } = note
  return (
    <div className="note-line" inert={isLeaving ? '' : undefined} {...hold}>
      {kind === 'done' && !isStopped && <span className="note-check"><Icon name="check" size={14} /></span>}
      <span className="note-text" title={title} aria-hidden="true">{text}</span>
      {kind === 'reading' && (
        <span className="note-track" role="progressbar" aria-label="Links checked" aria-valuemin={0} aria-valuemax={total || 1} aria-valuenow={done}>
          <i style={{ transform: `translateX(${(partOf(note) - 1) * 100}%)` }} />
        </span>
      )}
      {action && <button className="btn" onClick={action[1]}>{action[0]}</button>}
      {kind !== 'reading' && kind !== 'elsewhere' && (
        <button className="icon-btn" onClick={onClose} title={kind === 'done' ? 'Close' : 'Hide this'} aria-label={kind === 'done' ? 'Close' : `Hide: ${text}`}>
          <Icon name="close" size={14} />
        </button>
      )}
    </div>
  )
}
