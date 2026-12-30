import { useCallback, useEffect, useState } from 'react'
import { exportAllBoards } from '../utils/exportFile'
import { fetchReleases, isNewer, REPO } from '../utils/updates'

const installed = globalThis.chrome?.runtime?.getManifest?.().version ?? '' // npm run dev shows the page without an extension
const FRESH = 10 * 60 * 1000
let last = null // { releases, at }: opening this page again soon does not ask GitHub again

const day = (at) => new Date(at).toLocaleDateString(undefined, { dateStyle: 'medium' })

function Part({ text, isBold, isCode, href }) {
  if (href) return <a href={href} target="_blank" rel="noreferrer">{text}</a>
  if (isBold) return <strong>{text}</strong>
  return isCode ? <code>{text}</code> : text
}

function Release({ release, isOpen }) {
  return (
    <details className="release" open={isOpen}>
      <summary>
        <b>{release.version}</b>
        <small>{day(release.at)}{release.version === installed && ', installed'}</small>
      </summary>
      {release.notes.map(({ isItem, parts }, i) => (
        <p key={i} className={isItem ? 'release-item' : undefined}>{parts.map((part, k) => <Part key={k} {...part} />)}</p>
      ))}
      {!release.notes.length && <p>No notes for this version.</p>}
    </details>
  )
}

function Line({ name, about, children }) {
  return (
    <div className="settings-row">
      <div><b>{name}</b><small>{about}</small></div>
      {children}
    </div>
  )
}

/** Settings > Updates. Opening it asks GitHub which versions there are. An unpacked extension cannot replace its own files, so the user does that part. */
export default function UpdatesPane() {
  const [known, setKnown] = useState(last)
  const [isBusy, setIsBusy] = useState(false)
  const [error, setError] = useState('')

  const check = useCallback(async () => {
    setIsBusy(true)
    setError('')
    try {
      last = { releases: await fetchReleases(), at: Date.now() }
      setKnown(last)
    } catch (e) {
      setError(e.message)
    }
    setIsBusy(false)
  }, [])

  useEffect(() => { if (!last || Date.now() - last.at > FRESH) check() }, [check])

  const newest = known?.releases[0]
  const hasUpdate = Boolean(newest && isNewer(newest.version, installed))
  const status = isBusy ? 'Checking…'
    : error ? 'Not checked'
      : hasUpdate ? `Version ${newest.version} is out, since ${day(newest.at)}`
        : newest ? 'You have the newest version' : ''

  return (
    <>
      <div className="settings-row">
        <div><b>Tabonize {installed}</b><small role="status">{status}</small></div>
        <button className="btn" disabled={isBusy} onClick={check}>Check again</button>
      </div>
      {error && <p className="settings-error" role="alert">{error}</p>}

      {hasUpdate && (
        <div className="settings-box update-steps">
          <b>Update to {newest.version}</b>
          <ol>
            <li>
              <span>Export all boards, as a backup.</span>
              <button className="btn" onClick={() => exportAllBoards().catch((e) => alert(`Nothing was exported. Chrome says: ${e.message}`))}>Export all</button>
            </li>
            <li>
              <span>Download the new version and unzip it.</span>
              <a className="btn btn--main" href={newest.zip ?? `${REPO}/releases`} target="_blank" rel="noreferrer">Download</a>
            </li>
            <li>
              <span>
                Replace the files inside the folder Chrome already uses. Don't rename or move that folder, and never click
                Remove in Chrome: your boards would be lost. <a href={`${REPO}#update`} target="_blank" rel="noreferrer">Full guide</a>
              </span>
            </li>
            <li>
              <span>
                Reload Tabonize, then open a new tab. Its open tabs close or show Chrome's own page. Developer mode must be on in{' '}
                <strong>chrome://extensions</strong>, otherwise Chrome turns Tabonize off until you turn that mode on.
              </span>
              <button className="btn" onClick={() => chrome.runtime.reload()}>Reload</button>
            </li>
          </ol>
        </div>
      )}

      {known && (
        <>
          <h3 className="settings-label">What changed</h3>
          <div className="releases">
            {known.releases.map((release, i) => (
              <Release key={release.version} release={release} isOpen={i === 0 || isNewer(release.version, installed)} />
            ))}
          </div>
        </>
      )}

      <Line name="Tabonize on GitHub" about="The guide, the source code and every version">
        <a className="btn" href={REPO} target="_blank" rel="noreferrer">Open</a>
      </Line>
      <Line name="Report a problem or an idea" about="Needs a GitHub account. Everyone can read what you write there">
        <a className="btn" href={`${REPO}/issues`} target="_blank" rel="noreferrer">Open</a>
      </Line>
    </>
  )
}
