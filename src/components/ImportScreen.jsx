import { useState, useRef } from 'react'
import { parseTabonizeFile, generateId } from '../utils/helpers'

export default function ImportScreen({ onImport, onConnect }) {
  const [isDragging, setIsDragging] = useState(false)
  const [error, setError] = useState('')
  const fileInputRef = useRef(null)

  function processFile(file) {
    parseTabonizeFile(file).then(onImport, setError)
  }

  function handleDrop(e) {
    e.preventDefault()
    setIsDragging(false)
    processFile(e.dataTransfer.files[0])
  }

  function handleStartEmpty() {
    onImport([{ id: generateId(), title: 'My links', cards: [] }])
  }

  return (
    <div className="import-screen">
      <div className="import-container">
        <p className="import-logo">Tabonize</p>
        <p className="import-subtitle">Save links in collections on your New Tab page</p>

        <div
          className={`import-dropzone${isDragging ? ' import-dropzone--over' : ''}`}
          onDragOver={(e) => { e.preventDefault(); setIsDragging(true) }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
        >
          <svg className="import-dropzone-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
            <path strokeLinecap="round" strokeLinejoin="round"
              d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5" />
          </svg>
          <p className="import-dropzone-label">
            Drop an exported file here, such as <code>tabonize.json</code>
          </p>
          <p className="import-dropzone-sub">or click to choose a file</p>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json"
            aria-label="Choose a tabonize.json file"
            onClick={(e) => e.stopPropagation()} // the box around it would open the file window again
            onChange={(e) => processFile(e.target.files[0])}
          />
        </div>

        {error && <p className="import-error">{error}</p>}

        <div className="import-divider">or</div>

        <button className="import-btn-empty" onClick={handleStartEmpty}>
          Start with an empty board
        </button>
        <button className="import-btn-empty" onClick={onConnect}>
          Load a board from Notion
        </button>
      </div>
    </div>
  )
}
