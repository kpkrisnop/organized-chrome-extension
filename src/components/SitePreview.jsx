import { useContext, useState } from 'react'
import { byline, getFaviconUrl, getHost } from '../utils/helpers'
import SiteIcon, { GoogleIcons } from './SiteIcon'

/** A picture of a website, from that website. It is not told which page asks, and `instead` takes the place of a missing or broken one. */
export function SitePicture({ src, className, instead = null }) {
  const [broken, setBroken] = useState(null)
  if (!src || src === broken) return instead
  return <img className={className} src={src} alt="" loading="lazy" referrerPolicy="no-referrer" draggable={false} onError={() => setBroken(src)} />
}

/** The icon of a website, large, for a card without a picture. */
export function SiteTile({ url, saved }) {
  const hasLarge = useContext(GoogleIcons) && getFaviconUrl(url) // the saved one is small
  return <span className="card-picture card-tile"><SiteIcon url={url} saved={hasLarge ? null : saved} size={128} loading="lazy" /></span>
}

export default function SitePreview({ url, site, showPicture }) {
  return (
    <div className="site-preview">
      {showPicture && <SitePicture src={site.image} />}
      <div>
        <b>{site.name || getHost(url)}</b>
        {site.description && <small>{site.description}</small>}
        {byline(site) && <small>{byline(site)}</small>}
      </div>
    </div>
  )
}
