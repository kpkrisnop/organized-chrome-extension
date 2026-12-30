/* What a page is, from its address, title and meta tags. Pure. */

const tidy = (text, most) => (typeof text === 'string' ? text.replace(/\s+/g, ' ').trim().slice(0, most).replace(/[\uD800-\uDBFF]$/, '') : '')
const hostOf = (url) => { try { return new URL(url).hostname.replace(/^www\./, '') } catch { return '' } }

/* Websites that put the number of new messages in front of the title. Elsewhere it can be the title: (500) Days of Summer. */
const COUNTS = /(^|\.)(facebook|messenger|instagram|youtube|linkedin|twitter|x|tiktok|reddit)\.com$/
export const withoutCount = (title, url) => {
  const plain = tidy(title, 200)
  return COUNTS.test(hostOf(url)) ? plain.replace(/^\(\d+\+?\) (?=.)/, '') : plain
}

/* A post on Facebook has its author where other pages have the title. */
const POST = /\/(posts|videos|reel|reels|share|permalink|photo|photos|watch|groups)([/.]|$)|\/story\.php/
export const authorOf = (meta, url) => {
  if (meta?.author) return meta.author
  return /(^|\.)facebook\.com$/.test(hostOf(url)) && POST.test(new URL(url).pathname) && meta?.description ? tidy(meta.title, 100) : ''
}

/** The start of a text, never in the middle of a word. Thai has no spaces between words. */
function firstWords(text, most = 70) {
  const plain = tidy(text)
  if (plain.length <= most) return plain
  let end = 0
  for (const { index, segment } of new Intl.Segmenter(undefined, { granularity: 'word' }).segment(plain.slice(0, most * 2))) {
    if (index + segment.length > most) break
    end = index + segment.length
  }
  return `${plain.slice(0, end || most).trim()}…`
}

/** The title to save. One that says only where the page is gets the author and the first words instead. */
export function titleOf(title, site, url) {
  const plain = withoutCount(title, url)
  const host = hostOf(url)
  const saysNothing = ['', site?.name, site?.author, host, host.split('.').at(-2), url].some((name) => name?.toLowerCase() === plain.toLowerCase())
  return saysNothing && site?.author && site.description ? `${site.author}: "${firstWords(site.description)}"` : plain
}

/* Why the text of a page is not there, or not all of it. */
export const WHY = {
  signIn: 'It needs a sign-in',
  refused: 'The website refused it',
  gone: 'The page is gone',
  moved: "It now opens the website's home page",
  failed: 'It could not be reached',
  private: 'It is on a private network',
  notPage: 'It is not a web page',
  noPage: 'No page opened in the tab. It may be a file',
  skipped: 'It may sign you out or change something',
  little: 'Almost no text was found on it',
  long: 'It is very long, so only its first part is saved',
  removed: 'You removed its text',
}
export const whyOf = (status) => ({ 401: 'signIn', 404: 'gone', 410: 'gone' }[status] ?? ([403, 429, 451, 503].includes(status) ? 'refused' : 'failed'))

const LITTLE = 120
const MOST = 200_000 // the limit of readText
/** What is stored of what readText found: { text }, { why }, or both for a page with almost no text. */
export function textRecord({ text, hasPassword, isPart, isCut }, title) {
  const isShort = text.length < 1500
  if (isShort && /just a moment|attention required|access denied|are you a (robot|human)|captcha|security (check|verification)/i.test(title)) return { why: 'refused' }
  if (isShort && (hasPassword || /^((log|sign) ?in|welcome back)\b/i.test(title?.trim()))) return { why: 'signIn' }
  if (!text) return { why: 'little' }
  if (text.length < LITTLE || isPart) return { text, why: 'little' }
  return isCut || text.length >= MOST ? { text, why: 'long' } : { text }
}

/** An address that can do something only by being opened, like ending a subscription, or that is a key itself. */
export function isRisky(url) {
  try {
    const { pathname, search, hash } = new URL(url)
    // Everywhere in a name, but a word like confirm only at its start: how-to-confirm-an-order is something to read.
    const always = /(^|[-_.])(log[-_]?out|sign[-_]?out|unsubscribe|opt[-_]?out|magic[-_]?link|reset[-_]?password)([-_.]|$)/i
    const alone = /^(confirm|confirmation|verify|verification|activate|activation|delete|invite|invitation)([-_.][a-z]+)?$/i
    if (pathname.split('/').some((part) => always.test(part) || alone.test(part))) return true
    return [...new URLSearchParams(search), ...new URLSearchParams(hash.replace(/^#[/!]?/, ''))].some(([name, value]) =>
      /(^|[-_.])(token|auth|secret|sig|signature|session|password|pwd|otp)$/i.test(name)
      || (/(^|[-_.])(code|key|ticket)$/i.test(name) && value.length > 9) // a short one is a product
      || always.test(value) || /^(confirm|verify|activate|delete)$/i.test(value))
  } catch { return true }
}

/** True when a page was asked for, and one to sign in came. */
export function isSignIn(asked, came) {
  const gate = /(^|[/.])(log[-_]?in|sign[-_]?in|accounts?|auth|authwall|sso|oauth2?|checkpoint|consent)([/.]|$)/i
  try {
    const [from, to] = [new URL(asked), new URL(came)]
    return from.href !== to.href && gate.test(to.hostname + to.pathname) && !gate.test(from.hostname + from.pathname)
  } catch { return false }
}

/** True when the page is gone and its website shows the start page instead. */
export function isMoved(asked, came) {
  try {
    const [from, to] = [new URL(asked), new URL(came)]
    return hostOf(asked) === hostOf(came) && to.pathname === '/' && !to.search && !/^#[/!]/.test(to.hash) && !/^\/((index|home|default)\b[^/]*)?$/i.test(from.pathname)
  } catch { return false }
}
