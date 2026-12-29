import { useState } from 'react'
import Dialog from './Dialog'

/** Asks before a sorted order is changed by hand. title: the name of the collection, or nothing for the collections themselves. sortName: how they are sorted now. */
export default function OrderDialog({ title, sortName, isSynced, onKeep, onCancel }) {
  const [isLast, setIsLast] = useState(false)
  const heading = `Break the “${sortName}” sort?`
  return (
    <Dialog className="link-dialog" label={heading} onClose={onCancel}>
      <form className="link-dialog-form order-dialog" onSubmit={(e) => { e.preventDefault(); onKeep(isLast) }}>
        <h2>{heading}</h2>
        <p>
          {title === undefined
            ? 'The collections will no longer be sorted. They stay as you see them now, and their old manual order is replaced'
            : `“${title}” will no longer be sorted. Its links stay as you see them now, and their old manual order is replaced`}
          {isSynced && ', also in Notion'}.
        </p>
        <label><input type="checkbox" checked={isLast} onChange={(e) => setIsLast(e.target.checked)} /> Do not ask again</label>
        <div className="settings-actions">
          <span className="settings-space" />
          <button className="btn" type="button" onClick={onCancel}>Cancel</button>
          <button className="btn btn--main" autoFocus>Break sort</button>
        </div>
      </form>
    </Dialog>
  )
}
