import { useState } from 'react'

const links = (n) => `${n} ${n === 1 ? 'link' : 'links'}`
const CHOICES = [
  ['siteDetails', 'Website details', 'Description, picture, author and date on your cards'],
  ['pageText', 'Search in page text', 'Saves the text of your pages on this computer. This includes pages you are signed in to, and it is not encrypted. It is never sent to Notion or anywhere else'],
]

/** The page after the welcome page: what Tabonize can read. count: the links on the new boards. fill: as FillIn gets it. onStart gets the names of what is on. isLater: opened from the board, where onBack goes without an answer. settings: an earlier no to one of them stays. */
export default function Offer({ count, isLater, settings, fill, onStart, onStop, onClose, onBack }) {
  const [on, setOn] = useState({ siteDetails: settings.siteDetails !== false, pageText: settings.pageText !== false })
  const [isAsking, setIsAsking] = useState(false)
  const chosen = Object.keys(on).filter((name) => on[name])

  if (fill) {
    const got = [on.pageText && `${fill.texts} with page text`, on.siteDetails && `${fill.pictures} with a picture`].filter(Boolean).join(', ')
    return (
      <div className="import-screen">
        <div className="offer">
          <h2>{fill.isRunning ? 'Reading your pages' : fill.error || fill.done < fill.total ? 'Reading stopped' : 'Done'}</h2>
          <p role="status">
            {fill.isRunning
              ? `${fill.done} of ${links(fill.total)}. You can use your board meanwhile, but keep this tab open.`
              : fill.error ? `Chrome says: ${fill.error}`
                : `${links(fill.done)} checked: ${got}. Some websites cannot be read, for example because they need a sign-in.${on.pageText ? ' Search lists those links.' : ''}`}
          </p>
          <progress className="fill-in-bar" value={fill.done} max={fill.total || 1} aria-label="Links checked" />
          <div className="offer-actions">
            <button className="btn btn--main" onClick={onClose}>Go to my board</button>
            {fill.isRunning && <button className="btn" onClick={onStop}>Stop</button>}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="import-screen">
      <div className="offer">
        <h2>{isLater ? 'Search inside your pages' : count ? `${links(count)} imported` : 'Your board is ready'}</h2>
        <p>Tabonize can read the pages behind your links, so you can find a link by anything its page says.</p>
        <div>
          {CHOICES.map(([name, title, about]) => (
            <label key={name} className="offer-row">
              <span><b>{title}</b><small>{about}</small></span>
              <input type="checkbox" role="switch" className="switch" aria-label={title} checked={on[name]} disabled={isAsking} onChange={(e) => setOn({ ...on, [name]: e.target.checked })} />
            </label>
          ))}
        </div>
        <p className="offer-note">Chrome will ask to let Tabonize “read and change all your data on all websites”. Tabonize changes nothing on them, and keeps only what it reads on pages you save.</p>
        <div className="offer-actions">
          <button
            className="btn btn--main"
            disabled={!chosen.length || isAsking}
            onClick={() => { setIsAsking(true); onStart(chosen).finally(() => setIsAsking(false)) }}
          >
            {count && (on.pageText || !isLater) ? `Turn on and read ${links(count)}` : 'Turn on'}
          </button>
          <button className="btn" disabled={isAsking} onClick={() => onStart([])}>{isLater ? 'No thanks' : 'Not now'}</button>
          {isLater && <button className="btn" disabled={isAsking} onClick={onBack}>Back to my board</button>}
        </div>
        <p>You can change this in Settings, under Links and tabs.</p>
      </div>
    </div>
  )
}
