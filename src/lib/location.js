const LOCATION_SESSION_ID_KEY = 'anderson-carpintaria-session-id'

function normalizeString(value) {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

export function formatApproxRegion(location) {
  if (!location) {
    return 'Região não identificada'
  }

  const parts = [
    normalizeString(location.regionCode) || normalizeString(location.region),
    normalizeString(location.city),
  ].filter(Boolean)

  if (location.precision === 'neighborhood' && normalizeString(location.neighborhood)) {
    parts.push(location.neighborhood.trim())
  }

  if (!parts.length) {
    return normalizeString(location.country) || normalizeString(location.countryCode) || 'Região não identificada'
  }

  return parts.join(' — ')
}

export function getOrCreateVisitorSessionId() {
  if (typeof window === 'undefined') {
    return 'server'
  }

  const cached = window.sessionStorage.getItem(LOCATION_SESSION_ID_KEY)
  if (cached) {
    return cached
  }

  const nextId = crypto.randomUUID()
  window.sessionStorage.setItem(LOCATION_SESSION_ID_KEY, nextId)
  return nextId
}
