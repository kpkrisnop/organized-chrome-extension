/*
 * The text of saved pages, for the search. It stays on this computer: not in Notion, not in an export, not on a card.
 * One key for each address, so a link on two boards has one text, and moving it, an undo or a sync changes nothing.
 * { text, at }, { why, at } when it could not be read (see WHY in page.js), or both for a page with almost no text.
 */
import { pageKey } from './helpers'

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
const isMissing = (record) => !record || Boolean(record.why && !['removed', 'long'].includes(record.why))
export const lacksText = async (url) => isMissing((await loadTexts([url])).get(textKey(url)))
/** Those of these links that lack a text. */
export async function withoutText(links) {
  const texts = await loadTexts(links.map((link) => link.url))
  return links.filter((link) => isMissing(texts.get(textKey(link.url))))
}

/** A text is never replaced by a failure, and one the user removed only comes back when they ask (isAsked). Gives what is stored then. */
export async function saveText(url, record, { isAsked = false } = {}) {
  if (!record || !area()) return undefined
  const key = textKey(url)
  return navigator.locks.request(key, async () => {
    const old = (await area().get([key]))[key]
    if (old?.why === 'removed' && !isAsked) return old
    if (old?.text && (!record.text || (record.why && !old.why))) return old
    const next = { ...record, at: Date.now() }
    await area().set({ [key]: next })
    return next
  })
}

export const removeText = (url) => navigator.locks.request(textKey(url), () => area().set({ [textKey(url)]: { why: 'removed', at: Date.now() } }))

export async function clearTexts() {
  const keys = await allKeys()
  if (keys.length) await area().remove(keys)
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
