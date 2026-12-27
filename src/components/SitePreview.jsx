import { useState } from 'react'
import { getHost } from '../utils/helpers'

/** A picture of a website, from that website. It is not told which page asks, and a broken one is not shown. */
export function SitePicture({ src, className }) {
  const [broken, setBroken] = useState(null)
  if (!src || src === broken) return null
  return <img className={className} src={src} alt="" loading="lazy" referrerPolicy="no-referrer" draggable={false} onError={() => setBroken(src)} />
}

export default function SitePreview({ url, site, showPicture }) {
  return (
    <div className="site-preview">
      {showPicture && <SitePicture src={site.image} />}
      <div>
        <b>{site.name || getHost(url)}</b>
        {site.description && <small>{site.description}</small>}
      </div>
    </div>
  )
}
