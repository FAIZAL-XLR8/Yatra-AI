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

const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api'
const PROXIED_IMAGE_HOST_RE = /^https?:\/\/(?:upload\.wikimedia\.org|commons\.wikimedia\.org|upload\.wikipedia\.org|en\.wikipedia\.org|api\.opentripmap\.com|opentripmap\.org)\//i

/**
 * Routes external Wikimedia / OpenTripMap landmark photos through our backend proxy
 * so Wikimedia CDN rate-limiting, User-Agent checks, and thumb-width errors never break <img> tags.
 */
export function getProxiedPlaceImageUrl(url, { name = '', city = '', wide = false } = {}) {
  const fixed = fixWikimediaThumbUrl(url, { wide })
  if (!fixed) return null
  if (!PROXIED_IMAGE_HOST_RE.test(fixed)) return fixed
  const params = new URLSearchParams({ url: fixed })
  if (name) params.set('name', name)
  if (city) params.set('city', city)
  return `${API_BASE}/trips/place-image?${params.toString()}`
}

const TRIP_STATUS_LABELS = {
  INPUT_VALIDATED: 'Trip Started',
  TRANSPORT_SEARCHED: 'Transport Ready',
  TRANSPORT_SELECTED: 'Transport Selected',
  HOTELS_SEARCHED: 'Stays Available',
  HOTEL_SELECTED: 'Stay Selected',
  HOTEL_GRAPH_LINKED: 'Route Ready',
  ITINERARY_FINALIZED: 'Itinerary Ready',
  PAYMENT_PENDING: 'Checkout Pending',
  BOOKING_CONFIRMED: 'Confirmed',
  FAILED: 'Needs Attention',
}

export function formatTripStatusLabel(status) {
  if (!status) return 'Trip Started'
  return TRIP_STATUS_LABELS[status] || 'In Progress'
}
