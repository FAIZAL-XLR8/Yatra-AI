function stripTrailingSlashes(value) {
  return String(value || '').trim().replace(/\/+$/, '')
}

function resolveFrontendUrls() {
  const configuredUrl =
    import.meta.env.VITE_API_BASE_URL ||
    import.meta.env.VITE_API_URL ||
    import.meta.env.VITE_BACKEND_URL ||
    ''

  const cleanedConfigured = stripTrailingSlashes(configuredUrl)
  const fallbackOrigin = !cleanedConfigured && import.meta.env.DEV ? 'http://localhost:5000' : ''
  const rawOrigin = cleanedConfigured || fallbackOrigin

  // Strip optional /api suffix so callers can configure either host root or /api base URL
  const backendOrigin = rawOrigin.replace(/\/api$/i, '')
  const apiBaseUrl = backendOrigin ? `${backendOrigin}/api` : '/api'

  const explicitSocketUrl = stripTrailingSlashes(import.meta.env.VITE_SOCKET_URL)
  const socketUrl = explicitSocketUrl || backendOrigin || undefined

  if (import.meta.env.PROD && !cleanedConfigured) {
    console.warn(
      '[Yatra AI] VITE_API_URL / VITE_API_BASE_URL is not set; using same-origin "/api" requests.'
    )
  }

  return {
    backendOrigin,
    apiBaseUrl,
    socketUrl,
  }
}

const resolved = resolveFrontendUrls()

export const BACKEND_ORIGIN = resolved.backendOrigin
export const API_BASE_URL = resolved.apiBaseUrl
export const SOCKET_URL = resolved.socketUrl
