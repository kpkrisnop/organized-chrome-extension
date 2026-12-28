/* A small drawing of each card layout: [x, y, width, height] on a field of 100 by 46. */
const grid = (count, columns, width, height, stepX, stepY) =>
  Array.from({ length: count }, (_, i) => [(i % columns) * stepX + 1, Math.floor(i / columns) * stepY + 2, width, height])
const PICTURES = {
  compact: grid(9, 3, 30, 10, 34, 15),
  cards: grid(4, 2, 47, 19, 51, 23),
  list: grid(5, 1, 98, 5, 0, 9),
  gallery: grid(3, 3, 30, 27, 34, 0).flatMap(([x, y, width, height]) => [[x, y, width, height], [x, y + height + 4, width, 5]]),
  icons: grid(10, 5, 14, 14, 20, 22),
}

function Picture({ layout }) {
  return (
    <svg viewBox="0 0 100 46" fill="currentColor" aria-hidden="true">
      {PICTURES[layout].map(([x, y, width, height]) => <rect key={`${x} ${y}`} x={x} y={y} width={width} height={height} rx="2" />)}
    </svg>
  )
}

/** The switch or the choices of one setting. entry: { setting, name, options, hasPictures }, options: [[value, label]] */
export default function SettingControl({ entry, value, onChange }) {
  if (!entry.options) {
    return (
      <input
        type="checkbox"
        role="switch"
        className="switch"
        aria-label={entry.name}
        checked={Boolean(value)}
        onChange={(e) => onChange(entry.setting, e.target.checked)}
      />
    )
  }
  return (
    <div className={entry.hasPictures ? 'choice choice--pictures' : 'choice'} role="radiogroup" aria-label={entry.name}>
      {entry.options.map(([option, label]) => (
        <label key={option}>
          <input type="radio" name={entry.setting} checked={option === value} onChange={() => onChange(entry.setting, option)} />
          {entry.hasPictures && <Picture layout={option} />}
          <span>{label}</span>
        </label>
      ))}
    </div>
  )
}
