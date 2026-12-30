import { useEffect, useState } from 'react'
import { loadLinks, mayOpenInTab } from '../utils/fillIn'
import { isTextKey, loadTexts, mayReadInTab, textKey } from '../utils/pageText'
import { onStorageChange } from '../utils/storage'

const NONE = { links: 0, forTabs: [] }
const WAIT_MS = 500 // after the board is shown, and for more changes
const AT_ONCE = 50 // texts can be long, and nobody waits for this
const idle = () => new Promise((resolve) => { requestIdleCallback(resolve, { timeout: 1000 }) })

/**
 * What the top bar says about the links on all boards: how many there are, and those that only a tab can read (forTabs). Each text is read once; after that, the changes say enough.
 */
export default function useLinkCounts(isOn, readsTexts) {
  const [counts, setCounts] = useState(NONE)
  useEffect(() => {
    if (!isOn) return setCounts(NONE)
    const forTab = new Map() // text key: whether a tab may read it
    let run = 0
    let timer

    async function count() {
      const mine = ++run
      const links = await loadLinks()
      const open = readsTexts ? links.filter((link) => mayOpenInTab(link.url)) : []
      const unknown = [...new Set(open.map((link) => link.url))].filter((url) => !forTab.has(textKey(url)))
      for (let i = 0; i < unknown.length; i += AT_ONCE) {
        await idle()
        if (mine !== run) return
        const some = unknown.slice(i, i + AT_ONCE)
        const texts = await loadTexts(some)
        for (const key of some.map(textKey)) if (!forTab.has(key)) forTab.set(key, mayReadInTab(texts.get(key))) // a change meanwhile is newer
      }
      if (mine !== run) return
      setCounts({ links: links.length, forTabs: open.filter((link) => forTab.get(textKey(link.url))) })
    }
    const countSoon = () => {
      clearTimeout(timer)
      timer = setTimeout(() => { count().catch(() => {}) }, WAIT_MS) // without a count there is no line
    }
    const stopFollowing = onStorageChange((changes) => {
      const keys = Object.keys(changes)
      const texts = readsTexts ? keys.filter(isTextKey) : []
      for (const key of texts) forTab.set(key, mayReadInTab(changes[key].newValue))
      if (texts.length || keys.some((key) => /^organized_(lists(:|$)|boards$)/.test(key))) countSoon()
    })
    countSoon()
    return () => { run = NaN; clearTimeout(timer); stopFollowing() }
  }, [isOn, readsTexts])
  return counts
}
