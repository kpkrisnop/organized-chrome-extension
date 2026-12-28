import { useState } from 'react'
import { byline, getFaviconUrl, getHost } from '../utils/helpers'

/** A picture of a website, from that website. It is not told which page asks, and `instead` takes the place of a missing or broken one. */
export function SitePicture({ src, className, instead = null }) {
  const [broken, setBroken] = useState(null)
  if (!src || src === broken) return instead
  return <img className={className} src={src} alt="" loading="lazy" referrerPolicy="no-referrer" draggable={false} onError={() => setBroken(src)} />
}

/** The icon of a website, large, for a card without a picture. */
export const SiteTile = ({ url }) => (
  <span className="card-picture card-tile">
    <img src={getFaviconUrl(url, 128)} alt="" loading="lazy" draggable={false} onError={(e) => { e.target.style.visibility = 'hidden' }} />
  </span>
)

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
