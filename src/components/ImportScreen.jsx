import { useState, useRef } from 'react'
import { normalizeImportedData, generateId } from '../utils/helpers'

export default function ImportScreen({ onImport }) {
  const [isDragging, setIsDragging] = useState(false)
  const [error, setError] = useState('')
  const fileInputRef = useRef(null)

  function processFile(file) {
    if (!file) return
    if (!file.name.endsWith('.json')) {
      setError('Please upload a .json file.')
      return
    }
    const reader = new FileReader()
    reader.onload = (e) => {
      try {
        const data = JSON.parse(e.target.result)
        const lists = normalizeImportedData(data)
        if (lists.length === 0) {
          setError('No collections found in the file.')
          return
        }
        onImport(lists)
      } catch {
        setError('Could not parse the file. Make sure it is a valid organized.json.')
      }
    }
    reader.readAsText(file)
  }

  function handleDrop(e) {
    e.preventDefault()
    setIsDragging(false)
    processFile(e.dataTransfer.files[0])
  }

  function handleStartEmpty() {
    onImport([{ id: generateId(), title: 'My Links', cards: [] }])
  }

  return (
    <div className="import-screen">
      <div className="import-container">
        <p className="import-logo">Organized</p>
        <p className="import-subtitle">Your personal bookmark manager</p>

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
            Drop your <code>organized.json</code> here
          </p>
          <p className="import-dropzone-sub">or click to browse</p>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json"
            style={{ display: 'none' }}
            onChange={(e) => processFile(e.target.files[0])}
          />
        </div>

        {error && <p className="import-error">{error}</p>}

        <div className="import-divider">or</div>

        <button className="import-btn-empty" onClick={handleStartEmpty}>
          Start with an empty board
        </button>
      </div>
    </div>
  )
}
