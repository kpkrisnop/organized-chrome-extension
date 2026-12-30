import { useEffect, useState } from 'react'
import { isMac } from '../utils/helpers'
import { exportAllBoards } from '../utils/exportFile'
import { LAYOUTS, nameOf, SIZES } from '../utils/settings'
import { loadOverview, onStorageChange, touchesOverview } from '../utils/storage'
import BoardsPane from './BoardsPane'
import DuplicatesPane from './DuplicatesPane'
import ImportPane from './ImportPane'
import Dialog from './Dialog'
import KeysPane from './KeysPane'
import SaveToControl from './SaveToControl'
import SettingControl from './SettingControl'
import FillIn from './FillIn'
import SavedText from './SavedText'
import UpdatesPane from './UpdatesPane'
import Icon from './Icon'

const COMMAND = isMac ? '⌘' : 'Ctrl'

const TOPICS = {
  boards: { title: 'Boards', icon: 'board', about: 'Boards are stored in this browser. You can connect each one to a Notion database to sync it.' },
  keys: { title: 'Notion keys', icon: 'key', about: 'Tabonize uses a key to read and change your Notion databases. Several boards can use the same key.' },
  look: { title: 'Appearance', icon: 'look', about: 'How your boards look in this browser.' },
  links: { title: 'Links and tabs', icon: 'open', about: 'What happens when you open or save a link.' },
  shortcuts: { title: 'Shortcuts', icon: 'keyboard', about: 'Keys you can use on the New Tab page.' },
  updates: { title: 'Updates', icon: 'sync', about: 'Opening this page asks GitHub for the list of versions. Your boards are not sent.' },
}
const GROUPS = [['Boards and Notion', ['boards', 'keys']], ['This browser', ['look', 'links', 'shortcuts']], ['Tabonize', ['updates']]]

/* What the search finds. A setting is added here in the step that makes it work. */
const ENTRIES = [
  { topic: 'boards', name: 'Add, rename or delete a board', about: 'Boards are stored in this browser' },
  { topic: 'boards', name: 'Connect a board to Notion', about: 'Choose a key and a database, sync now, or disconnect' },
  { topic: 'boards', name: 'Export a board', about: 'Save one board as a JSON file' },
  { topic: 'boards', name: 'Import and restore', about: 'From Tabonize, Toby or browser bookmarks. You see what is inside first', pane: 'import', button: 'Import…' },
  { topic: 'boards', name: 'Export all boards', about: 'One file with every board, as a backup', run: exportAllBoards, button: 'Export all' },
  { topic: 'boards', name: 'Find duplicate links', about: 'The same address saved more than once, on all boards', pane: 'duplicates', button: 'Find' },
  { topic: 'keys', name: 'Add, rename, replace or remove a Notion key', about: 'A key holds an API token and is stored in this browser' },
  {
    topic: 'look', name: 'Theme', about: 'System follows this computer', setting: 'theme',
    options: [['light', 'Light'], ['dark', 'Dark'], ['system', 'System']],
  },
  {
    topic: 'look', name: 'Card layout', about: 'How the links in a collection are shown', setting: 'layout', hasPictures: true,
    options: LAYOUTS.map((name) => [name, nameOf(name)]),
  },
  {
    topic: 'look', name: 'Card size', about: 'Width and text size of the cards', setting: 'size',
    options: SIZES.map((name) => [name, nameOf(name)]),
  },
  { topic: 'look', name: 'Show notes', about: 'In Cards and List. A link without a note shows the description from its website', setting: 'showNotes' },
  { topic: 'look', name: 'Show pictures', about: 'In Cards and Gallery. They come from the websites, which can see that a picture was loaded', setting: 'showPictures' },
  { topic: 'look', name: 'Open tabs panel', about: 'The list on the right', setting: 'showTabs' },
  { topic: 'look', name: 'Tabs in the panel', about: 'From every window, or only from the one you are in', setting: 'tabsOf', options: [['all', 'All windows'], ['window', 'This window']] },
  { topic: 'look', name: 'Get missing icons from Google', about: 'Google then sees the names of those websites. When off, you see their first letter', setting: 'googleIcons' },
  { topic: 'look', name: 'Ask before breaking a sort', about: 'Moving something in a sorted collection or board switches it to manual order', setting: 'askBeforeOrder' },
  { topic: 'links', name: 'Open links in', about: 'Where a link opens when you click it', setting: 'openIn', options: [['new', 'New tab'], ['same', 'This tab']] },
  { topic: 'links', name: 'Switch to a tab that is already open', about: 'Instead of opening the same page twice', setting: 'switchToOpenTab' },
  { topic: 'links', name: 'Add new links at the', about: 'Where a link goes in its collection. A tab you drop on a link goes in front of it', setting: 'newLinksAt', options: [['bottom', 'Bottom'], ['top', 'Top']] },
  { topic: 'links', name: 'Toolbar button saves to', about: 'You can still choose another place each time', setting: 'saveTo', isPlace: true },
  { topic: 'links', name: 'Close tabs after saving a window', about: 'Text you typed in those pages can be lost. Pinned tabs stay open, and Undo opens the others again', setting: 'closeSavedTabs' },
  { topic: 'links', name: 'Website details', about: 'Read the name, description, picture, author and date of a website when you add a link. Chrome asks for permission first', setting: 'siteDetails' },
  { topic: 'links', name: 'Search in page text', about: 'Saves the text of your pages on this computer, so search can find them. This includes pages you are signed in to, and it is not encrypted. It is never sent to Notion or anywhere else', setting: 'pageText' },
  { topic: 'links', name: 'Saved page text', about: 'See how much is saved, or delete it', isSavedText: true },
  { topic: 'links', name: 'Fill in saved links', about: 'Read the website details and the page text of links that have none', isFillIn: true },
  { topic: 'shortcuts', name: 'Search', about: 'Links on all boards, open tabs, collections and commands', keys: [COMMAND, 'K'] },
  { topic: 'shortcuts', name: 'Search with one key', about: 'When you are not typing', keys: ['/'] },
  { topic: 'shortcuts', name: 'Settings', about: 'Opens this window', keys: [COMMAND, ','] },
  { topic: 'updates', name: 'Check for updates', about: 'Your version, the newest one, and how to install it' },
  { topic: 'updates', name: 'What changed', about: 'The changelog of every version' },
  { topic: 'updates', name: 'Tabonize on GitHub', about: 'The guide, the source code, and where to report a problem or an idea' },
]

const matches = (query, entry) => {
  const options = entry.options?.map(([, label]) => label).join(' ') ?? ''
  const text = `${TOPICS[entry.topic].title} ${entry.name} ${entry.about} ${options}`.toLowerCase()
  return query.toLowerCase().split(/\s+/).every((word) => text.includes(word))
}

function useOverview(boards) {
  const [overview, setOverview] = useState(null)
  useEffect(() => {
    let latest = 0
    let active = true
    async function load() {
      const mine = ++latest
      const next = await loadOverview(boards)
      if (active && mine === latest) setOverview(next)
    }
    load()
    const stop = onStorageChange((changes) => { if (touchesOverview(changes)) load() })
    return () => { active = false; stop() }
  }, [boards])
  return overview
}

/** view: { topic, boardId, keyId, isNew, pane }: the topic, and what is unfolded in it. pane: 'duplicates' or 'import' takes the place of the topic; with 'import', boardId is the board to restore. values: the settings by name, with the theme. */
export default function Settings({ view, onView, onClose, values, onChange, boards, progress, fillIn, onBoardChanged, onImport, onOpenBoard, ...actions }) {
  const [query, setQuery] = useState('')
  const overview = useOverview(boards)
  const topic = TOPICS[view.topic]
  const restored = boards.find((b) => b.id === view.boardId)

  function close() {
    document.activeElement?.blur() // a name that is being typed is saved, as with a click elsewhere
    onClose()
  }

  function go(next) {
    setQuery('')
    onView(next)
  }

  const control = (entry) => {
    if (entry.run) return <button className="btn" onClick={() => entry.run().catch((e) => alert(`Nothing was exported. Chrome says: ${e.message}`))}>{entry.button}</button>
    if (entry.isPlace) return <SaveToControl boards={boards} name={entry.name} value={values.saveTo} onChange={onChange} />
    if (entry.setting) return <SettingControl entry={entry} value={values[entry.setting]} onChange={onChange} />
    if (entry.pane) return <button className="btn" onClick={() => go({ topic: entry.topic, pane: entry.pane })}>{entry.button}</button>
  }

  const found = query.trim() && ENTRIES.filter((entry) => matches(query.trim(), entry))

  return (
    <Dialog className="settings" label="Settings" onClose={close}>
      <div className="settings-window">
        <div className="settings-nav">
          <input
            className="settings-field"
            type="text"
            placeholder="Search settings"
            aria-label="Search settings"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {GROUPS.map(([group, topics]) => (
            <div key={group}>
              <p className="settings-group">{group}</p>
              {topics.map((id) => (
                <button
                  key={id}
                  className={`settings-topic${id === view.topic && !found ? ' settings-topic--on' : ''}`}
                  aria-current={id === view.topic && !found ? 'page' : undefined}
                  onClick={() => go({ topic: id })}
                >
                  <Icon name={TOPICS[id].icon} />
                  {TOPICS[id].title}
                </button>
              ))}
            </div>
          ))}
        </div>

        <div className="settings-body" key={found ? 'found' : view.pane ?? view.topic}>
          {found ? (
            <>
              <h2>Results</h2>
              {!found.length && <p className="settings-about">No setting matches.</p>}
              {found.map((entry) => (
                <Row key={entry.name} entry={entry}>
                  {control(entry)}
                  {!entry.keys && !entry.setting && !entry.pane && !entry.run && <button className="btn" onClick={() => go({ topic: entry.topic })}>Open {TOPICS[entry.topic].title}</button>}
                </Row>
              ))}
            </>
          ) : view.pane === 'duplicates' ? (
            <>
              <button className="settings-back" onClick={() => go({ topic: 'boards' })}><Icon name="left" />Boards</button>
              <h2>Duplicate links</h2>
              <DuplicatesPane boards={boards} onChanged={onBoardChanged} />
            </>
          ) : view.pane === 'import' ? (
            <>
              <button className="settings-back" onClick={() => go({ topic: 'boards', boardId: view.boardId })}><Icon name="left" />Boards</button>
              <h2>Import and restore</h2>
              <p className="settings-about">{restored ? `Choose the file that “${restored.name}” should be restored from.` : 'Add boards from a file, or put a board back to an exported copy.'}</p>
              <ImportPane
                boards={boards}
                targetId={view.boardId}
                onImport={onImport}
                onDone={() => onView((now) => (now?.pane === 'import' ? { topic: 'boards', pane: 'import' } : now))} // the next file is not for this board
                onOpenBoard={onOpenBoard}
                onCancel={() => go({ topic: 'boards', boardId: view.boardId })}
              />
            </>
          ) : (
            <>
              <h2>{topic.title}</h2>
              <p className="settings-about">{topic.about}</p>
              {view.topic === 'boards' && overview && <BoardsPane overview={overview} progress={progress} view={view} onView={onView} {...actions} />}
              {view.topic === 'keys' && overview && <KeysPane overview={overview} view={view} onView={onView} onSync={actions.onSync} />}
              {view.topic === 'updates' && <UpdatesPane />}
              {ENTRIES.filter((entry) => entry.topic === view.topic && (entry.setting || entry.keys || entry.pane || entry.run || entry.isFillIn || entry.isSavedText)).map((entry) => (entry.isFillIn
                ? <FillIn key={entry.name} {...fillIn} details={values.siteDetails === true} text={values.pageText === true} />
                : entry.isSavedText ? <SavedText key={entry.name} isOn={values.pageText === true} isReading={Boolean(fillIn.fill?.isRunning)} />
                : <Row key={entry.name} entry={entry}>{control(entry)}</Row>
              ))}
            </>
          )}
        </div>
        <button className="icon-btn settings-close" onClick={close} title="Close" aria-label="Close"><Icon name="close" /></button>
      </div>
    </Dialog>
  )
}

function Row({ entry, children }) {
  return (
    <div className={`settings-row${entry.hasPictures ? ' settings-row--tall' : ''}`}>
      <div>
        <b>{entry.name}</b>
        <small>{entry.about}</small>
      </div>
      {entry.keys && <span>{entry.keys.map((k) => <kbd key={k}>{k}</kbd>)}</span>}
      {children}
    </div>
  )
}
