const LISTS_KEY = 'organized_lists'
const THEME_KEY = 'organized_theme'

function isChromeExtension() {
  return typeof chrome !== 'undefined' && chrome.storage?.local
}

export async function loadLists() {
  if (!isChromeExtension()) return null
  return new Promise((resolve) => {
    chrome.storage.local.get([LISTS_KEY], (result) => {
      resolve(result[LISTS_KEY] ?? null)
    })
  })
}

export async function saveLists(lists) {
  if (!isChromeExtension()) return
  return new Promise((resolve) => {
    chrome.storage.local.set({ [LISTS_KEY]: lists }, resolve)
  })
}

export async function loadTheme() {
  if (!isChromeExtension()) return 'light'
  return new Promise((resolve) => {
    chrome.storage.local.get([THEME_KEY], (result) => {
      resolve(result[THEME_KEY] ?? 'light')
    })
  })
}

export async function saveTheme(theme) {
  if (!isChromeExtension()) return
  return new Promise((resolve) => {
    chrome.storage.local.set({ [THEME_KEY]: theme }, resolve)
  })
}
