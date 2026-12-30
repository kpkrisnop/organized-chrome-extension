/* The name, description, picture, author and date of a website, from its meta tags. All of it is text from strangers. */
import { cleanSite, usesHttp } from './helpers'
import { authorOf, isSignIn, titleOf, withoutCount } from './page'
import { findOpenTab } from './tabs'

export const ALL_SITES = { origins: ['https://*/*', 'http://*/*'] }
const MAX_BYTES = 1024 * 1024
const MAX_MS = 10_000

const hasPermissions = () => typeof chrome !== 'undefined' && !!chrome.permissions
export const canReadSites = async () => hasPermissions() && chrome.permissions.contains(ALL_SITES)
/** Chrome only asks right after a click, so nothing may be awaited before this. */
export const askToReadSites = async () => hasPermissions() && chrome.permissions.request(ALL_SITES)
export const stopReadingSites = async () => { if (hasPermissions()) await chrome.permissions.remove(ALL_SITES) }

/** Calls back when the permission is given or taken away, here or on Chrome's own page. */
export function onSitePermission(callback) {
  if (!hasPermissions()) return () => {}
  const check = () => canReadSites().then(callback)
  chrome.permissions.onAdded.addListener(check)
  chrome.permissions.onRemoved.addListener(check)
  return () => {
    chrome.permissions.onAdded.removeListener(check)
    chrome.permissions.onRemoved.removeListener(check)
  }
}

/* Chrome sends this function into the page of a tab, so it can use nothing from outside itself. */
export function readMeta(page = document) {
  const content = (...names) => {
    for (const name of names) {
      const value = page.querySelector(`meta[property="${name}"], meta[name="${name}"]`)?.getAttribute('content')?.trim()
      if (value) return value
    }
    return ''
  }
  const item = (selector) => { const found = page.querySelector(selector); return (found?.getAttribute('content') ?? found?.textContent ?? '').trim() }
  // What search engines read: one object, several, or a graph of them.
  const facts = []
  for (const script of page.querySelectorAll('script[type="application/ld+json"]')) {
    try { facts.push(...[JSON.parse(script.textContent)].flat().flatMap((fact) => [fact, ...[fact?.['@graph'] ?? []].flat()])) } catch { /* not valid */ }
  }
  const dated = facts.find((fact) => fact?.datePublished)
  const writer = [(dated ?? facts.find((fact) => fact?.author))?.author].flat()[0]
  const isName = (text) => typeof text === 'string' && text && !/^https?:/i.test(text)
  return {
    title: content('og:title') || page.title,
    author: [content('author', 'article:author', 'parsely-author'), item('[itemprop="author"] [itemprop="name"]'), writer?.name ?? writer].find(isName) ?? '',
    published: content('article:published_time', 'datePublished', 'parsely-pub-date') || item('meta[itemprop="datePublished"]') || dated?.datePublished || '',
    name: content('og:site_name', 'application-name'),
    description: content('og:description', 'description', 'twitter:description'),
    image: content('og:image', 'og:image:url', 'twitter:image'),
  }
}

const detailsOf = (meta, url) => cleanSite({ ...meta, author: authorOf(meta, url) }, url)

/**
 * { site, title } of the page that is open in a tab, or undefined. Where you are signed in, a page can say less about itself
 * than to a stranger. mayDownload: then ask as a stranger too.
 */
export async function pageOfTab(tab, mayDownload) {
  if (tab.discarded) return undefined // Chrome put it to sleep, and the script would wait until someone opens it
  const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: readMeta })
  let site = detailsOf(result, tab.url)
  if (mayDownload && usesHttp(tab.url) && !site?.description && !site?.image && (await canReadSites())) {
    const page = await pageOfLink(tab.url).catch(() => undefined)
    if (page?.site) site = { ...page.site, ...site }
  }
  return { site, title: titleOf(tab.title, site, tab.url) }
}

/** The first part of a response as text, in the encoding the page says it has. Many Thai pages are not UTF-8. */
async function readText(response) {
  const reader = response.body.getReader()
  const chunks = []
  let size = 0
  while (size < MAX_BYTES) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value)
    size += value.length
  }
  reader.cancel().catch(() => {})
  const bytes = new Uint8Array(await new Blob(chunks).arrayBuffer()).subarray(0, MAX_BYTES)
  const start = new TextDecoder('latin1').decode(bytes.subarray(0, 2048))
  const charset = /charset=["']?([\w-]+)/i.exec(response.headers.get('content-type') ?? '')?.[1]
    ?? /<meta[^>]+charset=["']?([\w-]+)/i.exec(start)?.[1]
  let decoder
  try { decoder = new TextDecoder(charset ?? 'utf-8') } catch { decoder = new TextDecoder() }
  return decoder.decode(bytes)
}

const hostOf = (url) => new URL(url).hostname.replace(/^www\./, '')

/** The title of the tab that shows this page. It needs no permission for the website. */
export async function titleOfOpenTab(url) {
  if (typeof chrome === 'undefined' || !chrome.tabs) return ''
  const tab = findOpenTab(await chrome.tabs.query({}), url)
  return tab?.status === 'complete' ? withoutCount(tab.title, url) : ''
}

async function pageOfLink(url) {
  const response = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(MAX_MS) })
  if (!response.ok || !/html/i.test(response.headers.get('content-type') ?? '') || isSignIn(url, response.url)) return undefined
  const page = new DOMParser().parseFromString(await readText(response), 'text/html') // runs no scripts and loads nothing
  const meta = readMeta(page)
  const site = detailsOf(meta, response.url)
  // Sent on to another website, it is often a page to sign in.
  return { site, title: hostOf(response.url) === hostOf(url) ? titleOf(meta.title, site, response.url) : '' }
}

const known = new Map() // address: promise, so the dialog and the save after it read a page once

/** The details of a link, or undefined. */
export const loadSite = async (url) => (await loadPage(url))?.site

/** { site, title } of a link, or undefined. Never fails: without them a link is just as good. */
export function loadPage(url) {
  if (!usesHttp(url)) return Promise.resolve(undefined)
  if (!known.has(url)) {
    known.set(url, (async () => {
      if (!(await canReadSites())) return undefined
      const tab = findOpenTab(await chrome.tabs.query({}), url)
      const open = tab && (await pageOfTab(tab, true).catch(() => undefined))
      return open?.site ? open : await pageOfLink(url)
    })().catch(() => undefined).then((page) => {
      if (!page?.site) known.delete(url) // the next time it may work
      return page
    }))
  }
  return known.get(url)
}
