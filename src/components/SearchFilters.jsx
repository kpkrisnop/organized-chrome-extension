import { useRef } from 'react'
import Icon from './Icon'
import { isFiltering, NO_FILTERS } from '../utils/filters'

/** The row of filters in the search. boards: [{ board, lists }]. onChange gets what changed. onDone: back to the search field. */
export default function SearchFilters({ filters, isRegex, boards, sites, onChange, onRegex, onDone }) {
  const { list, site, from, to, starred } = filters
  const options = (lists) => lists.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)
  const look = (isOn) => `filter${isOn ? ' filter--on' : ''}`
  // After a click the next key belongs to the search field. With the keyboard the focus stays where it is.
  const isMouse = useRef(false)
  const done = () => { if (isMouse.current) onDone() }
  return (
    <div className="filters" id="palette-filters" role="group" aria-label="Filter links" onPointerDown={() => { isMouse.current = true }} onKeyDown={() => { isMouse.current = false }}>
      <div className={look(list)}>
        <select aria-label="Collection" value={list} onChange={(e) => { onChange({ list: e.target.value }); done() }}>
          <option value="">Any collection</option>
          {boards.length > 1
            ? boards.map(({ board, lists }) => <optgroup key={board.id} label={board.name}>{options(lists)}</optgroup>)
            : boards.map(({ lists }) => options(lists))}
        </select>
        <Icon name="down" size={12} />
      </div>
      <div className={look(site)}>
        <select aria-label="Website" value={site} onChange={(e) => { onChange({ site: e.target.value }); done() }}>
          <option value="">Any website</option>
          {sites.map((name) => <option key={name}>{name}</option>)}
        </select>
        <Icon name="down" size={12} />
      </div>
      {/* A click here and on Clear leaves the cursor in the search field. */}
      <label className={look(isRegex)} title="Search with a regular expression, for example ^[a-c]" onMouseDown={(e) => e.preventDefault()}>
        Regex <input type="checkbox" role="switch" className="switch" checked={isRegex} onChange={(e) => { onRegex(e.target.checked); done() }} />
      </label>
      {(isFiltering(filters) || isRegex) && (
        <button className="filters-clear" onMouseDown={(e) => e.preventDefault()} onClick={() => { onChange(NO_FILTERS); onRegex(false); onDone() }}>Clear</button>
      )}
      <span className="filters-break" />
      <div className={look(from || to)}>
        <label>Added from <input type="date" className={from && 'filter-day'} value={from} max={to || undefined} onChange={(e) => onChange({ from: e.target.value })} /></label>
        <label>to <input type="date" className={to && 'filter-day'} aria-label="Added to" value={to} min={from || undefined} onChange={(e) => onChange({ to: e.target.value })} /></label>
      </div>
      <button className={look(starred)} aria-pressed={starred} onMouseDown={(e) => e.preventDefault()} onClick={() => onChange({ starred: !starred })}>
        <Icon name="star" size={12} />
        Favourites
      </button>
    </div>
  )
}
