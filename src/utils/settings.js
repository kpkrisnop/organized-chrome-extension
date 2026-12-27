/* The settings of this computer. `organized_settings` holds only what was changed. */

export const LAYOUTS = ['compact', 'cards', 'list', 'icons']
export const SIZES = ['small', 'medium', 'large']
export const OPEN_IN = ['new', 'same']

const VALUES = {
  layout: LAYOUTS,
  size: SIZES,
  showNotes: [true, false],
  showPictures: [true, false],
  showTabs: [true, false],
  openIn: OPEN_IN,
  switchToOpenTab: [true, false],
  siteDetails: [true, false, null], // null: not asked yet
}

export const DEFAULTS = {
  layout: 'compact', size: 'medium', showNotes: true, showPictures: true, showTabs: true,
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
