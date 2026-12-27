const address = (url) => { try { return new URL(url).href } catch { return url } }

/** The open tab that shows this address. One in the window you are in comes first. */
export function findOpenTab(tabs, url, windowId) {
  const same = tabs.filter((t) => t.url && address(t.url) === address(url))
  return same.find((t) => t.windowId === windowId) ?? same[0] ?? null
}

/** settings: { openIn, switchToOpenTab } */
export async function openLink(url, { openIn, switchToOpenTab }) {
  if (typeof chrome === 'undefined' || !chrome.tabs) {
    window.open(url, openIn === 'same' ? '_self' : '_blank')
    return
  }
  if (switchToOpenTab) {
    const [tabs, here] = await Promise.all([chrome.tabs.query({}), chrome.windows.getCurrent()])
    const open = findOpenTab(tabs, url, here.id)
    if (open) {
      try {
        await chrome.tabs.update(open.id, { active: true })
        if (open.windowId !== here.id) await chrome.windows.update(open.windowId, { focused: true })
        return
      } catch { /* it was closed just now: open the link after all */ }
    }
  }
  if (openIn === 'same') await chrome.tabs.update({ url })
  else await chrome.tabs.create({ url })
}
