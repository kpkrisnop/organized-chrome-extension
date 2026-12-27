const PATHS = {
  sync: 'M16 9h5V4M3 20v-5h5M4 10a8 8 0 0113.7-3.4L21 9M20 14a8 8 0 01-13.7 3.4L3 15',
  sun: 'M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6L7 7M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4M16 12a4 4 0 11-8 0 4 4 0 018 0z',
  moon: 'M21 14A9 9 0 0110 3a9 9 0 1011 11z',
  settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 9a2 2 0 100-4 2 2 0 000 4zM9 19a2 2 0 100-4 2 2 0 000 4z',
  down: 'M6 9l6 6 6-6',
  check: 'M5 12l5 5 9-10',
  plus: 'M12 5v14M5 12h14',
  close: 'M6 6l12 12M18 6L6 18',
  edit: 'M4 20h4L19 9l-4-4L4 16z',
  link: 'M10 14a4 4 0 006 .4l3-3a4 4 0 00-5.7-5.7l-1.6 1.6M14 10a4 4 0 00-6-.4l-3 3a4 4 0 005.7 5.7l1.6-1.6',
  list: 'M4 5h16v5H4zM4 14h16v5H4z',
  sort: 'M4 7h8M4 12h6M4 17h4M17 5v14M14 16l3 3 3-3',
  dots: 'M5 12h.01M12 12h.01M19 12h.01',
  grip: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01',
  top: 'M5 4h14M12 20V8M7 13l5-5 5 5',
  bottom: 'M5 20h14M12 4v12M7 11l5 5 5-5',
  trash: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13',
  look: 'M4 5h16v14H4zM4 10h16M10 10v9',
  open: 'M14 4h6v6M20 4l-9 9M18 14v5H5V6h5',
  right: 'M9 5l7 7-7 7',
  left: 'M15 5l-7 7 7 7',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  move: 'M5 12h14M13 6l6 6-6 6',
  window: 'M4 5h16v14H4zM4 9h16M7 7h.01M10 7h.01',
  board: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  key: 'M8 15a4 4 0 114-4M11 12l9 9M17 18l2-2',
  keyboard: 'M3 7h18v10H3zM8 14h8M7 10h.01M11 10h.01M15 10h.01',
}

export default function Icon({ name, size = 16 }) {
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d={PATHS[name]} />
    </svg>
  )
}
