import { useState } from 'react'
import ImportPane from './ImportPane'

const NO_BOARDS = [] // on this page everything is new

export default function ImportScreen({ onImport, onStartEmpty, onConnect }) {
  const [isPreview, setIsPreview] = useState(false)
  return (
    <div className="import-screen">
      <div className={`import-container${isPreview ? ' import-container--wide' : ''}`}>
        {isPreview ? <h2>Check what will be imported</h2> : (
          <>
            <p className="import-logo">Tabonize</p>
            <p className="import-subtitle">Save links in collections on your New Tab page</p>
          </>
        )}

        <ImportPane boards={NO_BOARDS} onImport={onImport} onPreview={setIsPreview} />

        {!isPreview && (
          <>
            <div className="import-divider">or</div>
            <button className="import-btn-empty" onClick={onStartEmpty}>Start with an empty board</button>
            <button className="import-btn-empty" onClick={onConnect}>Load a board from Notion</button>
          </>
        )}
      </div>
    </div>
  )
}
