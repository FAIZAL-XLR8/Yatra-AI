import { clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs) {
  return twMerge(clsx(inputs))
}

const WIKIMEDIA_ALLOWED_WIDTHS = new Set([20, 40, 60, 120, 250, 330, 500, 960, 1280, 1920, 3840])

/**
 * Snaps Wikimedia Commons thumbnail URL widths to CDN-allowed sizes so Wikimedia
 * does not reject requests with HTTP 400.
 */
export function fixWikimediaThumbUrl(url, { wide = false } = {}) {
  if (!url || typeof url !== 'string') return null
  const match = url.match(/^(https?:\/\/upload\.wikimedia\.org\/wikipedia\/[^/]+\/thumb\/.+\/)(\d+)px-([^/]+)$/i)
  if (match) {
    const [, prefix, rawWidth, fileSuffix] = match
    const width = Number(rawWidth)
    if (wide && width < 960) {
      return `${prefix}960px-${fileSuffix}`
    }
    if (!WIKIMEDIA_ALLOWED_WIDTHS.has(width)) {
      const snapped = wide ? 960 : width <= 420 ? 330 : 500
      return `${prefix}${snapped}px-${fileSuffix}`
    }
  }
  return url
}

/**
 * Derives the original Wikimedia Commons file URL from a /thumb/ URL as an onError fallback.
 */
export function getWikimediaOriginalUrl(url) {
  if (!url || typeof url !== 'string') return null
  if (!/upload\.wikimedia\.org\/wikipedia\/[^/]+\/thumb\//i.test(url)) return null
  return url
    .replace(/\/wikipedia\/([^/]+)\/thumb\//i, '/wikipedia/$1/')
    .replace(/\/[^/]+$/, '')
}
