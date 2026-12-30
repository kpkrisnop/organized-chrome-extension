/* The name, description, picture, author and date of a website, from its meta tags. All of it is text from strangers. */
import { cleanSite, isInternal, usesHttp } from './helpers'
import { authorOf, isMoved, isRisky, isSignIn, textRecord, titleOf, whyOf, withoutCount } from './page'
import { readText } from './readText'
import { findOpenTab } from './tabs'

export const ALL_SITES = { origins: ['https://*/*', 'http://*/*'] }
const MAX_BYTES = 4 * 1024 * 1024
const MAX_MS = 10_000
const TAB_MS = 8_000 // a tab that never finishes loading does not answer
const KNOWN_MS = 60_000 // how long a page with its text is remembered
export const READ_BEFORE_CLOSE_MS = 3_000 // for tabs that are closed after the save
const OPENS_WITHIN_MS = 60_000
const DRAWN_AFTER_MS = 2_500 // many pages are only filled in after they have loaded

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
    href: page.defaultView?.location.href,
    title: content('og:title') || page.title,
    author: [content('author', 'article:author', 'parsely-author'), item('[itemprop="author"] [itemprop="name"]'), writer?.name ?? writer].find(isName) ?? '',
    published: content('article:published_time', 'datePublished', 'parsely-pub-date') || item('meta[itemprop="datePublished"]') || dated?.datePublished || '',
    name: content('og:site_name', 'application-name'),
    description: content('og:description', 'description', 'twitter:description'),
    image: content('og:image', 'og:image:url', 'twitter:image'),
  }
}

const detailsOf = (meta, url) => cleanSite({ ...meta, author: authorOf(meta, url) }, url)
const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms) })
const withoutHash = (url) => url.replace(/#.*$/, '')
/** What a function finds in a tab. Fails when the tab does not answer, or shows another page by now. */
async function run(tab, func, args = []) {
  const [answer] = (await Promise.race([chrome.scripting.executeScript({ target: { tabId: tab.id }, func, args }), wait(TAB_MS)])) ?? []
  if (!answer?.result || withoutHash(answer.result.href) !== withoutHash(tab.url)) throw new Error('This tab does not show that page')
  return answer.result
}

/**
 * { site, title, plainTitle, text, hasPassword } of the page that is open in a tab, or undefined. wantsText: also its text, as textRecord gives it.
 * Where you are signed in, a page can say less about itself than to a stranger. mayDownload: then ask as a stranger too.
 */
export async function pageOfTab(tab, { mayDownload = false, wantsText = false } = {}) {
  if (tab.discarded) return undefined // Chrome put it to sleep, and the script would wait until someone opens it
  let site = detailsOf(await run(tab, readMeta), tab.url)
  const read = wantsText ? await run(tab, readText, [tab.url]) : undefined
  let text = read && { ...textRecord(read, tab.title), from: 'tab' }
  const isPoor = (!site?.description && !site?.image) || (text && (!text.text || text.why))
  if (mayDownload && usesHttp(tab.url) && isPoor && (await canReadSites())) {
    const page = await pageOfLink(tab.url, wantsText)
    if (page.site) site = { ...page.site, ...site }
    if (page.text?.text && (!text?.text || (text.why && !page.text.why))) text = page.text // never instead of all that you can see
  }
  return { site, title: titleOf(tab.title, site, tab.url), plainTitle: withoutCount(tab.title, tab.url), text, hasPassword: Boolean(read?.hasPassword) }
}

/** The first part of a response as text, in the encoding the page says it has. Many Thai pages are not UTF-8. */
async function readBody(response) { // { source, isCut }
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
  return { source: decoder.decode(bytes), isCut: size >= MAX_BYTES }
}

const hostOf = (url) => new URL(url).hostname.replace(/^www\./, '')

/** The title of the tab that shows this page. It needs no permission for the website. */
export async function titleOfOpenTab(url) {
  if (typeof chrome === 'undefined' || !chrome.tabs) return ''
  const tab = findOpenTab(await chrome.tabs.query({}), url)
  return tab?.status === 'complete' ? withoutCount(tab.title, url) : ''
}

/** { site, plainTitle, text } by download, as someone who is not signed in. Never fails: what is missing has a reason in text.why. */
async function pageOfLink(url, wantsText) {
  const nothing = (why) => ({ plainTitle: '', text: wantsText ? { why } : undefined })
  if (isRisky(url)) return nothing('skipped')
  try {
    const response = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(MAX_MS) })
    const type = response.headers.get('content-type') ?? ''
    const isHtml = /html/i.test(type)
    const why = !response.ok ? whyOf(response.status) : isSignIn(url, response.url) ? 'signIn' : isMoved(url, response.url) ? 'moved' : !isHtml && !/^text\/(plain|markdown)/i.test(type) ? 'notPage' : ''
    if (why) {
      response.body?.cancel().catch(() => {})
      return nothing(why)
    }
    const { source, isCut } = await readBody(response)
    if (!isHtml) return { plainTitle: '', text: wantsText ? textRecord({ text: source.trim().slice(0, 200_000), isCut }, '') : undefined }
    const page = new DOMParser().parseFromString(source, 'text/html') // runs no scripts and loads nothing
    const meta = readMeta(page)
    const site = detailsOf(meta, response.url)
    return {
      site,
      // Sent on to another website, it is often a page to sign in.
      plainTitle: hostOf(response.url) === hostOf(url) ? withoutCount(meta.title, response.url) : '',
      text: wantsText ? textRecord({ ...readText(response.url, page), isCut }, page.title) : undefined,
    }
  } catch {
    return nothing(isInternal(hostOf(url)) ? 'private' : 'failed')
  }
}

const known = new Map() // address: promise, so the dialog and the save after it read a page once

/** { site, plainTitle, text } of a link, or undefined. Never fails: without them a link is just as good. isFresh: read it again. */
export function loadPage(url, { wantsText = false, isFresh = false } = {}) {
  if (!usesHttp(url)) return Promise.resolve(undefined)
  const key = `${wantsText} ${url}`
  if (isFresh) known.delete(key)
  if (!known.has(key)) {
    known.set(key, (async () => {
      if (!(await canReadSites())) return undefined
      const tab = findOpenTab(await chrome.tabs.query({}), url)
      const open = tab && (await pageOfTab(tab, { mayDownload: true, wantsText }).catch(() => undefined))
      return open?.site || open?.text?.text ? open : await pageOfLink(url, wantsText)
    })().catch(() => undefined).then((page) => {
      if (!page?.site) known.delete(key) // the next time it may work
      else if (wantsText) setTimeout(() => known.delete(key), KNOWN_MS) // a text is long
      return page
    }))
  }
  return known.get(key)
}

/** Waits until a tab has loaded. Gives the tab, or undefined when it was closed or took too long. */
function loaded(tabId, within) {
  return new Promise((resolve) => {
    const done = (tab) => {
      clearTimeout(timer)
      chrome.tabs.onUpdated.removeListener(onUpdated)
      chrome.tabs.onRemoved.removeListener(onRemoved)
      resolve(tab)
    }
    const onUpdated = (id, { status }, tab) => { if (id === tabId && status === 'complete') done(tab) }
    const onRemoved = (id) => { if (id === tabId) done(undefined) }
    const timer = setTimeout(done, within)
    chrome.tabs.onUpdated.addListener(onUpdated)
    chrome.tabs.onRemoved.addListener(onRemoved)
    chrome.tabs.get(tabId).then((tab) => { if (tab.status === 'complete' && usesHttp(tab.url)) done(tab) }, () => done(undefined))
  })
}

/** The text of a link from the tab it was just opened in, or undefined when the page was not seen there. hasText: there is a good text already, and a page with a password field is not worth it, however long. */
export async function textOfOpened({ id }, url, { within = OPENS_WITHIN_MS, hasText = false } = {}) {
  if (!(await canReadSites())) return undefined
  const before = await loaded(id, within)
  if (!before || !usesHttp(before.url)) return undefined
  await wait(DRAWN_AFTER_MS)
  const now = await chrome.tabs.get(id)
  if (now.url !== before.url || now.status !== 'complete') return undefined
  if (isSignIn(url, now.url)) return { why: 'signIn' }
  if (isMoved(url, now.url)) return { why: 'moved' }
  const page = await pageOfTab(now, { wantsText: true })
  return hasText && page?.hasPassword ? undefined : page?.text
}
