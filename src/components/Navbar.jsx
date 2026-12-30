import { useEffect, useState } from 'react'
import Icon from './Icon'
import Menu from './Menu'
import { isMac } from '../utils/helpers'
import { LAYOUTS, nameOf, SIZES } from '../utils/settings'
import { SORTS } from '../utils/sort'

function syncHint({ connection, status, progress }) {
  if (!connection) return 'Only in this browser. To sync with Notion, connect this board in Settings > Boards'
  if (progress) return `Syncing${progress.total ? ` ${progress.done} of ${progress.total}.` : '…'} Keep this tab open until it is done. If you close it, the sync continues the next time you open this board.`
  if (status.ask || status.askRemove) return `${status.error} Answer in Settings > Boards.`
  if (status.error) return status.error
  return status.at
    ? `Synced with "${connection.name}" at ${new Date(status.at).toLocaleTimeString()}. Click to sync now`
    : `Connected to "${connection.name}". Click to sync now`
}

/** The theme button goes through these. */
const THEMES = ['light', 'dark', 'system']
const THEME_ICONS = { light: 'sun', dark: 'moon', system: 'system' }

export default function Navbar({
  theme, onTheme, boards, boardId, onSwitchBoard, onAddBoard, notion, onSync, onOpenSettings,
  sort, onSort, hasLists, isAllCollapsed, onToggleAll, settings, onSetting, onSearch, onNewLink, onNewList, onSaveWindow,
  children, // the line in the middle
}) {
  const { connection, status, progress } = notion
  const hint = syncHint(notion)
  const board = boards.find((b) => b.id === boardId)
  const nextTheme = THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length]
  const themeHint = `Theme: ${theme}${theme === 'system' ? ' (follows this computer)' : ''}. Click for ${nextTheme}`

  const sortItems = (part) => Object.entries(SORTS[part]).map(([how, label]) => ({ label, checked: sort[part] === how, onSelect: () => onSort(part, how) }))
  const lookItems = (setting, values) => values.map((value) => ({ label: nameOf(value), checked: settings[setting] === value, onSelect: () => onSetting(setting, value) }))
  const sortName = sort.lists !== 'manual' ? SORTS.lists[sort.lists] : sort.cards !== 'manual' ? `Links: ${SORTS.cards[sort.cards]}` : ''

  const foldHint = isAllCollapsed ? 'Expand all collections' : 'Collapse all collections'

  // The sync icon always finishes its turn, so it never jumps back when a sync ends halfway.
  const [isTurning, setIsTurning] = useState(false)
  useEffect(() => { if (progress) setIsTurning(true) }, [progress])

  return (
    <nav className="navbar">
      <div className="navbar-left">
        <span className="navbar-brand">Tabonize</span>
        <Menu
          className="board-switch"
          title="Switch board"
          label={<><span className="board-switch-name">{board?.name}</span><Icon name="down" size={14} /></>}
          items={[
            ...boards.map((b) => ({ label: b.name, icon: 'board', checked: b.id === boardId, onSelect: () => { if (b.id !== boardId) onSwitchBoard(b.id) } })),
            null,
            { label: 'New board', icon: 'plus', onSelect: onAddBoard },
            { label: 'Manage boards', icon: 'settings', onSelect: () => onOpenSettings() },
          ]}
        />
      </div>
      {children}
      <div className="navbar-actions">
        <button className="icon-btn" onClick={onSearch} title={`Search (${isMac ? '⌘K' : 'Ctrl+K'})`} aria-label="Search">
          <Icon name="search" />
        </button>
        <Menu
          className="icon-btn"
          title="Add a link, collection or board"
          label={<Icon name="plus" />}
          items={[
            { label: 'New link', icon: 'link', onSelect: onNewLink },
            { label: 'New collection', icon: 'list', onSelect: onNewList },
            { label: 'New board', icon: 'board', onSelect: onAddBoard },
            null,
            { label: 'Save window as collection', icon: 'window', onSelect: onSaveWindow },
          ]}
        />
        <Menu
          className={`sort-btn${sortName ? ' sort-btn--on' : ''}`}
          title={sortName ? `Sorted: ${sortName}. Your manual order is kept` : 'Sort collections and links'}
          label={<><Icon name="sort" />{sortName}</>}
          items={[{ heading: 'Collections' }, ...sortItems('lists'), null, { heading: 'Links in each collection' }, ...sortItems('cards')]}
        />
        <button className="icon-btn" onClick={onToggleAll} disabled={!hasLists} title={foldHint} aria-label={foldHint}>
          <Icon name={isAllCollapsed ? 'expand' : 'collapse'} />
        </button>
        <Menu
          className="icon-btn"
          title="Appearance: card layout and size"
          label={<Icon name="look" />}
          items={[{ heading: 'Card layout' }, ...lookItems('layout', LAYOUTS), null, { heading: 'Card size' }, ...lookItems('size', SIZES)]}
        />
        <button
          className={`icon-btn${progress || isTurning ? ' icon-btn--busy' : ''}`}
          onClick={() => { if (!progress) onSync() }}
          onAnimationIteration={() => { if (!progress) setIsTurning(false) }}
          disabled={!connection}
          title={hint}
          aria-label={hint}
        >
          <Icon name="sync" />
          {connection && status.error && !progress && <span className="icon-btn-dot" />}
        </button>
        <button className="icon-btn" onClick={() => onTheme(nextTheme)} title={themeHint} aria-label={themeHint}>
          <Icon name={THEME_ICONS[theme]} />
        </button>
        <button className="icon-btn" onClick={() => onOpenSettings()} title="Settings" aria-label="Settings">
          <Icon name="settings" />
        </button>
      </div>
    </nav>
  )
}
