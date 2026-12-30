/* The settings of this computer. `organized_settings` holds only what was changed. */

export const LAYOUTS = ['compact', 'cards', 'list', 'icons', 'gallery']
export const SIZES = ['small', 'medium', 'large']
/** How a layout or a size is called on screen. */
export const nameOf = (value) => value[0].toUpperCase() + value.slice(1)
export const OPEN_IN = ['new', 'same']
export const TABS_OF = ['all', 'window']
export const NEW_LINKS_AT = ['bottom', 'top']

const VALUES = {
  layout: LAYOUTS,
  size: SIZES,
  showNotes: [true, false],
  showPictures: [true, false],
  showTabs: [true, false],
  askBeforeOrder: [true, false],
  googleIcons: [true, false],
  tabsOf: TABS_OF,
  closeSavedTabs: [true, false],
  newLinksAt: NEW_LINKS_AT,
  openIn: OPEN_IN,
  switchToOpenTab: [true, false],
  siteDetails: [true, false, null], // null: not asked yet
  pageText: [true, false, null], // the same
  offerNote: [true, false],
  tabsNote: [true, false],
}

export const DEFAULTS = {
  layout: 'compact', size: 'medium', showNotes: true, showPictures: true, showTabs: true, askBeforeOrder: true, googleIcons: true, tabsOf: 'all',
  newLinksAt: 'bottom', closeSavedTabs: false,
  saveTo: null, // where the toolbar button saves: { boardId, listId, title }, or null for the place used last
  openIn: 'new', switchToOpenTab: true, siteDetails: null, pageText: null,
  offerNote: true, tabsNote: true, // false: that line in the top bar was closed, see topNote.js
  importedSince: [], // the boards imported after tabsNote was closed: { board, at }
}

/** What is missing, or was written by a version that knows other values, gets its default. */
export function withDefaults(stored) {
  const settings = { ...DEFAULTS, ...stored }
  for (const [name, values] of Object.entries(VALUES)) {
    if (!values.includes(settings[name])) settings[name] = DEFAULTS[name]
  }
  const imported = Array.isArray(settings.importedSince) ? settings.importedSince : []
  settings.importedSince = imported.filter((i) => typeof i?.board === 'string' && Number.isFinite(i.at))
  return settings
}
