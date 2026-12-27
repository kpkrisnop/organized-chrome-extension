/*
 * Backs the board up to a file in a private GitHub repo.
 *
 * No git involved — an extension has no filesystem or shell. This is the
 * GitHub Contents API over fetch(); GitHub builds the commit server-side.
 *
 * ponytail: no service worker, no chrome.alarms. The New Tab page is the only
 * thing that can modify the board, so a push triggered by the page cannot miss
 * a change. See docs/adr/0001-no-background-worker.md before adding an alarm.
 */

const API = 'https://api.github.com'
const HOUR_MS = 60 * 60 * 1000
const STALE_MS = 3 * 24 * HOUR_MS

export const DEFAULT_BACKUP = {
  enabled: false,
  repo: '', // "owner/name"
  path: 'organized.json',
  token: '',
  lastRun: 0, // last success
  lastAttempt: 0, // last try, success or not — backs off retries after a failure
  lastError: '',
}

/* btoa() is latin1-only and String.fromCharCode(...bytes) blows the argument
 * limit on a board this size, so encode UTF-8 by hand in 32k chunks. */
export function encodeBase64(str) {
  const bytes = new TextEncoder().encode(str)
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  }
  return btoa(binary)
}

/* No time-based throttle on the success path: pushes are already debounced by
 * the caller, and an unchanged board is skipped without a commit. The only
 * throttle is a back-off after a failure, so a dead token doesn't retry on
 * every keystroke-debounce for the rest of the day. */
export function shouldRun(config, now = Date.now()) {
  if (!config?.enabled || !config.token || !config.repo) return false
  if (config.lastError && config.lastAttempt && now - config.lastAttempt < HOUR_MS) return false
  return true
}

/* Drives the navbar warning. Backups fail silently by nature — expired token,
 * revoked access, deleted repo all look identical from here — so this watches
 * the outcome (did a push land recently?) rather than trying to name the cause. */
export function isStale(config, now = Date.now()) {
  if (!config?.enabled) return false
  if (!config.lastRun) return true // enabled but has never once succeeded
  return now - config.lastRun > STALE_MS
}

async function describeError(res) {
  if (res.status === 401) return 'GitHub rejected the token (401). It may have expired.'
  if (res.status === 403) return 'GitHub denied access (403). The token needs Contents: Read and write on this repo.'
  if (res.status === 404) return 'Repo or path not found (404). Check owner/name, and that the token can see it if the repo is private.'
  const body = await res.json().catch(() => ({}))
  return body.message || `GitHub returned ${res.status}.`
}

/* What git calls this content. Files over 1 MB come back without their content, but always with this. */
async function blobSha(base64) {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
  const blob = new Blob([`blob ${bytes.length}\0`, bytes])
  const hash = await crypto.subtle.digest('SHA-1', await blob.arrayBuffer())
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

function request(path, token, options = {}) {
  return fetch(`${API}${path}`, {
    ...options,
    cache: 'no-store', // GitHub allows a minute of caching: an old sha is refused, old content looks "up to date"
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...options.headers,
    },
  })
}

/** Commits the board. Returns { skipped } — skipped when the remote already matches. */
export async function pushBackup(lists, config) {
  const repo = config.repo?.trim().replace(/^\/|\/$/g, '')
  const path = config.path?.trim() || 'organized.json'
  if (!config.token || !repo) throw new Error('Add a repo and a token first.')
  if (!/^[^/\s]+\/[^/\s]+$/.test(repo)) throw new Error('Repo should look like "owner/name".')

  const content = encodeBase64(JSON.stringify({ version: 3, lists }, null, 2))
  const url = `/repos/${repo}/contents/${path.split('/').map(encodeURIComponent).join('/')}`

  // Fetch the existing file's sha: needed to update it, and to avoid
  // committing an identical file every single day.
  const existing = await request(url, config.token)
  let sha
  if (existing.ok) {
    sha = (await existing.json()).sha
    if (sha === await blobSha(content)) return { skipped: true }
  } else if (existing.status !== 404) {
    throw Object.assign(new Error(await describeError(existing)), { status: existing.status })
  } // 404 = first backup, no sha to send

  const res = await request(url, config.token, {
    method: 'PUT',
    body: JSON.stringify({
      message: `Organized backup — ${new Date().toISOString().slice(0, 10)}`,
      content,
      ...(sha && { sha }),
    }),
  })
  if (!res.ok) throw Object.assign(new Error(await describeError(res)), { status: res.status })
  return { skipped: false }
}

/** The outcome of a push says nothing about another repo, path or token. */
export const sameTarget = (a, b) => ['repo', 'path', 'token'].every((k) => a[k] === b[k])

/** The first board keeps the configured file, every other board gets its own next to it. */
export function configForBoard(config, boardId) {
  if (boardId === 'main') return config
  const path = config.path?.trim() || 'organized.json'
  return { ...config, path: `${path.replace(/\.json$/, '')}-${boardId}.json` }
}

/**
 * boards: [{ id, lists }], all of them: a backup counts as done only when every board is in it.
 * Returns what to change in the config, and whether every file was up to date already.
 */
export async function backupBoards(boards, config) {
  const now = Date.now()
  let lastError = ''
  let skipped = true
  let reached = false
  let refused = false
  for (const { id, lists } of boards) {
    if (!lists) continue // nothing was ever stored: do not put an empty file over a good one
    const target = configForBoard(config, id)
    try {
      if (!(await pushBackup(lists, target)).skipped) skipped = false
      reached = true
    } catch (e) {
      refused ||= [401, 403, 429].includes(e.status)
      lastError ||= id === 'main' ? e.message : `${target.path}: ${e.message}`
    }
  }
  // lastAttempt 0: the token works, so one bad file does not make the others wait.
  // On failure lastRun is left alone so the next attempt still counts as overdue.
  return { skipped, outcome: { lastAttempt: reached && !refused ? 0 : now, lastError, ...(!lastError && { lastRun: now }) } }
}
