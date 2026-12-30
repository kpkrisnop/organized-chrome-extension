import Dialog from './Dialog'
import { someLinks } from '../utils/topNote'

/** Asks before links are opened in tabs, where the text about it is not on the screen already. */
export default function TabsDialog({ count, onRead, onCancel }) {
  const heading = `Read ${someLinks(count)} in tabs?`
  return (
    <Dialog className="link-dialog" label={heading} onClose={onCancel}>
      <form className="link-dialog-form order-dialog" onSubmit={(e) => { e.preventDefault(); onRead() }}>
        <h2>{heading}</h2>
        <p>Some pages show their text only in a tab. Tabonize opens them in background tabs, a few at a time, reads them and closes them again. One you go to stays open.</p>
        <p>You are signed in there as usual. The websites see a visit, and the pages appear in your history.</p>
        <div className="settings-actions">
          <span className="settings-space" />
          <button className="btn" type="button" onClick={onCancel}>Cancel</button>
          <button className="btn btn--main">Read {someLinks(count)}</button>
        </div>
      </form>
    </Dialog>
  )
}
