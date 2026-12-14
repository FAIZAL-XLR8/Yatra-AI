const INDIAN_STATES_AND_UT = new Set([
  'andhra pradesh',
  'arunachal pradesh',
  'assam',
  'bihar',
  'chhattisgarh',
  'goa',
  'gujarat',
  'haryana',
  'himachal pradesh',
  'jharkhand',
  'karnataka',
  'kerala',
  'madhya pradesh',
  'maharashtra',
  'manipur',
  'meghalaya',
  'mizoram',
  'nagaland',
  'odisha',
  'orissa',
  'punjab',
  'rajasthan',
  'sikkim',
  'tamil nadu',
  'telangana',
  'tripura',
  'uttar pradesh',
  'uttarakhand',
  'uttaranchal',
  'west bengal',
  'andaman and nicobar islands',
  'andaman and nicobar',
  'chandigarh',
  'dadra and nagar haveli',
  'daman and diu',
  'delhi',
  'new delhi',
  'jammu and kashmir',
  'ladakh',
  'lakshadweep',
  'puducherry',
  'pondicherry',
  'india',
  'in',
])

const CANONICAL_DISPLAY_OVERRIDES = {
  'new delhi': 'Delhi',
  'delhi ncr': 'Delhi',
  bombay: 'Mumbai',
  calcutta: 'Kolkata',
  madras: 'Chennai',
  bangalore: 'Bengaluru',
  poona: 'Pune',
  cochin: 'Kochi',
  trivandrum: 'Thiruvananthapuram',
  baroda: 'Vadodara',
  benares: 'Varanasi',
  banaras: 'Varanasi',
  cawnpore: 'Kanpur',
  pondicherry: 'Puducherry',
}

function toTitleCase(str) {
  return str
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ')
}

/**
 * Strips appended state/country names so canonical city names are sent everywhere.
 * E.g. "Mumbai, Maharashtra" -> "Mumbai", "Kanpur, Uttar Pradesh" -> "Kanpur".
 */
export function normalizeCityName(rawCity) {
  if (!rawCity || typeof rawCity !== 'string') return ''
  const trimmed = rawCity.trim()
  if (!trimmed) return ''

  if (/^[A-Z]{2,5}$/.test(trimmed)) return trimmed

  const withoutParens = trimmed.replace(/\s*\([^)]*\)\s*/g, ' ').trim()
  const commaParts = withoutParens
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean)

  let cityPart = commaParts[0] || withoutParens
  if (commaParts.length === 1 && /\s+-\s+/.test(cityPart)) {
    const dashParts = cityPart.split(/\s+-\s+/).map((p) => p.trim()).filter(Boolean)
    if (dashParts.length > 1 && INDIAN_STATES_AND_UT.has(dashParts[dashParts.length - 1].toLowerCase())) {
      cityPart = dashParts[0]
    }
  }

  let cleaned = cityPart.replace(/\s+/g, ' ').trim()
  const preOverride = CANONICAL_DISPLAY_OVERRIDES[cleaned.toLowerCase()]
  if (preOverride) {
    return preOverride
  }

  const lowerCleaned = cleaned.toLowerCase()
  for (const suffix of INDIAN_STATES_AND_UT) {
    if (lowerCleaned !== suffix && lowerCleaned.endsWith(` ${suffix}`)) {
      cleaned = cleaned.slice(0, cleaned.length - suffix.length).trim()
      break
    }
  }

  const canonicalLower = cleaned.toLowerCase()
  if (CANONICAL_DISPLAY_OVERRIDES[canonicalLower]) {
    return CANONICAL_DISPLAY_OVERRIDES[canonicalLower]
  }

  return toTitleCase(cleaned)
}
