import { useDndContext, useDroppable } from '@dnd-kit/core'
import TabItem from './TabItem'

/** The id of the panel as a place to drop a tab: it is not saved. */
export const CANCEL = 'cancel'

export default function Sidebar({ tabs }) {
  const isDraggingTab = useDndContext().active?.data.current?.type === 'tab'
  const { setNodeRef, isOver } = useDroppable({ id: CANCEL, disabled: !isDraggingTab })

  return (
    <aside ref={setNodeRef} className="sidebar">
      <div className="sidebar-header">
        <p className="sidebar-title">Open Tabs</p>
        <p className="sidebar-hint">Drag a tab into a collection to save it</p>
      </div>
      <div className="sidebar-tabs">
        {tabs.length === 0 ? (
          <p className="sidebar-empty">No open tabs</p>
        ) : (
          tabs.map((tab) => <TabItem key={tab.id} tab={tab} />)
        )}
      </div>
      {isDraggingTab && (
        <div className={`sidebar-cancel${isOver ? ' sidebar-cancel--over' : ''}`}>
          Drop here to cancel
          <small>The tab is not saved</small>
        </div>
      )}
    </aside>
  )
}
