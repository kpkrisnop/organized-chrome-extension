import TabItem from './TabItem'

export default function Sidebar({ tabs }) {
  return (
    <aside className="sidebar">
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
    </aside>
  )
}
