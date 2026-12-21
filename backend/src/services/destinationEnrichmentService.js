import axios from "axios";
import { config } from "../config/env.js";

const WIKI_HEADERS = {
  "User-Agent": "YatraAI/1.0 (https://yatra.ai; contact@yatra.ai)"
};

const STOP_WORDS = new Set([
  "the", "and", "of", "in", "at", "to", "for", "near", "india", "museum", "temple",
  "mandir", "fort", "palace", "chapel", "church", "park", "garden", "lake", "beach",
  "ghat", "grounds", "cafe", "shree", "sri", "lord", "lady", "our", "mahadev", "big"
]);

function cleanDescription(text) {
  if (!text || typeof text !== "string") return null;
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (!cleaned) return null;
  const sentences = cleaned.split(/(?<=[.!?])\s+/).filter(Boolean);
  return sentences.slice(0, 2).join(" ").trim();
}

function isUsableImageUrl(url) {
  if (!url || typeof url !== "string" || !/^https?:\/\//i.test(url)) return false;
  if (/\/wiki\/Special:FilePath\//i.test(url)) return true;
  if (/\/wiki\//i.test(url)) return false;
  return !/\.(svg|tif|tiff|pdf)(\?|$)/i.test(url) && !/map|plan|logo|icon|coat_of_arms|flag|emblem/i.test(url);
}

const ALLOWED_WIKIMEDIA_WIDTHS = [20, 40, 60, 120, 250, 330, 500, 960, 1280, 1920, 3840];

/**
 * Wikimedia CDN strictly returns HTTP 400 unless thumbnail width matches https://w.wiki/GHai steps.
 * Converts Wikimedia /wiki/File:... webpage links to Special:FilePath redirects and snaps
 * non-standard thumbnail widths (like OpenTripMap's 400px-) to allowed CDN steps (330px or 500px).
 */
function normalizeWikimediaImageUrl(url) {
  if (!url || typeof url !== "string") return null;

  // Convert Wikimedia Commons / Wikipedia File: page URLs to direct image redirect URLs
  const filePageMatch = url.match(/^https?:\/\/(?:commons\.wikimedia|en\.wikipedia)\.org\/wiki\/(File:[^?#]+)/i);
  if (filePageMatch?.[1]) {
    const fileTitle = decodeURIComponent(filePageMatch[1]).replace(/^File:/i, "");
    url = `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(fileTitle)}?width=500`;
  }

  if (!isUsableImageUrl(url)) return null;
  const thumbMatch = url.match(/^(https?:\/\/upload\.wikimedia\.org\/wikipedia\/[^/]+\/thumb\/.+\/)(\d+)px-([^/]+)$/i);
  if (thumbMatch) {
    const [, prefix, rawWidth, fileSuffix] = thumbMatch;
    const width = Number(rawWidth);
    if (!ALLOWED_WIKIMEDIA_WIDTHS.includes(width)) {
      const snapped = width <= 420 ? 330 : 500;
      return `${prefix}${snapped}px-${fileSuffix}`;
    }
  }
  return url;
}

/**
 * Extracts meaningful name tokens for matching Wikipedia/Commons titles accurately.
 */
function getDistinctiveTokens(placeName, city = "") {
  const cityTokens = new Set(String(city).toLowerCase().split(/\W+/).filter(Boolean));
  return String(placeName || "")
    .toLowerCase()
    .split(/\W+/)
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w) && !cityTokens.has(w));
}

/**
 * Category resolution: Nominatim (primary) -> OpenTripMap kinds (fallback).
 */
export function resolveCategory({ osmType = "", osmClass = "", name = "", otmKinds = "" } = {}) {
  const osmStr = `${osmType} ${osmClass} ${name}`.toLowerCase();
  if (osmStr.includes("fort") || osmStr.includes("castle") || osmStr.includes("citadel")) {
    return { category: "FORT", source: "Nominatim" };
  }
  if (osmStr.includes("palace") || osmStr.includes("mahal") || osmStr.includes("haveli")) {
    return { category: "PALACE", source: "Nominatim" };
  }
  if (
    osmStr.includes("temple") ||
    osmStr.includes("mandir") ||
    osmStr.includes("church") ||
    osmStr.includes("basilica") ||
    osmStr.includes("mosque") ||
    osmStr.includes("chapel") ||
    osmStr.includes("ghat") ||
    osmStr.includes("stupa")
  ) {
    return { category: "HERITAGE_SHRINE", source: "Nominatim" };
  }
  if (osmStr.includes("museum")) {
    return { category: "MUSEUM", source: "Nominatim" };
  }
  if (osmStr.includes("monument") || osmStr.includes("memorial") || osmStr.includes("ruin")) {
    return { category: "MONUMENT", source: "Nominatim" };
  }
  if (osmStr.includes("beach")) {
    return { category: "BEACH", source: "Nominatim" };
  }
  if (osmStr.includes("park") || osmStr.includes("garden") || osmStr.includes("lake") || osmStr.includes("zoo") || osmStr.includes("waterfall")) {
    return { category: "NATURE", source: "Nominatim" };
  }

  const kinds = String(otmKinds || "").toLowerCase();
  if (kinds) {
    if (kinds.includes("fort") || kinds.includes("castle")) return { category: "FORT", source: "OpenTripMap" };
    if (kinds.includes("palace")) return { category: "PALACE", source: "OpenTripMap" };
    if (kinds.includes("religion") || kinds.includes("temple") || kinds.includes("church")) return { category: "HERITAGE_SHRINE", source: "OpenTripMap" };
    if (kinds.includes("museum")) return { category: "MUSEUM", source: "OpenTripMap" };
    if (kinds.includes("monument") || kinds.includes("historic")) return { category: "MONUMENT", source: "OpenTripMap" };
    if (kinds.includes("beach")) return { category: "BEACH", source: "OpenTripMap" };
    if (kinds.includes("natural") || kinds.includes("park") || kinds.includes("garden")) return { category: "NATURE", source: "OpenTripMap" };
  }

  return { category: "LANDMARK", source: "Nominatim" };
}

/**
 * Discovers top popular attractions around a city center via OpenTripMap `places/radius`.
 * Filters by `rate >= 2` so results are genuine landmarks with descriptions & photos.
 */
export async function discoverPopularPlacesViaOpenTripMap({ latitude, longitude, limit = 15, kinds = "interesting_places" }) {
  const apiKey = config.openTripMapApiKey;
  if (!apiKey || !Number.isFinite(latitude) || !Number.isFinite(longitude)) return [];

  for (const rate of [3, 2, 1]) {
    try {
      const { data } = await axios.get("https://api.opentripmap.com/0.1/en/places/radius", {
        params: {
          radius: 25000,
          lon: longitude,
          lat: latitude,
          rate,
          kinds,
          limit,
          format: "json",
          apikey: apiKey
        },
        timeout: 7000
      });

      const valid = (Array.isArray(data) ? data : []).filter(
        (p) => p?.xid && p?.name && p.name.length >= 4 && Number.isFinite(p?.point?.lat) && Number.isFinite(p?.point?.lon)
      );

      if (valid.length >= 5) {
        return valid;
      }
    } catch (err) {
      console.warn(`[DestinationEnrichment] OpenTripMap radius (rate=${rate}) failed:`, err.message);
    }
  }
  return [];
}

/**
 * 1. OpenTripMap Provider: primary source for attraction descriptions & photographs.
 */
async function fetchFromOpenTripMap({ name, latitude, longitude, xid: knownXid = null }) {
  const apiKey = config.openTripMapApiKey;
  if (!apiKey) {
    return { description: null, image: null, kinds: null, wikidata: null, wikipediaTitle: null };
  }

  try {
    let xid = knownXid || null;

    if (!xid && Number.isFinite(latitude) && Number.isFinite(longitude)) {
      const autoRes = await axios.get("https://api.opentripmap.com/0.1/en/places/autosuggest", {
        params: {
          name,
          lat: latitude,
          lon: longitude,
          radius: 6000,
          limit: 5,
          format: "json",
          apikey: apiKey
        },
        timeout: 6000
      });

      const autoMatches = Array.isArray(autoRes.data) ? autoRes.data : [];
      const tokens = getDistinctiveTokens(name);
      const bestAuto =
        autoMatches.find((m) => m?.xid && tokens.some((t) => String(m.name || "").toLowerCase().includes(t))) ||
        autoMatches.find((m) => m?.xid);

      xid = bestAuto?.xid || null;

      if (!xid) {
        const radRes = await axios.get("https://api.opentripmap.com/0.1/en/places/radius", {
          params: { lat: latitude, lon: longitude, radius: 600, limit: 3, format: "json", apikey: apiKey },
          timeout: 6000
        });
        const radMatches = Array.isArray(radRes.data) ? radRes.data : [];
        xid = radMatches.find((m) => m?.xid && m?.name)?.xid || null;
      }
    }

    if (!xid) {
      return { description: null, image: null, kinds: null, wikidata: null, wikipediaTitle: null };
    }

    const detailRes = await axios.get(`https://api.opentripmap.com/0.1/en/places/xid/${encodeURIComponent(xid)}`, {
      params: { apikey: apiKey },
      timeout: 6000
    });

    const d = detailRes.data || {};
    const rawFullDescr = d.wikipedia_extracts?.text || d.info?.descr || null;
    const description = cleanDescription(rawFullDescr);
    const rawImg = d.preview?.source || d.image || null;
    let image = normalizeWikimediaImageUrl(rawImg);
    if (!image && d.image && d.image !== rawImg) {
      image = normalizeWikimediaImageUrl(d.image);
    }

    let wikipediaTitle = null;
    if (d.wikipedia && typeof d.wikipedia === "string") {
      const match = d.wikipedia.match(/\/wiki\/([^#?]+)/i);
      if (match?.[1]) wikipediaTitle = decodeURIComponent(match[1]);
    }

    return {
      xid: d.xid || xid,
      otmName: d.name || name,
      description,
      fullDescription: rawFullDescr ? rawFullDescr.trim() : null,
      image,
      kinds: d.kinds || null,
      rate: d.rate || null,
      address: d.address || null,
      wikidata: d.wikidata || null,
      wikipediaUrl: d.wikipedia || null,
      otmUrl: d.otm || null,
      wikipediaTitle,
      point: d.point || null
    };
  } catch (err) {
    console.warn(`[DestinationEnrichment] OpenTripMap failed for "${name}":`, err.message);
    return {
      xid: null,
      otmName: null,
      description: null,
      fullDescription: null,
      image: null,
      kinds: null,
      rate: null,
      address: null,
      wikidata: null,
      wikipediaUrl: null,
      otmUrl: null,
      wikipediaTitle: null,
      point: null
    };
  }
}

/**
 * 2. Wikidata Provider: secondary description, P18 Wikimedia reference, and enwiki title.
 */
async function fetchFromWikidata({ name, city, wikidataId = null }) {
  try {
    let qid = wikidataId && /^Q\d+$/i.test(String(wikidataId).trim()) ? String(wikidataId).trim() : null;

    if (!qid) {
      const tokens = getDistinctiveTokens(name, city);
      const searchRes = await axios.get("https://www.wikidata.org/w/api.php", {
        params: {
          action: "wbsearchentities",
          search: `${name} ${city}`,
          language: "en",
          limit: 5,
          format: "json"
        },
        headers: WIKI_HEADERS,
        timeout: 5500
      });
      const hits = searchRes.data?.search || [];
      const matchedHit = hits.find((h) => {
        const label = `${h.label || ""} ${h.description || ""}`.toLowerCase();
        return tokens.length === 0 || tokens.some((t) => label.includes(t));
      });
      qid = matchedHit?.id || null;
    }

    if (!qid) return { description: null, p18FileUrl: null, enwikiTitle: null };

    const entityRes = await axios.get("https://www.wikidata.org/w/api.php", {
      params: {
        action: "wbgetentities",
        ids: qid,
        props: "descriptions|claims|sitelinks",
        languages: "en",
        sitefilter: "enwiki",
        format: "json"
      },
      headers: WIKI_HEADERS,
      timeout: 5500
    });

    const entity = entityRes.data?.entities?.[qid];
    if (!entity) return { description: null, p18FileUrl: null, enwikiTitle: null };

    const rawDesc = entity.descriptions?.en?.value || null;
    const description = rawDesc ? `${name} — ${rawDesc.charAt(0).toUpperCase()}${rawDesc.slice(1)}.` : null;
    const fileName = entity.claims?.P18?.[0]?.mainsnak?.datavalue?.value || null;
    const p18FileUrl = fileName
      ? `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(fileName)}?width=500`
      : null;
    const enwikiTitle = entity.sitelinks?.enwiki?.title || null;

    return {
      description,
      p18FileUrl: normalizeWikimediaImageUrl(p18FileUrl),
      enwikiTitle
    };
  } catch (err) {
    console.warn(`[DestinationEnrichment] Wikidata failed for "${name}":`, err.message);
    return { description: null, p18FileUrl: null, enwikiTitle: null };
  }
}

/**
 * 3. Wikipedia Provider: strictly validates that the article title relates to the landmark
 * (so generic city articles like "Varanasi" are never attached to a specific museum).
 * Also returns Wikimedia-hosted thumbnail URL when verified.
 */
async function fetchFromWikipedia({ name, city, preferredTitle = null }) {
  const tokens = getDistinctiveTokens(name, city);
  const titles = [];
  if (preferredTitle) {
    titles.push(String(preferredTitle).replace(/^[a-z]{2}:/i, "").trim());
  }
  titles.push(name, `${name}, ${city}`);

  for (const title of titles.filter(Boolean)) {
    try {
      const slug = encodeURIComponent(title.replace(/\s+/g, "_"));
      const { data } = await axios.get(`https://en.wikipedia.org/api/rest_v1/page/summary/${slug}`, {
        headers: WIKI_HEADERS,
        timeout: 4500
      });
      if (data && data.type !== "disambiguation") {
        const titleLower = String(data.title || "").toLowerCase();
        if (preferredTitle || tokens.length === 0 || tokens.some((t) => titleLower.includes(t))) {
          const desc = cleanDescription(data.extract);
          const thumb = normalizeWikimediaImageUrl(data.thumbnail?.source);
          if (desc || thumb) return { description: desc, thumbnail: thumb };
        }
      }
    } catch {
      // Fall through to search
    }
  }

  for (const query of [`${name} ${city}`, name]) {
    try {
      const { data } = await axios.get("https://en.wikipedia.org/w/api.php", {
        params: {
          action: "query",
          generator: "search",
          gsrsearch: query,
          gsrlimit: 4,
          prop: "extracts|pageimages",
          piprop: "thumbnail",
          pithumbsize: 500,
          exintro: 1,
          explaintext: 1,
          exsentences: 2,
          format: "json"
        },
        headers: WIKI_HEADERS,
        timeout: 5500
      });

      const pages = Object.values(data?.query?.pages || {}).sort((a, b) => (a.index ?? 99) - (b.index ?? 99));
      for (const page of pages) {
        const pageTitleLower = String(page?.title || "").toLowerCase();
        // Reject unrelated articles (e.g. generic city article or unrelated Sampraday)
        if (tokens.length > 0 && !tokens.some((t) => pageTitleLower.includes(t))) {
          continue;
        }
        const desc = cleanDescription(page?.extract);
        const thumb = normalizeWikimediaImageUrl(page?.thumbnail?.source);
        if (desc || thumb) return { description: desc, thumbnail: thumb };
      }
    } catch {
      // Try next query
    }
  }

  return { description: null, thumbnail: null };
}

/**
 * 4. Wikimedia Commons Provider: attraction-specific photograph search with title verification.
 */
export async function fetchWikimediaCommonsPhoto(placeName, city = "") {
  const tokens = getDistinctiveTokens(placeName, city);
  const queries = [city ? `${placeName} ${city}` : placeName, placeName];

  for (const query of [...new Set(queries)]) {
    try {
      const { data } = await axios.get("https://commons.wikimedia.org/w/api.php", {
        params: {
          action: "query",
          generator: "search",
          gsrnamespace: 6,
          gsrsearch: `intitle:${tokens[0] || placeName} ${city}`.trim(),
          gsrlimit: 6,
          prop: "imageinfo",
          iiprop: "url|mime",
          iiurlwidth: 500,
          format: "json"
        },
        headers: WIKI_HEADERS,
        timeout: 5500
      });

      const pages = Object.values(data?.query?.pages || {});
      for (const page of pages) {
        const fileTitleLower = String(page?.title || "").toLowerCase();
        if (tokens.length > 0 && !tokens.some((t) => fileTitleLower.includes(t))) {
          continue;
        }
        const info = page?.imageinfo?.[0];
        const url = normalizeWikimediaImageUrl(info?.thumburl || info?.url);
        const mime = String(info?.mime || "").toLowerCase();
        if (
          url &&
          (mime.includes("jpeg") || mime.includes("png") || mime.includes("webp") || /\.(jpe?g|png|webp)(\?|$)/i.test(url))
        ) {
          return url;
        }
      }
    } catch (err) {
      console.warn(`[DestinationEnrichment] Wikimedia Commons failed for "${query}":`, err.message);
    }
  }

  return null;
}

/**
 * Enriches a discovered place into a Normalized Destination Object strictly following:
 * - Description: OpenTripMap -> Wikidata -> Wikipedia (-> Nominatim display_name fallback)
 * - Photograph:  OpenTripMap -> Wikimedia Commons (verified Commons / Wikidata P18 / Wikipedia Commons thumb)
 * - Coordinates: Nominatim (retained)
 * - Category:    Nominatim -> OpenTripMap
 */
export async function enrichDestination({
  id = null,
  xid = null,
  name,
  city,
  country = "India",
  latitude,
  longitude,
  osmType = "",
  osmClass = "",
  displayName = "",
  extratags = {}
}) {
  const cleanName = String(name || "").trim();
  const cleanCity = String(city || "").trim();

  // 1. Query OpenTripMap + Wikidata concurrently
  const [otm, wd] = await Promise.all([
    fetchFromOpenTripMap({ name: cleanName, latitude, longitude, xid }),
    fetchFromWikidata({ name: cleanName, city: `${cleanCity} ${country}`.trim(), wikidataId: extratags?.wikidata || null })
  ]);

  const wiki = await fetchFromWikipedia({
    name: cleanName,
    city: cleanCity,
    preferredTitle: otm.wikipediaTitle || extratags?.wikipedia || wd.enwikiTitle || null
  });

  // 2. Description Priority: OpenTripMap -> Wikidata -> Wikipedia
  let description = null;
  let descriptionSource = null;

  if (otm.description) {
    description = otm.description;
    descriptionSource = "OpenTripMap";
  } else if (wd.description && (!wiki.description || wd.description.length > 40)) {
    description = wd.description;
    descriptionSource = "Wikidata";
  } else if (wiki.description) {
    description = wiki.description;
    descriptionSource = "Wikipedia";
  } else if (wd.description) {
    description = wd.description;
    descriptionSource = "Wikidata";
  } else {
    const cleanFallback = displayName && !String(displayName).startsWith(`${cleanName} (`) ? `${cleanName} (${displayName})` : displayName || cleanName;
    description = cleanFallback;
    descriptionSource = "Nominatim";
  }

  // 3. Photograph Priority: OpenTripMap -> Wikimedia Commons (P18 / Wikipedia Commons thumb / Commons intitle search)
  let image = null;
  let imageSource = null;

  if (otm.image) {
    image = otm.image;
    imageSource = "OpenTripMap";
  } else if (wd.p18FileUrl) {
    image = wd.p18FileUrl;
    imageSource = "Wikimedia Commons (Wikidata P18)";
  } else if (wiki.thumbnail) {
    image = wiki.thumbnail;
    imageSource = "Wikimedia Commons (Wikipedia)";
  } else {
    const commonsImg = await fetchWikimediaCommonsPhoto(cleanName, cleanCity);
    if (commonsImg) {
      image = commonsImg;
      imageSource = "Wikimedia Commons";
    }
  }

  // 4. Category Priority: Nominatim -> OpenTripMap
  const { category, source: categorySource } = resolveCategory({
    osmType,
    osmClass,
    name: cleanName,
    otmKinds: otm.kinds
  });

  console.log(
    `[DestinationEnrichment] "${cleanName}" (${cleanCity}) -> desc:${descriptionSource}, img:${imageSource || "none"}, cat:${category}(${categorySource})`
  );

  return {
    ...(id ? { id } : {}),
    xid: otm.xid || xid || null,
    name: cleanName,
    description,
    image,
    coordinates: { latitude, longitude },
    latitude,
    longitude,
    category,
    attribution: {
      descriptionSource,
      imageSource,
      coordinatesSource: "OpenStreetMap Nominatim",
      categorySource
    },
    rating: null,
    city: cleanCity
  };
}

/**
 * Formats OpenTripMap address object into a clean human-readable line.
 */
function formatOtmAddress(addr = null) {
  if (!addr || typeof addr !== "object") return null;
  const parts = [addr.road, addr.suburb, addr.city || addr.town || addr.village, addr.state, addr.postcode, addr.country]
    .map((p) => (p ? String(p).trim() : ""))
    .filter(Boolean);
  return parts.length > 0 ? [...new Set(parts)].join(", ") : null;
}

/**
 * Fetches rich place details from OpenTripMap (with Wikipedia / Wikimedia fallback when needed)
 * for on-demand inspection when clicking a card in Itinerary View.
 */
export async function getPlaceRichDetails({ xid = null, name = "", city = "", latitude = null, longitude = null }) {
  const cleanName = String(name || "").trim();
  const cleanCity = String(city || "").trim();
  const latNum = latitude !== null && latitude !== "" ? Number(latitude) : null;
  const lonNum = longitude !== null && longitude !== "" ? Number(longitude) : null;

  const otm = await fetchFromOpenTripMap({
    name: cleanName,
    latitude: Number.isFinite(latNum) ? latNum : null,
    longitude: Number.isFinite(lonNum) ? lonNum : null,
    xid
  });

  let description = otm.fullDescription || otm.description || null;
  let image = otm.image || null;
  let wikipediaUrl = otm.wikipediaUrl || null;
  let source = otm.fullDescription || otm.image ? "OpenTripMap" : null;

  if (!description || !image) {
    const wiki = await fetchFromWikipedia({
      name: cleanName,
      city: cleanCity,
      preferredTitle: otm.wikipediaTitle || null
    });
    if (!description && wiki.description) {
      description = wiki.description;
      source = source || "Wikipedia";
    }
    if (!image && wiki.thumbnail) {
      image = wiki.thumbnail;
    }
  }

  if (!image) {
    image = await fetchWikimediaCommonsPhoto(cleanName, cleanCity);
  }

  const tags = String(otm.kinds || "")
    .split(",")
    .map((k) => k.replace(/_/g, " ").trim())
    .filter((k) => k && !["interesting places", "other"].includes(k.toLowerCase()))
    .slice(0, 6);

  return {
    xid: otm.xid || xid || null,
    name: otm.otmName || cleanName,
    description: description || null,
    image: image || null,
    tags,
    kinds: otm.kinds || null,
    rate: otm.rate ? String(otm.rate) : null,
    address: otm.address || null,
    formattedAddress: formatOtmAddress(otm.address),
    coordinates: {
      latitude: Number.isFinite(latNum) ? latNum : otm.point?.lat ?? null,
      longitude: Number.isFinite(lonNum) ? lonNum : otm.point?.lon ?? null
    },
    wikipediaUrl,
    otmUrl: otm.otmUrl || null,
    wikidata: otm.wikidata || null,
    source: source || "OpenStreetMap"
  };
}

const ALLOWED_IMAGE_PROXY_HOSTS = new Set([
  "upload.wikimedia.org",
  "commons.wikimedia.org",
  "upload.wikipedia.org",
  "en.wikipedia.org",
  "api.opentripmap.com",
  "opentripmap.org"
]);

const IMAGE_PROXY_CACHE = new Map();
const IMAGE_PROXY_CACHE_MAX = 80;
const IMAGE_PROXY_TTL_MS = 15 * 60 * 1000;

function getWikimediaOriginalFromThumb(url) {
  if (!url || !/upload\.wikimedia\.org\/wikipedia\/[^/]+\/thumb\//i.test(url)) return null;
  return url
    .replace(/\/wikipedia\/([^/]+)\/thumb\//i, "/wikipedia/$1/")
    .replace(/\/[^/]+$/, "");
}

async function downloadAllowlistedImage(targetUrl) {
  const parsed = new URL(targetUrl);
  if (!["http:", "https:"].includes(parsed.protocol) || !ALLOWED_IMAGE_PROXY_HOSTS.has(parsed.hostname.toLowerCase())) {
    throw new Error("Disallowed image host.");
  }

  const res = await axios.get(targetUrl, {
    responseType: "arraybuffer",
    headers: {
      ...WIKI_HEADERS,
      Accept: "image/avif,image/webp,image/apng,image/*,*/*;q=0.8"
    },
    maxRedirects: 5,
    timeout: 9000,
    validateStatus: (status) => status >= 200 && status < 300
  });

  const contentType = String(res.headers?.["content-type"] || "").split(";")[0].trim().toLowerCase();
  if (!contentType.startsWith("image/")) {
    throw new Error(`Non-image response (${contentType || "unknown"})`);
  }

  return {
    buffer: Buffer.from(res.data),
    contentType
  };
}

/**
 * Fetches and caches allowlisted landmark photos (Wikimedia / OpenTripMap) server-side
 * with proper Wikimedia User-Agent headers and automatic thumb -> original -> Wikipedia/Commons fallback.
 */
export async function fetchProxiedPlaceImage({ url = "", name = "", city = "" } = {}) {
  const normalized = normalizeWikimediaImageUrl(url);
  const cacheKey = `${normalized || ""}|${name}|${city}`;
  const cached = IMAGE_PROXY_CACHE.get(cacheKey);
  if (cached && Date.now() - cached.ts < IMAGE_PROXY_TTL_MS) {
    return { buffer: cached.buffer, contentType: cached.contentType };
  }

  const candidates = [];
  if (normalized) {
    candidates.push(normalized);
    const orig = getWikimediaOriginalFromThumb(normalized);
    if (orig && orig !== normalized) candidates.push(orig);
  }

  for (const candidate of candidates) {
    try {
      const result = await downloadAllowlistedImage(candidate);
      if (IMAGE_PROXY_CACHE.size >= IMAGE_PROXY_CACHE_MAX) {
        const oldestKey = IMAGE_PROXY_CACHE.keys().next().value;
        IMAGE_PROXY_CACHE.delete(oldestKey);
      }
      IMAGE_PROXY_CACHE.set(cacheKey, { ...result, ts: Date.now() });
      return result;
    } catch {
      // Try next candidate
    }
  }

  // Last-resort lookup by landmark name + city if initial URL expired or failed
  if (name) {
    const wiki = await fetchFromWikipedia({ name, city });
    const commons = wiki.thumbnail || (await fetchWikimediaCommonsPhoto(name, city));
    const fallbackUrl = normalizeWikimediaImageUrl(commons);
    if (fallbackUrl) {
      for (const candidate of [fallbackUrl, getWikimediaOriginalFromThumb(fallbackUrl)].filter(Boolean)) {
        try {
          const result = await downloadAllowlistedImage(candidate);
          if (IMAGE_PROXY_CACHE.size >= IMAGE_PROXY_CACHE_MAX) {
            const oldestKey = IMAGE_PROXY_CACHE.keys().next().value;
            IMAGE_PROXY_CACHE.delete(oldestKey);
          }
          IMAGE_PROXY_CACHE.set(cacheKey, { ...result, ts: Date.now() });
          return result;
        } catch {
          // Try original
        }
      }
    }
  }

  throw new Error("Could not resolve landmark photo.");
}

