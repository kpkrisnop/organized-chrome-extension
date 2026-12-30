import { useEffect, useState } from 'react'
import { linksToFill } from '../utils/fillIn'

const links = (n) => `${n} ${n === 1 ? 'link' : 'links'}`

/** The line in Settings that fills in old links. fill: { done, total, pictures, texts, isRunning, error } or null before the first run. details, text: what is turned on. */
export default function FillIn({ fill, details, text, onStart, onStop }) {
  const [missing, setMissing] = useState(null)
  const isRunning = Boolean(fill?.isRunning)
  const wantsDetails = Boolean(details || !text) // with both off, the button turns the details on
  useEffect(() => {
    if (isRunning) return
    let isCurrent = true
    linksToFill({ details: wantsDetails, text }).then((all) => { if (isCurrent) setMissing(all.length) })
    return () => { isCurrent = false }
  }, [isRunning, wantsDetails, text])

  const what = [wantsDetails && 'website details', text && 'page text'].filter(Boolean).join(' or ')
  const got = [wantsDetails && `${fill?.pictures} with a picture`, text && `${fill?.texts} with page text`].filter(Boolean).join(', ')
  const about = isRunning
    ? `Reading ${fill.done} of ${fill.total}. You can go on working, but keep this tab open.`
    : fill?.error ? `Stopped by an error. Chrome says: ${fill.error}`
      : fill?.done ? `${links(fill.done)} checked: ${got}.`
        : missing === 0 ? `No links are missing ${what}`
          : `${missing === null ? 'Links' : links(missing)} without ${what}, on all boards. Tabonize reads the page in its open tab, or downloads it without your cookies.`

  return (
    <div className="settings-row settings-row--tall">
      <div className="fill-in">
        <div>
          <b>Fill in saved links</b>
          <small role="status">{about}</small>
        </div>
        {isRunning
          ? <button className="btn" onClick={onStop}>Stop</button>
          : missing > 0 && <button className="btn" onClick={onStart}>{fill ? 'Try the rest again' : 'Fill in now'}</button>}
      </div>
      {isRunning && <progress className="fill-in-bar" value={fill.done} max={fill.total || 1} aria-label="Links checked" />}
    </div>
  )
}
