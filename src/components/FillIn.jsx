import { useEffect, useState } from 'react'
import { linksWithoutDetails } from '../utils/fillIn'

const links = (n) => `${n} ${n === 1 ? 'link' : 'links'}`

/** The line in Settings that fills in old links. fill: { done, total, pictures, isRunning, error } or null before the first run. */
export default function FillIn({ fill, onStart, onStop }) {
  const [missing, setMissing] = useState(null)
  const isRunning = Boolean(fill?.isRunning)
  useEffect(() => { if (!isRunning) linksWithoutDetails().then((all) => setMissing(all.length)) }, [isRunning])

  const about = isRunning
    ? `Reading ${fill.done} of ${fill.total}. You can go on working, but keep this tab open.`
    : fill?.error ? `Stopped by an error. Chrome says: ${fill.error}`
      : fill ? `${links(fill.done)} read: ${fill.pictures} with a picture. The others show their icon.`
        : missing === 0 ? 'No links are missing website details'
          : `${missing === null ? 'Links' : links(missing)} without website details, on all boards. Tabonize reads the page in its open tab, or downloads it without your cookies.`

  return (
    <div className="settings-row settings-row--tall">
      <div className="fill-in">
        <div>
          <b>Fill in details of saved links</b>
          <small role="status">{about}</small>
        </div>
        {isRunning
          ? <button className="btn" onClick={onStop}>Stop</button>
          : missing > 0 && <button className="btn" onClick={onStart}>{fill ? 'Try the rest again' : 'Fill in now'}</button>}
      </div>
      {isRunning && <progress className="fill-in-bar" value={fill.done} max={fill.total || 1} aria-label="Links read" />}
    </div>
  )
}
