import { useState } from 'react'
import { makeCard } from '../utils/helpers'
import Dialog from './Dialog'

/** Saves a new link. listId: the collection that is chosen first. */
export default function LinkDialog({ lists, listId, onSave, onClose }) {
  const [url, setUrl] = useState('')
  const [title, setTitle] = useState('')
  const [chosen, setChosen] = useState(listId)
  // Another tab or a sync can delete the chosen collection while this is open.
  const target = lists.some((l) => l.id === chosen) ? chosen : lists[0]?.id
  const canSave = Boolean(url.trim() && target)

  function handleSubmit(e) {
    e.preventDefault()
    if (canSave) onSave(target, makeCard(url, title))
  }

  return (
    <Dialog className="link-dialog" label="New link" onClose={onClose}>
      <form className="link-dialog-form" onSubmit={handleSubmit}>
        <p className="edit-dialog-title">New link</p>
        <label className="settings-label" htmlFor="link-url">Link</label>
        <input id="link-url" className="settings-field" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Paste a link" spellCheck={false} />
        <label className="settings-label" htmlFor="link-title">Title</label>
        <input id="link-title" className="settings-field" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="The name of the website" />
        <label className="settings-label" htmlFor="link-list">Collection</label>
        <select id="link-list" className="settings-field" value={target} onChange={(e) => setChosen(e.target.value)}>
          {lists.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}
        </select>
        <div className="settings-actions">
          <span className="settings-space" />
          <button className="btn" type="button" onClick={onClose}>Cancel</button>
          <button className="btn btn--main" disabled={!canSave}>Save</button>
        </div>
      </form>
    </Dialog>
  )
}
