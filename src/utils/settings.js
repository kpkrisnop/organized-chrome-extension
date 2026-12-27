/* The settings of this computer. `organized_settings` holds only what was changed. */

export const LAYOUTS = ['compact', 'cards', 'list', 'icons']
export const SIZES = ['small', 'medium', 'large']
export const OPEN_IN = ['new', 'same']

const VALUES = {
  layout: LAYOUTS,
  size: SIZES,
  showTabs: [true, false],
  openIn: OPEN_IN,
  switchToOpenTab: [true, false],
}

export const DEFAULTS = { layout: 'compact', size: 'medium', showTabs: true, openIn: 'new', switchToOpenTab: true }

/** What is missing, or was written by a version that knows other values, gets its default. */
export function withDefaults(stored) {
  const settings = { ...DEFAULTS, ...stored }
  for (const [name, values] of Object.entries(VALUES)) {
    if (!values.includes(settings[name])) settings[name] = DEFAULTS[name]
  }
  return settings
}
