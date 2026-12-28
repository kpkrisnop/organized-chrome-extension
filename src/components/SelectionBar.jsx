import Icon from './Icon'
import Menu from './Menu'

/** What can be done with the selected links. */
export default function SelectionBar({ count, lists, onMove, onOpen, onDelete, onCancel }) {
  return (
    <div className="selection-bar" role="toolbar" aria-label="Selected links">
      <span className="selection-count" role="status">{count} selected</span>
      <Menu
        className="btn"
        title="Move the selected links to a collection"
        label={<><Icon name="move" size={14} /><span>Move to</span></>}
        items={lists.map((l) => ({ label: l.title, icon: 'list', onSelect: () => onMove(l.id) }))}
      />
      <button className="btn" onClick={onOpen}><Icon name="open" size={14} /><span>Open</span></button>
      <button className="btn btn--danger" onClick={onDelete}><Icon name="trash" size={14} /><span>Delete</span></button>
      <button className="btn" onClick={onCancel}>Cancel</button>
    </div>
  )
}
