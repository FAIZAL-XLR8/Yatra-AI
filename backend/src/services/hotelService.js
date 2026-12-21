import axios from "axios";
import { config } from "../config/env.js";
import { normalizeCityName } from "../utils/cityNormalizer.js";

/**
 * Geocodes a landmark within a destination city using OpenStreetMap Nominatim.
 * 100% FREE. Zero cost, no API key required.
 */
export async function geocodeLandmark(landmark, city = "") {
  if (!landmark || typeof landmark !== "string") return null;

  try {
    const query = city ? `${landmark}, ${city}` : landmark;
    const response = await axios.get("https://nominatim.openstreetmap.org/search", {
      params: { q: query, format: "json", limit: 1 },
      headers: { "User-Agent": "YatraAI/1.0 (travel-planner-app; contact@yatra.ai)" },
      timeout: 5000
    });

    const results = response.data;
    if (!Array.isArray(results) || results.length === 0) return null;

    return {
      latitude: parseFloat(results[0].lat),
      longitude: parseFloat(results[0].lon)
    };
  } catch (error) {
    console.warn(`[HotelService] Nominatim geocoding failed for "${landmark}":`, error.message);
    return null;
  }
}

/**
 * Fetches live hotels, real photos, and real-time INR room rates using LiteAPI v3.0.
 */
export async function searchLiteApiHotels({
  destination,
  landmark = null,
  radiusKm = 6,
  checkin = null,
  checkout = null,
  passengers = 2,
  max = 10
}) {
  const { liteApiKey } = config;
  if (!liteApiKey) {
    throw new Error(
      "Live hotel prices & photos require LITEAPI_KEY in backend/.env (free sandbox key at https://dashboard.liteapi.travel)."
    );
  }

  const headers = {
    "X-API-Key": liteApiKey,
    Accept: "application/json",
    "Content-Type": "application/json"
  };

  const STATE_TO_CITY = {
    kerala: "Kochi",
    kashmir: "Srinagar",
    ladakh: "Leh",
    andaman: "Port Blair",
    sikkim: "Gangtok",
    rajasthan: "Jaipur"
  };
  const canonicalCity = normalizeCityName(destination);
  const resolvedCity = STATE_TO_CITY[canonicalCity.toLowerCase()] || canonicalCity;

  let params = { countryCode: "IN", cityName: resolvedCity, limit: 50 };
  if (landmark) {
    const coords = await geocodeLandmark(landmark, resolvedCity);
    if (coords) {
      params = {
        latitude: coords.latitude,
        longitude: coords.longitude,
        radius: Math.max(1000, (Number(radiusKm) || 6) * 1000),
        limit: 50
      };
    }
  }

  // 1. Fetch hotel metadata (if cityName is used without landmark, prefer geo-radius when cityName yields few hotels)
  let rawHotels = [];
  if (!landmark) {
    const cityCoords = await geocodeLandmark(resolvedCity, "India");
    if (cityCoords) {
      const geoRes = await axios.get("https://api.liteapi.travel/v3.0/data/hotels", {
        headers,
        params: {
          latitude: cityCoords.latitude,
          longitude: cityCoords.longitude,
          radius: 20000,
          limit: 50
        },
        timeout: 12000
      });
      rawHotels = geoRes.data?.data || [];
    }
  }

  if (rawHotels.length === 0) {
    const metaRes = await axios.get("https://api.liteapi.travel/v3.0/data/hotels", {
      headers,
      params,
      timeout: 12000
    });
    rawHotels = metaRes.data?.data || [];
  }

  if (rawHotels.length === 0) {
    throw new Error(`No hotels found on LiteAPI for "${destination}".`);
  }

  const candidateIds = rawHotels.slice(0, 25).map((h) => h.id).filter(Boolean);

  // 2. Fetch live INR room rates for those hotel IDs (always fresh, never cached in Neo4j)
  const defaultCheckin = new Date(Date.now() + 30 * 86400000).toISOString().split("T")[0];
  const checkinDate =
    checkin && /^\d{4}-\d{2}-\d{2}$/.test(String(checkin)) && new Date(checkin) > new Date()
      ? String(checkin)
      : defaultCheckin;
  const checkinMs = new Date(`${checkinDate}T00:00:00Z`).getTime();
  const defaultCheckout = new Date(checkinMs + 86400000).toISOString().split("T")[0];
  const checkoutDate =
    checkout && /^\d{4}-\d{2}-\d{2}$/.test(String(checkout)) && new Date(checkout) > new Date(checkinDate)
      ? String(checkout)
      : defaultCheckout;

  const fetchRatesForIds = async (ids) => {
    if (!ids.length) return [];
    const ratesRes = await axios.post(
      "https://api.liteapi.travel/v3.0/hotels/rates",
      {
        hotelIds: ids,
        checkin: checkinDate,
        checkout: checkoutDate,
        currency: "INR",
        guestNationality: "IN",
        occupancies: [{ adults: Math.max(1, Number(passengers) || 2), children: [] }],
        roomMapping: false
      },
      { headers, timeout: 15000 }
    );
    return ratesRes.data?.data || [];
  };

  let ratesList = await fetchRatesForIds(candidateIds);

  // If geo-radius batch returned no available rates, retry using cityName lookup
  if (ratesList.length === 0 && !landmark) {
    const cityRes = await axios.get("https://api.liteapi.travel/v3.0/data/hotels", {
      headers,
      params: { countryCode: "IN", cityName: resolvedCity, limit: 30 },
      timeout: 12000
    });
    const cityHotels = cityRes.data?.data || [];
    if (cityHotels.length > 0) {
      rawHotels = cityHotels;
      ratesList = await fetchRatesForIds(cityHotels.slice(0, 25).map((h) => h.id).filter(Boolean));
    }
  }
  const rateByHotelId = new Map();

  for (const r of ratesList) {
    const firstRoomType = r.roomTypes?.[0];
    const amount =
      firstRoomType?.offerRetailRate?.amount ??
      firstRoomType?.rates?.[0]?.retailRate?.total?.[0]?.amount ??
      null;
    if (r.hotelId && amount) {
      rateByHotelId.set(r.hotelId, Math.round(Number(amount)));
    }
  }

  // 3. Merge metadata + live rates (strictly skip hotels without a real live rate)
  const results = [];
  for (const h of rawHotels) {
    if (results.length >= max) break;
    const livePrice = rateByHotelId.get(h.id);
    if (!livePrice) continue;

    results.push({
      hotelId: h.id,
      id: h.id,
      name: h.name,
      city: h.city || destination,
      area: h.address || h.city || destination,
      location: h.address ? `${h.address}, ${h.city || destination}` : (h.city || destination),
      geoCode: {
        latitude: h.latitude ? Number(h.latitude) : null,
        longitude: h.longitude ? Number(h.longitude) : null
      },
      starRating: h.stars ? Number(h.stars) : null,
      rating: h.rating ? Number(h.rating) : (h.stars ? Number(h.stars) : null),
      image: h.main_photo || h.thumbnail || null,
      pricePerNightInr: livePrice,
      pricePerNight: livePrice,
      totalPriceInr: livePrice,
      providerReference: "LITEAPI",
      landmarkContext: landmark ? { landmark, radiusKm } : null
    });
  }

  if (results.length === 0) {
    throw new Error(`LiteAPI returned hotels for "${destination}", but no live room rates were available.`);
  }

  return results;
}

/**
 * Unified Hotel Discovery entry point (Node 3A).
 * Strictly uses LiteAPI v3.0 for live hotel names, INR prices, and real photos.
 */
export async function searchHotels({
  destination,
  landmark = null,
  radiusKm = 6,
  checkin = null,
  checkout = null,
  passengers = 2,
  max = 20
}) {
  const canonicalDestination = normalizeCityName(destination);
  if (!canonicalDestination) {
    throw new Error("destination is required for hotel search.");
  }

  return await searchLiteApiHotels({
    destination: canonicalDestination,
    landmark: landmark && typeof landmark === "string" ? landmark.trim() : null,
    radiusKm,
    checkin,
    checkout,
    passengers,
    max
  });
}
