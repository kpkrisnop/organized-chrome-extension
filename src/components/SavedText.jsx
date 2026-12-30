import { useEffect, useState } from 'react'
import { clearTexts, sizeOfTexts } from '../utils/pageText'

const pages = (n) => `${n} ${n === 1 ? 'page' : 'pages'}`
const megabytes = (bytes) => `${Math.max(0.1, bytes / 1e6).toFixed(1)} MB`

/** The line in Settings about the page text on this computer. It is there while a text is saved, also when the setting is off. */
export default function SavedText({ isOn, isReading }) {
  const [size, setSize] = useState(null)
  useEffect(() => {
    let isCurrent = true
    sizeOfTexts().then((now) => { if (isCurrent) setSize(now) })
    return () => { isCurrent = false }
  }, [isOn, isReading])

  async function handleDelete() {
    if (!confirm(`Delete the saved text of ${pages(size.pages)}? Search then finds these links only by title, note, description and address.`)) return
    try {
      await clearTexts()
    } catch (e) {
      alert(`Not all text was deleted. Chrome says: ${e.message}`)
    }
    setSize(await sizeOfTexts())
  }

  if (!size || (!isOn && !size.pages)) return null
  return (
    <div className="settings-row">
      <div>
        <b>Saved page text</b>
        <small role="status">
          {size.pages ? `${pages(size.pages)}, ${megabytes(size.bytes)}. ${isOn ? 'It is not in exports' : 'Search does not use it while the setting is off. You can delete it'}` : 'Nothing is saved yet'}
        </small>
      </div>
      {size.pages > 0 && <button className="btn btn--danger" onClick={handleDelete}>Delete all page text</button>}
    </div>
  )
}
