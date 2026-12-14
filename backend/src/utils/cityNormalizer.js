/**
 * Centralized City Normalization & Code Resolution Utility.
 *
 * Ensures canonical city names (without appended state/country suffixes such as
 * "Mumbai, Maharashtra" or "Kanpur, Uttar Pradesh") are used consistently across
 * the frontend, LangGraph state, backend services, Neo4j cityId keys, and external APIs.
 */

const INDIAN_STATES_AND_UT = new Set([
  "andhra pradesh",
  "arunachal pradesh",
  "assam",
  "bihar",
  "chhattisgarh",
  "goa",
  "gujarat",
  "haryana",
  "himachal pradesh",
  "jharkhand",
  "karnataka",
  "kerala",
  "madhya pradesh",
  "maharashtra",
  "manipur",
  "meghalaya",
  "mizoram",
  "nagaland",
  "odisha",
  "orissa",
  "punjab",
  "rajasthan",
  "sikkim",
  "tamil nadu",
  "telangana",
  "tripura",
  "uttar pradesh",
  "uttarakhand",
  "uttaranchal",
  "west bengal",
  "andaman and nicobar islands",
  "andaman and nicobar",
  "chandigarh",
  "dadra and nagar haveli",
  "daman and diu",
  "delhi",
  "new delhi",
  "jammu and kashmir",
  "ladakh",
  "lakshadweep",
  "puducherry",
  "pondicherry",
  "india",
  "in"
]);

const CANONICAL_DISPLAY_OVERRIDES = {
  "new delhi": "Delhi",
  "delhi ncr": "Delhi",
  bombay: "Mumbai",
  calcutta: "Kolkata",
  madras: "Chennai",
  bangalore: "Bengaluru",
  poona: "Pune",
  cochin: "Kochi",
  trivandrum: "Thiruvananthapuram",
  baroda: "Vadodara",
  benares: "Varanasi",
  banaras: "Varanasi",
  cawnpore: "Kanpur",
  pondicherry: "Puducherry"
};

function toTitleCase(str) {
  return str
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(" ");
}

/**
 * Normalizes a city input into its canonical city name without state or country suffixes.
 * Examples:
 *   "Mumbai, Maharashtra" -> "Mumbai"
 *   "Kanpur, Uttar Pradesh, India" -> "Kanpur"
 *   "New Delhi, Delhi" -> "Delhi"
 *   "  jaipur , rajasthan  " -> "Jaipur"
 *
 * Preserves pure 3-letter IATA codes or uppercase station codes if explicitly supplied as codes.
 *
 * @param {string} rawCity
 * @returns {string}
 */
export function normalizeCityName(rawCity) {
  if (!rawCity || typeof rawCity !== "string") return "";

  const trimmed = rawCity.trim();
  if (!trimmed) return "";

  // Preserve explicit uppercase airport/station codes (2-5 uppercase letters, e.g. "BOM", "NDLS", "CNB")
  if (/^[A-Z]{2,5}$/.test(trimmed)) {
    return trimmed;
  }

  // Split by comma (or parentheses) and inspect segments
  const withoutParens = trimmed.replace(/\s*\([^)]*\)\s*/g, " ").trim();
  const commaParts = withoutParens
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);

  let cityPart = commaParts[0] || withoutParens;

  // Handle inputs without commas where state was appended with space/hyphen, e.g. "Kanpur - Uttar Pradesh"
  if (commaParts.length === 1 && /\s+-\s+/.test(cityPart)) {
    const dashParts = cityPart.split(/\s+-\s+/).map((p) => p.trim()).filter(Boolean);
    if (dashParts.length > 1 && INDIAN_STATES_AND_UT.has(dashParts[dashParts.length - 1].toLowerCase())) {
      cityPart = dashParts[0];
    }
  }

  // Strip trailing "India" or multi-word state names if still appended without comma (e.g. "Kanpur Uttar Pradesh")
  let cleaned = cityPart.replace(/\s+/g, " ").trim();
  const preOverride = CANONICAL_DISPLAY_OVERRIDES[cleaned.toLowerCase()];
  if (preOverride) {
    return preOverride;
  }

  const lowerCleaned = cleaned.toLowerCase();
  for (const suffix of INDIAN_STATES_AND_UT) {
    if (lowerCleaned !== suffix && lowerCleaned.endsWith(` ${suffix}`)) {
      cleaned = cleaned.slice(0, cleaned.length - suffix.length).trim();
      break;
    }
  }

  const canonicalLower = cleaned.toLowerCase();
  if (CANONICAL_DISPLAY_OVERRIDES[canonicalLower]) {
    return CANONICAL_DISPLAY_OVERRIDES[canonicalLower];
  }

  return toTitleCase(cleaned);
}

/**
 * Produces a stable lowercase Neo4j cityId slug from a normalized city name.
 * Examples:
 *   "Mumbai, Maharashtra" -> "mumbai"
 *   "Kanpur, Uttar Pradesh" -> "kanpur"
 *
 * @param {string} rawCity
 * @returns {string}
 */
export function normalizeCityId(rawCity) {
  const canonical = normalizeCityName(rawCity);
  return canonical
    .trim()
    .toLowerCase()
    .replace(/[^\w\s]/g, "")
    .replace(/\s+/g, "_");
}
