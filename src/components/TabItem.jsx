import { useDraggable } from '@dnd-kit/core'
import { CSS } from '@dnd-kit/utilities'
import SiteIcon from './SiteIcon'

export default function TabItem({ tab }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: `tab-${tab.id}`,
    data: { type: 'tab', tab },
  })

  const style = { transform: CSS.Translate.toString(transform) }

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`tab-item${isDragging ? ' tab-item--dragging' : ''}`}
      {...attributes}
      {...listeners}
    >
      <SiteIcon url={tab.url} saved={tab.favIconUrl} className="tab-favicon" />
      <span className="tab-title">{tab.title || tab.url}</span>
    </div>
  )
}
