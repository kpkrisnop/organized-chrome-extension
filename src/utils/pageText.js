/*
 * The text of saved pages, for the search. It stays on this computer: not in Notion, not in an export, not on a card.
 * One key for each address, so a link on two boards has one text, and moving it, an undo or a sync changes nothing.
 * { text, from, at }, with from 'tab' for one read in an open tab, { why, at } when it could not be read (see WHY in page.js), or both for a page with almost no text.
 * tried: when a tab last tried it and did not get to see the page.
 */
import { pageKey } from './helpers'
import { loadSettings } from './storage'

const PREFIX = 'organized_page:'
const DAY_MS = 86_400_000
export const textKey = (url) => PREFIX + pageKey(url)
export const isTextKey = (key) => key.startsWith(PREFIX)

const area = () => (typeof chrome === 'undefined' ? undefined : chrome.storage?.local)
const allKeys = async () => (area() ? (await (area().getKeys?.() ?? area().get(null).then(Object.keys))).filter(isTextKey) : [])

/** A Map from the key of an address to what is stored for it. */
export async function loadTexts(urls) {
  const keys = [...new Set(urls.map(textKey))]
  return new Map(area() && keys.length ? Object.entries(await area().get(keys)) : [])
}

/** A page can be read when there is nothing yet, or when it did not work before. Not when the user removed its text. */
export const lacksText = (record) => !record || Boolean(record.why && !['removed', 'long'].includes(record.why))
/** What a download could not read, a tab may. Not when a tab saw the page already, nor for a page that is gone or is no page. After a try that did not see it, not for a day. */
export const mayReadInTab = (record) => Boolean(record && record.from !== 'tab' && !(Math.abs(Date.now() - record.tried) < DAY_MS) && ['little', 'signIn', 'refused', 'failed', 'private'].includes(record.why))
/** Those of these links that lack a text. */
export async function withoutText(links) {
  const texts = await loadTexts(links.map((link) => link.url))
  return links.filter((link) => lacksText(texts.get(textKey(link.url))))
}

/**
 * Gives what is stored then. A text is never replaced by a failure, and one from a tab never by a download: that can be
 * what strangers see. One the user removed only comes back when they ask (isAsked). Nothing is saved while the setting is off.
 */
export async function saveText(url, record, { isAsked = false } = {}) {
  if (!record || !area()) return undefined
  const key = textKey(url)
  return navigator.locks.request(key, async () => {
    if ((await loadSettings()).pageText !== true) return undefined // here, because a page can take long to answer
    const old = (await area().get([key]))[key]
    if (old?.why === 'removed' && !isAsked) return old
    if (old?.text && (!record.text || (record.why && !old.why) || (old.from === 'tab' && !old.why && record.from !== 'tab'))) return old
    if (old?.from === 'tab' && !record.text && record.from !== 'tab') return old // what a tab could not read, a download cannot either
    if (old?.why === 'noPage' && !record.text && record.from !== 'tab' && !isAsked) return old // else each run would download that file again
    const next = { ...(old?.tried && !record.text && record.from !== 'tab' && { tried: old.tried }), ...record, at: Date.now() }
    await area().set({ [key]: next })
    return next
  })
}

/** A tab tried this page and did not see it. The reason stays, or is a better one. Gives what is stored then. */
export const saveTry = (url, why) => navigator.locks.request(textKey(url), async () => {
  const key = textKey(url)
  const old = (await area().get([key]))[key]
  if (!mayReadInTab(old) || (await loadSettings()).pageText !== true) return old
  const next = { ...old, ...(why && { why }), tried: Date.now() }
  await area().set({ [key]: next })
  return next
})

export const removeText = (url) => navigator.locks.request(textKey(url), () => area().set({ [textKey(url)]: { why: 'removed', at: Date.now() } }))

/** Removes every text. That the user removed one before stays known, so it is not read again. */
export async function clearTexts() {
  const keys = await allKeys()
  const all = keys.length ? await area().get(keys) : {}
  const gone = keys.filter((key) => all[key]?.why !== 'removed')
  if (gone.length) await area().remove(gone)
}

/** { pages, bytes } of the saved texts. */
export async function sizeOfTexts() {
  const keys = await allKeys()
  if (!keys.length) return { pages: 0, bytes: 0 }
  const [all, bytes] = await Promise.all([area().get(keys), area().getBytesInUse?.(keys) ?? 0])
  return { pages: Object.values(all).filter((record) => record.text).length, bytes }
}

/** Removes what belongs to no link any more. Not on the first day: its link can still be on the way, or come back. */
export async function sweepTexts(urls) {
  const used = new Set(urls.map(textKey))
  const left = (await allKeys()).filter((key) => !used.has(key))
  if (!left.length) return
  const old = Object.entries(await area().get(left)).filter(([, { at }]) => !(Date.now() - at < DAY_MS)).map(([key]) => key)
  if (old.length) await area().remove(old)
}
