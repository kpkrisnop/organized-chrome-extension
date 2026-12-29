import { useState } from 'react'
import Dialog from './Dialog'

/** Asks before a sorted order is changed by hand. what: “The links in …” or “The collections”. sortName: how they are sorted now. */
export default function OrderDialog({ what, sortName, isSynced, onKeep, onCancel }) {
  const [isLast, setIsLast] = useState(false)
  return (
    <Dialog className="link-dialog" label="Keep this order?" onClose={onCancel}>
      <form className="link-dialog-form order-dialog" onSubmit={(e) => { e.preventDefault(); onKeep(isLast) }}>
        <h2>Keep this order?</h2>
        <p>{what} are sorted: {sortName}. The order you see now becomes the manual order and replaces the one from before.</p>
        {isSynced && <p>The new order is also sent to Notion.</p>}
        <label><input type="checkbox" checked={isLast} onChange={(e) => setIsLast(e.target.checked)} /> Do not ask again</label>
        <div className="settings-actions">
          <span className="settings-space" />
          <button className="btn" type="button" onClick={onCancel}>Cancel</button>
          <button className="btn btn--main" autoFocus>Keep this order</button>
        </div>
      </form>
    </Dialog>
  )
}
