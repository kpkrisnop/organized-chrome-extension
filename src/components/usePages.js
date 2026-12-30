import { useEffect, useState } from 'react'
import { getHost } from '../utils/helpers'
import { prepareSite } from '../utils/pageSearch'
import { loadTexts, textKey } from '../utils/pageText'

const AT_ONCE = 300 // addresses in one reading, so typing never waits for all of them
const WORK_MS = 12
const WAIT_MS = 500 // for more changes, while old links are being filled in
const pause = () => new Promise((resolve) => { setTimeout(resolve) })
const siteOf = (key) => getHost(`https://${key.slice(key.indexOf(':') + 1)}`) // a key has no https://

/** A Map from textKey to a page as searchPages wants it, or null while it loads or when isOn is false. Follows changes. */
export default function usePages(urls, isOn) {
  const [pages, setPages] = useState(null)
  const wanted = isOn ? [...new Set(urls)].join('\n') : ''

  useEffect(() => {
    if (!isOn) return setPages(null)
    let isCurrent = true
    let isLoaded = false
    let timer
    const all = wanted ? wanted.split('\n') : []
    const keys = new Set(all.map(textKey))
    const sites = new Map() // website: Map of key to record
    const ready = new Map()
    const waiting = new Set() // websites with something new
    const put = (key, record) => {
      const site = siteOf(key)
      if (!sites.has(site)) sites.set(site, new Map())
      if (record) sites.get(site).set(key, record)
      else { sites.get(site).delete(key); ready.delete(key) }
      waiting.add(site)
    }

    /** Only the websites that changed: what their pages share can be different now. */
    async function prepare() {
      let from = performance.now()
      for (const site of waiting) { // also those that come in meanwhile
        if (!isCurrent) return
        waiting.delete(site)
        const records = [...sites.get(site)]
        prepareSite(records.map(([, record]) => record)).forEach((page, i) => ready.set(records[i][0], page))
        if (performance.now() - from > WORK_MS) { await pause(); from = performance.now() }
      }
      isLoaded = true
      if (isCurrent) setPages(new Map(ready))
    }

    async function load() {
      const changed = new Set()
      early = changed
      for (let i = 0; i < all.length; i += AT_ONCE) {
        const some = await loadTexts(all.slice(i, i + AT_ONCE))
        if (!isCurrent) return
        for (const [key, record] of some) if (!changed.has(key)) put(key, record)
        await pause()
      }
      await prepare()
    }
    let early // keys that changed while everything loads: the change is the newer one
    const follow = (changes) => {
      for (const [key, { newValue }] of Object.entries(changes)) {
        if (!keys.has(key)) continue
        early?.add(key)
        put(key, newValue)
      }
      if (isLoaded && waiting.size) timer ??= setTimeout(() => { timer = undefined; prepare() }, WAIT_MS)
    }
    chrome.storage.local.onChanged.addListener(follow)
    load().catch(() => {}) // the search then goes on saying that the pages are not loaded
    return () => { isCurrent = false; clearTimeout(timer); chrome.storage.local.onChanged.removeListener(follow) }
  }, [wanted, isOn])
  return pages
}
