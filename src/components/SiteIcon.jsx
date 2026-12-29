import { createContext, useContext, useState } from 'react'
import { firstLetter, getFaviconUrl, getHost } from '../utils/helpers'

/** The setting “Get missing icons from Google”. */
export const GoogleIcons = createContext(true)

/** The icon of a website: the saved one, else from Google when that is allowed, else its first letter. */
export default function SiteIcon({ url, saved, className = '', size, loading }) {
  const usesGoogle = useContext(GoogleIcons)
  const [broken, setBroken] = useState([])
  const src = [saved, usesGoogle && getFaviconUrl(url, size)].find((s) => s && !broken.includes(s))
  if (!src) return <span className={`site-letter ${className}`} aria-hidden="true">{firstLetter(getHost(url) || url || '')}</span>
  return <img key={src} className={className} src={src} alt="" loading={loading} draggable={false} onError={() => setBroken((all) => [...all, src])} />
}
