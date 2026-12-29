/* The settings of this computer. `organized_settings` holds only what was changed. */

export const LAYOUTS = ['compact', 'cards', 'list', 'icons', 'gallery']
export const SIZES = ['small', 'medium', 'large']
/** How a layout or a size is called on screen. */
export const nameOf = (value) => value[0].toUpperCase() + value.slice(1)
export const OPEN_IN = ['new', 'same']

const VALUES = {
  layout: LAYOUTS,
  size: SIZES,
  showNotes: [true, false],
  showPictures: [true, false],
  showTabs: [true, false],
  askBeforeOrder: [true, false],
  openIn: OPEN_IN,
  switchToOpenTab: [true, false],
  siteDetails: [true, false, null], // null: not asked yet
}

export const DEFAULTS = {
  layout: 'compact', size: 'medium', showNotes: true, showPictures: true, showTabs: true, askBeforeOrder: true,
  openIn: 'new', switchToOpenTab: true, siteDetails: null,
}

/** What is missing, or was written by a version that knows other values, gets its default. */
export function withDefaults(stored) {
  const settings = { ...DEFAULTS, ...stored }
  for (const [name, values] of Object.entries(VALUES)) {
    if (!values.includes(settings[name])) settings[name] = DEFAULTS[name]
  }
  return settings
}
