import { createRequire } from "module";
import { normalizeCityName } from "../utils/cityNormalizer.js";

const require = createRequire(import.meta.url);
const rawAirportData = require("airport-data");

/**
 * In-memory runtime IATA cache.
 * Key: normalized city or airport name (lowercase, trimmed)
 * Value: 3-letter uppercase IATA code (e.g. "DEL", "BOM")
 */
const iataCache = new Map();

/**
 * Common city name aliases for modern vs historical Indian city names.
 */
const CITY_ALIASES = {
  bengaluru: "bangalore",
  bombay: "mumbai",
  calcutta: "kolkata",
  madras: "chennai",
  trivandrum: "thiruvananthapuram",
  cochin: "kochi",
  poona: "pune",
  baroda: "vadodara",
  orissa: "bhubaneswar",
  pondicherry: "puducherry",
  vizag: "visakhapatnam"
};

/**
 * Build fast lookup indexes from the airport-data package (7,184 global airports, 125 Indian airports).
 */
const datasetIndex = new Map();

function buildDatasetIndex() {
  if (!Array.isArray(rawAirportData)) return;



  // Only pass: Indian airports take precedence for matching city/state names
  for (const airport of rawAirportData) {
    if (!airport.iata || airport.iata.length !== 3 || airport.country !== "India") continue;
    const iata = airport.iata.toUpperCase();

    if (airport.city) {
      const cityKey = airport.city.toLowerCase().trim();
      datasetIndex.set(cityKey, iata);
    }
    if (airport.name) {
      const nameKey = airport.name.toLowerCase().trim();
      datasetIndex.set(nameKey, iata);
    }
  }

  // Ensure 3-letter & common Indian city/state names map to their primary Indian airport
  datasetIndex.set("goa", "GOI");
  datasetIndex.set("kerala", "COK");
  datasetIndex.set("kochi", "COK");
  datasetIndex.set("alleppey", "COK");
  datasetIndex.set("munnar", "COK");
  datasetIndex.set("rajasthan", "JAI");
  datasetIndex.set("kashmir", "SXR");
  datasetIndex.set("ladakh", "IXL");
  datasetIndex.set("leh", "IXL");
  datasetIndex.set("diu", "DIU");
  datasetIndex.set("andaman", "IXZ");
  datasetIndex.set("rishikesh", "DED");
  datasetIndex.set("uttarakhand", "DED");
  datasetIndex.set("himachal pradesh", "IXC");
  datasetIndex.set("sikkim", "IXB");
  datasetIndex.set("new delhi", "DEL");
  datasetIndex.set("delhi", "DEL");
  datasetIndex.set("mumbai", "BOM");
  datasetIndex.set("jaipur", "JAI");
}

buildDatasetIndex();

/**
 * Normalizes input string for reliable cache matching.
 * E.g. " New Delhi, India " -> "delhi"
 */
function normalizeQuery(input) {
  if (!input || typeof input !== "string") return "";
  const canonical = normalizeCityName(input);
  let cleaned = canonical
    .toLowerCase()
    .replace(/[^\w\s]/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

  // Map known aliases (e.g. bengaluru -> bangalore)
  if (CITY_ALIASES[cleaned]) {
    cleaned = CITY_ALIASES[cleaned];
  }

  return cleaned;
}

/**
 * Resolves a city or airport name into a valid 3-letter IATA code
 * using the in-memory cache and offline 7,184-airport dataset.
 *
 * @param {string} cityOrAirport - Name of city, airport, or IATA code.
 * @returns {Promise<string|null>} - 3-letter IATA code or null.
 */
export async function resolveIataCode(cityOrAirport) {
  if (!cityOrAirport || typeof cityOrAirport !== "string") {
    return null;
  }

  const rawTrimmed = cityOrAirport.trim();
  const normalized = normalizeQuery(rawTrimmed);
  if (!normalized) return null;

  // 1. Runtime Cache Hit
  if (iataCache.has(normalized)) {
    return iataCache.get(normalized);
  }

  // 2. Lookup in Indian airport dataset index FIRST (prevents 3-letter cities like "Goa" or "Leh" being treated as foreign IATA codes)
  if (datasetIndex.has(normalized)) {
    const code = datasetIndex.get(normalized);
    iataCache.set(normalized, code);
    return code;
  }

  // 3. If strictly 3 uppercase letters (e.g., "DEL", "BOM", "GOI", "JAI"), treat as direct IATA code
  if (/^[A-Z]{3}$/.test(rawTrimmed)) {
    return rawTrimmed;
  }

  // Check prefix or partial match in dataset index (e.g. "delhi ncr" -> "delhi", "mumbai international" -> "mumbai")
  for (const [key, code] of datasetIndex.entries()) {
    if (normalized.startsWith(`${key} `) || normalized.endsWith(` ${key}`)) {
      iataCache.set(normalized, code);
      return code;
    }
  }

  return null;
}

/**
 * Returns cache size and diagnostic metrics
 */
export function getIataCacheStats() {
  return {
    runtimeCacheSize: iataCache.size,
    indexedAirportsCount: datasetIndex.size
  };
}
