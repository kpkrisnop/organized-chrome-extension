import { useEffect, useState } from 'react'
import { loadOverview, onStorageChange, touchesOverview } from '../utils/storage'
import BoardsPane from './BoardsPane'
import Dialog from './Dialog'
import KeysPane from './KeysPane'
import Icon from './Icon'

const COMMAND = /Mac/.test(navigator.platform) ? '⌘' : 'Ctrl'

const TOPICS = {
  boards: { title: 'Boards', icon: 'board', about: 'Boards live on this computer. Connect one to a Notion database if you want it synced.' },
  keys: { title: 'Notion keys', icon: 'key', about: 'API keys, kept apart from boards. Several boards can use one key.' },
  shortcuts: { title: 'Shortcuts', icon: 'keyboard', about: 'Work without the mouse.' },
}
const GROUPS = [['Boards and Notion', ['boards', 'keys']], ['This computer', ['shortcuts']]]

/* What the search finds. A setting is added here in the step that makes it work. */
const ENTRIES = [
  { topic: 'boards', name: 'Add, rename or delete a board', about: 'Boards live on this computer' },
  { topic: 'boards', name: 'Connect a board to Notion', about: 'Choose a key and a database, sync now, or disconnect' },
  { topic: 'boards', name: 'Import and export', about: 'Inside each board, as a JSON file' },
  { topic: 'keys', name: 'Add, rename, replace or remove an API key', about: 'Notion keys (tokens), kept in this browser' },
  { topic: 'shortcuts', name: 'Settings', about: 'Opens this window', keys: [COMMAND, ','] },
]

const matches = (query, entry) => {
  const text = `${TOPICS[entry.topic].title} ${entry.name} ${entry.about}`.toLowerCase()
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

/** view: { topic, boardId, keyId, isNew }: the topic, and what is unfolded in it. */
export default function Settings({ view, onView, onClose, boards, progress, ...actions }) {
  const [query, setQuery] = useState('')
  const overview = useOverview(boards)
  const topic = TOPICS[view.topic]

  function close() {
    document.activeElement?.blur() // a name that is being typed is saved, as with a click elsewhere
    onClose()
  }

  function go(next) {
    setQuery('')
    onView(next)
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

        <div className="settings-body" key={found ? 'found' : view.topic}>
          {found ? (
            <>
              <h2>Results</h2>
              {!found.length && <p className="settings-about">No setting matches.</p>}
              {found.map((entry) => (
                <Row key={entry.name} entry={entry}>
                  {!entry.keys && <button className="btn" onClick={() => go({ topic: entry.topic })}>Open {TOPICS[entry.topic].title}</button>}
                </Row>
              ))}
            </>
          ) : (
            <>
              <h2>{topic.title}</h2>
              <p className="settings-about">{topic.about}</p>
              {view.topic === 'boards' && overview && <BoardsPane overview={overview} progress={progress} view={view} onView={onView} {...actions} />}
              {view.topic === 'keys' && overview && <KeysPane overview={overview} view={view} onView={onView} onSync={actions.onSync} />}
              {view.topic === 'shortcuts' && ENTRIES.filter((entry) => entry.keys).map((entry) => <Row key={entry.name} entry={entry} />)}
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
    <div className="settings-row">
      <div>
        <b>{entry.name}</b>
        <small>{entry.about}</small>
      </div>
      {entry.keys && <span>{entry.keys.map((k) => <kbd key={k}>{k}</kbd>)}</span>}
      {children}
    </div>
  )
}
