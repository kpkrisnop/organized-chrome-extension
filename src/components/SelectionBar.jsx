import Icon from './Icon'
import Menu from './Menu'

/** What can be done with the selected links. hidden: how many are in collapsed collections. lists: those they can be moved to. */
export default function SelectionBar({ count, hidden, lists, onMove, onOpen, onDelete, onCancel }) {
  return (
    <div className="selection-bar" role="toolbar" aria-label="Selected links">
      <span className="selection-count" role="status">{count} selected{hidden > 0 && `, ${hidden} in collapsed collections`}</span>
      {/* A menu that is open closes when a sync changes the collections. */}
      <Menu
        key={lists.map((l) => l.id).join()}
        className="btn"
        title="Move the selected links to a collection"
        label={<><Icon name="move" size={14} /><span>Move to</span></>}
        items={lists.length ? lists.map((l) => ({ label: l.title, icon: 'list', onSelect: () => onMove(l.id) })) : [{ heading: 'There is no other collection' }]}
      />
      <button className="btn" title="Open the selected links" onClick={onOpen}><Icon name="open" size={14} /><span>Open</span></button>
      <button className="btn btn--danger" title="Delete the selected links" onClick={onDelete}><Icon name="trash" size={14} /><span>Delete</span></button>
      <button className="btn" onClick={onCancel}>Cancel</button>
    </div>
  )
}
