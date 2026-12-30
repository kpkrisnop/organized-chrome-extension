/**
 * The text of a page, without its menus. Returns { text, hasPassword, isPart }. isPart: only a part could be found here.
 * Chrome sends this function into the page of a tab, so it can use nothing from outside itself.
 */
export function readText(url, page = document) {
  const MOST = 200_000
  const SKIP = 'SCRIPT STYLE NOSCRIPT TEMPLATE SVG IFRAME OBJECT CANVAS NAV FOOTER ASIDE SELECT DATALIST BUTTON INPUT TEXTAREA DIALOG'.split(' ')
  const SKIP_ROLES = ['navigation', 'banner', 'contentinfo', 'complementary', 'button', 'menu', 'menubar', 'dialog', 'alertdialog']
  const INLINE = 'A ABBR B BDI BDO CITE CODE DATA DEL DFN EM FONT I INS KBD LABEL MARK Q S SAMP SMALL SPAN STRONG SUB SUP TIME TT U VAR WBR SLOT'.split(' ')
  const isOpen = Boolean(page.defaultView) // a downloaded page is not drawn, so nothing of it is visible

  const lines = []
  let size = 0
  let line = ''
  const endLine = () => {
    const text = line.replace(/\s+/g, ' ').trim()
    if (text) { lines.push(text); size += text.length + 1 }
    line = ''
  }
  const isHidden = (element) => isOpen && element.checkVisibility?.() === false && getComputedStyle(element).display !== 'contents' && !element.closest('details')
  const walk = (node, isContent) => {
    if (size > MOST) return
    if (node.nodeType === 3) { line += node.data; return }
    if (node.nodeType !== 1) return
    const tag = node.tagName.toUpperCase()
    if (SKIP.includes(tag) || SKIP_ROLES.includes(node.getAttribute('role')) || (tag === 'HEADER' && !isContent) || isHidden(node)) return
    const isLine = !INLINE.includes(tag)
    if (isLine) endLine()
    const inside = isContent || tag === 'ARTICLE' || tag === 'MAIN'
    for (const child of node.shadowRoot?.childNodes ?? []) walk(child, inside)
    for (const child of node.childNodes) walk(child, inside)
    if (isLine) endLine()
  }

  const { hostname, pathname, searchParams } = new URL(url)
  if (/(^|\.)youtube\.com$/.test(hostname) && /^\/(watch|shorts\/|live\/)/.test(pathname)) {
    // The comments and the other videos are not about this one. Its description is only in a script, which can still be about the video before.
    const id = searchParams.get('v') ?? pathname.split('/')[2]
    const meta = (name) => page.querySelector(`meta[property="${name}"]`)?.getAttribute('content') ?? ''
    for (const { textContent } of page.querySelectorAll('script')) {
      const found = textContent.includes(`"videoId":"${id}"`) && /"shortDescription":"((?:[^"\\]|\\.)*)"/.exec(textContent)
      if (found) return { text: `${meta('og:title')}\n${JSON.parse(`"${found[1]}"`)}`.trim().slice(0, MOST), hasPassword: false, isPart: false }
    }
    return { text: isOpen ? '' : `${meta('og:title')}\n${meta('og:description')}`.trim(), hasPassword: false, isPart: true }
  }

  if (page.body) walk(page.body, false)
  endLine()
  return { text: lines.join('\n').slice(0, MOST), hasPassword: Boolean(page.querySelector('input[type="password"]')), isPart: false }
}
