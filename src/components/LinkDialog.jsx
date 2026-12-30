import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { isSamePage, toUrl } from '../utils/helpers'
import { loadPage } from '../utils/site'
import Dialog from './Dialog'
import SitePreview from './SitePreview'
import useAllBoards from './useAllBoards'

const READ_AFTER_MS = 600 // after the last letter of a link

/**
 * Saves a new link, or edits one. link: { listId, card, focus }, without a card for a new one.
 * onSave gets { listId, url, title, note } with only what was changed for a card that exists.
 */
export default function LinkDialog({ link, boards, boardId, lists, settings, onSiteDetails, onSave, onClose }) {
  const { card } = link
  const [opened] = useState({ url: card?.url ?? '', title: card?.customTitle || card?.title || '', note: card?.customDescription ?? '' })
  const [url, setUrl] = useState(opened.url)
  const [title, setTitle] = useState(opened.title)
  const [note, setNote] = useState(opened.note)
  const [chosen, setChosen] = useState(link.listId)
  const [site, setSite] = useState(card?.site)
  const fields = useRef({})

  // Another tab or a sync can delete the chosen collection while this is open.
  const listId = lists.some((l) => l.id === chosen) ? chosen : lists[0]?.id
  const canSave = Boolean(url.trim() && listId)

  const saved = useAllBoards(boards, boardId, lists)
    .flatMap(({ board, lists }) => lists.map((list) => ({ board, list })))
    .find(({ list }) => url.trim() && list.cards.some((c) => c.id !== card?.id && isSamePage(c.url, toUrl(url))))

  useLayoutEffect(() => { fields.current[link.focus ?? 'url'].focus() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (url === opened.url) return setSite(card?.site)
    setSite(undefined)
    if (!settings.siteDetails || !/[^\s.]\.[^\s.]/.test(url)) return
    let isCurrent = true
    const timer = setTimeout(async () => {
      const page = await loadPage(toUrl(url), { wantsText: settings.pageText === true }) // the save after it needs the text
      if (isCurrent) setSite(page?.site)
    }, READ_AFTER_MS)
    return () => { isCurrent = false; clearTimeout(timer) }
  }, [url, settings.siteDetails]) // eslint-disable-line react-hooks/exhaustive-deps

  function handleSubmit(e) {
    e.preventDefault()
    if (!canSave) return
    const values = { url: toUrl(url), title: title.trim(), note: note.trim() }
    if (!card) return onSave({ listId, ...values })
    const changes = {}
    if (url !== opened.url) changes.url = values.url
    if (title !== opened.title) changes.title = values.title
    if (note !== opened.note) changes.note = values.note
    if (listId !== link.listId) changes.listId = listId
    onSave(changes)
  }

  const field = (name) => (element) => { fields.current[name] = element }
  const heading = card ? 'Edit link' : 'New link'
  return (
    <Dialog className="link-dialog" label={heading} onClose={onClose}>
      <form className="link-dialog-form" onSubmit={handleSubmit}>
        <h2>{heading}</h2>
        <label className="settings-label" htmlFor="link-url">Link</label>
        <input ref={field('url')} id="link-url" className="settings-field" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Paste a link" spellCheck={false} />
        {saved && <p className="link-dialog-saved" role="status">Already saved in {saved.board.id === boardId ? '' : `${saved.board.name} › `}{saved.list.title}</p>}
        {site && <SitePreview url={url} site={site} showPicture={settings.showPictures} />}
        {settings.siteDetails === null && (
          <div className="link-dialog-ask">
            <p>Show the description and picture of websites you save? Chrome will ask if Tabonize may read and change data on all websites. Tabonize only reads. You can turn this off in Settings.</p>
            <button className="btn" type="button" onClick={() => onSiteDetails(true)}>Turn on</button>
            <button className="btn" type="button" onClick={() => onSiteDetails(false)}>No thanks</button>
          </div>
        )}
        <label className="settings-label" htmlFor="link-title">Title</label>
        <input ref={field('title')} id="link-title" className="settings-field" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Optional" />
        <label className="settings-label" htmlFor="link-note">Note</label>
        <textarea ref={field('note')} id="link-note" className="settings-field" rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Why did you save this? Search finds it too." />
        <label className="settings-label" htmlFor="link-list">Collection</label>
        <select id="link-list" className="settings-field" value={listId} onChange={(e) => setChosen(e.target.value)}>
          {lists.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}
        </select>
        <div className="settings-actions">
          <span className="settings-space" />
          <button className="btn" type="button" onClick={onClose}>Cancel</button>
          <button className="btn btn--main" disabled={!canSave}>Save</button>
        </div>
      </form>
    </Dialog>
  )
}
