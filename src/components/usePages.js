import { useEffect, useState } from 'react'
import { getHost } from '../utils/helpers'
import { prepareSite } from '../utils/pageSearch'
import { isTextKey, loadTexts } from '../utils/pageText'

const AT_ONCE = 300 // addresses in one reading, so typing never waits for all of them
const WORK_MS = 12
const WAIT_MS = 500 // for more changes, while old links are being filled in
const pause = (ms = 0) => new Promise((resolve) => { setTimeout(resolve, ms) })

/** A Map from textKey to a page as searchPages wants it, or null while it loads or when isOn is false. Follows changes. */
export default function usePages(urls, isOn) {
  const [pages, setPages] = useState(null)
  const wanted = isOn ? [...new Set(urls)].join('\n') : ''

  useEffect(() => {
    if (!isOn) return setPages(null)
    let isCurrent = true
    let run = 0
    const all = wanted ? wanted.split('\n') : []

    async function load(wait) {
      const mine = ++run
      const isOld = () => !isCurrent || mine !== run
      await pause(wait)
      const sites = new Map()
      for (let i = 0; i < all.length; i += AT_ONCE) {
        if (isOld()) return
        const part = all.slice(i, i + AT_ONCE)
        for (const [key, record] of await loadTexts(part)) {
          const host = getHost(`https://${key.slice(key.indexOf(':') + 1)}`) // a key has no https://
          if (!sites.has(host)) sites.set(host, [])
          sites.get(host).push([key, record])
        }
        await pause()
      }
      const ready = new Map()
      let from = performance.now()
      for (const site of sites.values()) {
        if (isOld()) return
        prepareSite(site.map(([, record]) => record)).forEach((page, i) => ready.set(site[i][0], page))
        if (performance.now() - from > WORK_MS) { await pause(); from = performance.now() }
      }
      if (!isOld()) setPages(ready)
    }
    load().catch(() => {}) // the search then goes on saying that the pages are not loaded
    const follow = (changes) => { if (Object.keys(changes).some(isTextKey)) load(WAIT_MS).catch(() => {}) }
    chrome.storage.local.onChanged.addListener(follow)
    return () => { isCurrent = false; chrome.storage.local.onChanged.removeListener(follow) }
  }, [wanted, isOn])
  return pages
}
