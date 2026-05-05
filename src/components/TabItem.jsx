import { useDraggable } from '@dnd-kit/core'
import { CSS } from '@dnd-kit/utilities'
import { getFaviconUrl } from '../utils/helpers'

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
      <img
        src={tab.favIconUrl || getFaviconUrl(tab.url)}
        className="tab-favicon"
        alt=""
        onError={(e) => { e.target.style.display = 'none' }}
      />
      <span className="tab-title">{tab.title || tab.url}</span>
    </div>
  )
}
