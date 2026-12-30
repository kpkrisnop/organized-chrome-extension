/* What GitHub says about the versions of Tabonize. Everything but fetchReleases is pure. What comes from there is shown as text and links, never as HTML. */

export const REPO = 'https://github.com/kpkrisnop/tabonize'
const API = 'https://api.github.com/repos/kpkrisnop/tabonize/releases?per_page=20'

const numbers = (version) => version.replace(/^v/, '').split('.').map((part) => parseInt(part, 10) || 0)

/** Is version a newer than version b? '2.10.0' is newer than '2.9.1'. */
export function isNewer(a, b) {
  const [x, y] = [numbers(a), numbers(b)]
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0)
  }
  return false
}

/** The published versions, newest first: [{ version, at, notes, zip }]. zip is null when the release has none. */
export function readReleases(answer) {
  if (!Array.isArray(answer)) return []
  return answer
    .filter((release) => release && !release.draft && !release.prerelease && /^v?\d+(\.\d+)*$/.test(release.tag_name))
    .map((release) => {
      const urls = (Array.isArray(release.assets) ? release.assets : []).map((asset) => String(asset?.browser_download_url))
      return {
        version: release.tag_name.replace(/^v/, ''),
        at: release.published_at,
        notes: readNotes(String(release.body ?? '')),
        zip: urls.find((url) => url.startsWith(`${REPO}/releases/download/`) && url.endsWith('.zip')) ?? null,
      }
    })
    .sort((a, b) => (isNewer(a.version, b.version) ? -1 : isNewer(b.version, a.version) ? 1 : 0))
}

/** The Markdown of a release as lines: [{ isItem, parts: [{ text, isBold, isCode, href }] }]. How to install and update is left out: the page has its own steps. */
export function readNotes(body) {
  const lines = []
  for (const raw of body.split(/\r?\n/)) {
    const line = raw.trim()
    if (/^(#+\s*|\*\*)(Install|Updating)\b/i.test(line)) break
    if (!line) continue
    const heading = /^#+\s+(.*)$/.exec(line)
    const item = /^(?:[-*]|\d+\.)\s+(.*)$/.exec(line)
    lines.push(heading ? { isItem: false, parts: [{ text: heading[1], isBold: true }] } : { isItem: Boolean(item), parts: readParts(item ? item[1] : line) })
  }
  return lines
}

function readParts(line) {
  const parts = []
  let from = 0
  for (const found of line.matchAll(/\*\*(.+?)\*\*|`([^`]+)`|\[([^\]]+)\]\(([^)\s]+)\)/g)) {
    if (found.index > from) parts.push({ text: line.slice(from, found.index) })
    const [all, bold, code, label, href] = found
    if (bold) parts.push({ text: bold, isBold: true })
    else if (code) parts.push({ text: code, isCode: true })
    else parts.push(href.startsWith('https://') ? { text: label, href } : { text: label })
    from = found.index + all.length
  }
  if (from < line.length) parts.push({ text: line.slice(from) })
  return parts
}

/** Asks GitHub. Nothing about this browser or its boards is sent. */
export async function fetchReleases() {
  let response
  try {
    response = await fetch(API, { cache: 'no-cache', credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(15000) })
  } catch {
    throw new Error('GitHub did not answer. Check your internet connection and try again.')
  }
  if (response.status === 403 || response.status === 429) throw new Error('GitHub allows only a few checks an hour from one network. Try again later.')
  if (!response.ok) throw new Error(`GitHub answered with error ${response.status}. Try again later.`)
  const releases = readReleases(await response.json().catch(() => null))
  if (!releases.length) throw new Error('GitHub sent no list of versions. Try again later.')
  return releases
}
