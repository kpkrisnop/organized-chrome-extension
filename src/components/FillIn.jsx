import { useEffect, useState } from 'react'
import { linksForTabs, linksToFill } from '../utils/fillIn'

const links = (n) => `${n} ${n === 1 ? 'link' : 'links'}`

export const TABS_ABOUT = 'Some pages show their text only in a tab. Tabonize can open these links in background tabs, read them and close them. You are signed in there as usual, and they appear in your history.'

/** The line in Settings that fills in old links. fill: { done, total, pictures, texts, isRunning, error } or null before the first run. isElsewhere: another page of Tabonize reads. details, text: what is turned on. */
export default function FillIn({ fill: last, isElsewhere, details, text, onStart, onReadInTabs, onStop }) {
  const fill = last?.inTabs ? null : last
  const inTabs = last?.inTabs ? last : null
  const [forTabs, setForTabs] = useState(0)
  const [missing, setMissing] = useState(null)
  const isRunning = Boolean(fill?.isRunning)
  const isBusy = Boolean(last?.isRunning || isElsewhere)
  const wantsDetails = Boolean(details || !text) // with both off, the button turns the details on
  useEffect(() => {
    if (isBusy) return
    let isCurrent = true
    linksToFill({ details: wantsDetails, text }).then((all) => { if (isCurrent) setMissing(all.length) })
    return () => { isCurrent = false }
  }, [isBusy, wantsDetails, text])

  useEffect(() => {
    if (isBusy || !text) return setForTabs(0)
    let isCurrent = true
    linksForTabs().then((all) => { if (isCurrent) setForTabs(all.length) })
    return () => { isCurrent = false }
  }, [isBusy, text])

  const what = [wantsDetails && 'website details', text && 'page text'].filter(Boolean).join(' or ')
  const got = [wantsDetails && `${fill?.pictures} with a picture`, text && `${fill?.texts} with page text`].filter(Boolean).join(', ')
  const about = isElsewhere ? 'Another page is reading your links. You can go on here when it is done.' : isRunning
    ? `Reading ${fill.done} of ${fill.total}. You can go on working, but keep this tab open.`
    : fill?.error ? `Stopped by an error. Chrome says: ${fill.error}`
      : fill?.done ? `${links(fill.done)} checked: ${got}.`
        : missing === 0 ? `No links are missing ${what}`
          : `${missing === null ? 'Links' : links(missing)} without ${what}, on all boards. Tabonize reads the page in its open tab, or downloads it without your cookies.`

  const tabsAbout = inTabs?.isRunning
    ? `Reading ${inTabs.done} of ${inTabs.total} in tabs. You can go on working, but keep this tab open.`
    : inTabs?.error ? `Stopped by an error. Chrome says: ${inTabs.error}`
      : `${inTabs?.done ? `${links(inTabs.done)} checked: ${inTabs.texts} with page text. ` : ''}${forTabs ? `${links(forTabs)} could not be read by download. ${TABS_ABOUT}` : ''}`

  return (
    <>
      <div className="settings-row settings-row--tall">
        <div className="fill-in">
          <div>
            <b>Fill in saved links</b>
            <small role="status">{about}</small>
          </div>
          {isRunning
            ? <button className="btn" onClick={onStop}>Stop</button>
            : missing > 0 && <button className="btn" disabled={isBusy} onClick={onStart}>{fill ? 'Try the rest again' : 'Fill in now'}</button>}
        </div>
        {isRunning && <progress className="fill-in-bar" value={fill.done} max={fill.total || 1} aria-label="Links checked" />}
      </div>
      {(inTabs || forTabs > 0) && (
        <div className="settings-row settings-row--tall">
          <div className="fill-in">
            <div>
              <b>Read the rest in tabs</b>
              <small role="status">{tabsAbout}</small>
            </div>
            {inTabs?.isRunning
              ? <button className="btn" onClick={onStop}>Stop</button>
              : forTabs > 0 && <button className="btn" disabled={isBusy} onClick={onReadInTabs}>Read in tabs</button>}
          </div>
          {inTabs?.isRunning && <progress className="fill-in-bar" value={inTabs.done} max={inTabs.total || 1} aria-label="Links read in tabs" />}
        </div>
      )}
    </>
  )
}
