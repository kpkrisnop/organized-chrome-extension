/**
 * The text of a page, without its menus. Returns { text, hasPassword, isPart, href }. isPart: only a part could be found here.
 * Chrome sends this function into the page of a tab, so it can use nothing from outside itself.
 */
export function readText(url, page = document) {
  const MOST = 200_000
  const SKIP = 'SCRIPT STYLE NOSCRIPT TEMPLATE SVG IFRAME OBJECT CANVAS NAV FOOTER ASIDE SELECT DATALIST BUTTON INPUT TEXTAREA DIALOG'.split(' ')
  const SKIP_ROLES = ['navigation', 'contentinfo', 'complementary', 'button', 'menu', 'menubar', 'dialog', 'alertdialog']
  const POST = '[data-ad-rendering-role="story_message"], [data-ad-comet-preview="message"], [data-ad-preview="message"]' // Facebook can show a post in a dialog
  const INLINE = 'A ABBR B BDI BDO CITE CODE DATA DEL DFN EM FONT I INS KBD LABEL MARK Q S SAMP SMALL SPAN STRONG SUB SUP TIME TT U VAR WBR SLOT'.split(' ')
  const isOpen = Boolean(page.defaultView) // a downloaded page is not drawn, so nothing of it is visible

  const href = page.defaultView?.location.href

  // A website can have fields to sign in above something that everyone can read. An article that holds those fields is the page to sign in.
  let hasPost = Boolean(page.querySelector(POST))
  const PASSWORD = 'input[type="password"]'
  const POST_LENGTH = 120 // less is almost no text, see page.js

  const lines = []
  let size = 0
  let line = ''
  const endLine = () => {
    const text = line.replace(/\s+/g, ' ').trim()
    if (text) { lines.push(text); size += text.length + 1 }
    line = ''
  }
  // Not on screen, unless a click on the page shows it: a tab, a question with its answer.
  const isHidden = (element) => element.checkVisibility?.() === false && getComputedStyle(element).display !== 'contents'
  const opensByClick = (element) => element.tagName === 'DETAILS' || element.getAttribute('role') === 'tabpanel'
    || (element.id && page.querySelector(`[aria-controls~="${CSS.escape(element.id)}"]`))
  /** isContent: inside the article. isHead: in the header of the page, where only a heading counts. isShown: no longer look whether it is on screen. */
  const walk = (node, { isContent = false, isHead = false, isHeading = false, isShown = !isOpen } = {}) => {
    if (size > MOST) return
    if (node.nodeType === 3) { if (!isHead || isHeading) line += node.data; return }
    if (node.nodeType !== 1) return
    const tag = node.tagName.toUpperCase()
    const role = node.getAttribute('role')
    if (!(isHeading && (tag === 'BUTTON' || role === 'button')) && (SKIP.includes(tag) || (SKIP_ROLES.includes(role) && !(role === 'dialog' && node.querySelector(POST))))) return
    if (!isShown && (tag === 'DETAILS' || isHidden(node))) {
      if (!opensByClick(node)) return
      isShown = true
    }
    const isLine = !INLINE.includes(tag)
    if (isLine) endLine()
    const before = size
    const inside = {
      isContent: isContent || tag === 'ARTICLE' || tag === 'MAIN',
      isHead: isHead || (!isContent && (tag === 'HEADER' || role === 'banner')),
      isHeading: isHeading || /^H[1-6]$/.test(tag),
      isShown,
    }
    for (const child of node.shadowRoot?.childNodes ?? []) walk(child, inside)
    for (const child of node.childNodes) walk(child, inside)
    if (isLine) endLine()
    if ((tag === 'ARTICLE' || role === 'article') && size - before > POST_LENGTH && !node.querySelector(PASSWORD)) hasPost = true
  }

  const { hostname, pathname, searchParams } = new URL(url)
  if (/(^|\.)youtube\.com$/.test(hostname) && /^\/(watch|shorts\/|live\/)/.test(pathname)) {
    // The comments and the other videos are not about this one. Its description is only in a script, which can still be about the video before.
    const id = searchParams.get('v') ?? pathname.split('/')[2]
    const meta = (name) => page.querySelector(`meta[property="${name}"]`)?.getAttribute('content') ?? ''
    const start = `"videoDetails":{"videoId":"${id}"` // elsewhere the id can be that of the next video
    for (const { textContent } of page.querySelectorAll('script')) {
      const at = textContent.indexOf(start)
      const found = at >= 0 && /"shortDescription":"((?:[^"\\]|\\.)*)"/.exec(textContent.slice(at))
      if (found) return { text: `${meta('og:title')}\n${JSON.parse(`"${found[1]}"`)}`.trim().slice(0, MOST), hasPassword: false, isPart: false, href }
    }
    return { text: isOpen ? '' : `${meta('og:title')}\n${meta('og:description')}`.trim(), hasPassword: false, isPart: true, href }
  }

  if (page.body) walk(page.body)
  endLine()
  return { text: lines.join('\n').slice(0, MOST), hasPassword: Boolean(page.querySelector(PASSWORD)) && !hasPost, isPart: false, href }
}
