import axios from "axios";
import { config } from "../config/env.js";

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
export async function searchLiteApiHotels({ destination, landmark = null, radiusKm = 6, max = 10 }) {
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

  let params = { countryCode: "IN", cityName: destination, limit: Math.min(20, max * 2) };
  if (landmark) {
    const coords = await geocodeLandmark(landmark, destination);
    if (coords) {
      params = {
        latitude: coords.latitude,
        longitude: coords.longitude,
        radius: Math.max(1000, (Number(radiusKm) || 6) * 1000),
        limit: Math.min(20, max * 2)
      };
    }
  }

  // 1. Fetch hotel metadata (names, photos, coordinates, star ratings)
  const metaRes = await axios.get("https://api.liteapi.travel/v3.0/data/hotels", {
    headers,
    params,
    timeout: 12000
  });

  const rawHotels = metaRes.data?.data || [];
  if (rawHotels.length === 0) {
    throw new Error(`No hotels found on LiteAPI for "${destination}".`);
  }

  const candidateIds = rawHotels.slice(0, 15).map((h) => h.id).filter(Boolean);

  // 2. Fetch live INR room rates for those hotel IDs
  const checkinDate = new Date(Date.now() + 7 * 86400000).toISOString().split("T")[0];
  const checkoutDate = new Date(Date.now() + 8 * 86400000).toISOString().split("T")[0];

  const ratesRes = await axios.post(
    "https://api.liteapi.travel/v3.0/hotels/rates",
    {
      hotelIds: candidateIds,
      checkin: checkinDate,
      checkout: checkoutDate,
      currency: "INR",
      guestNationality: "IN",
      occupancies: [{ adults: 2, children: [] }],
      roomMapping: true
    },
    { headers, timeout: 15000 }
  );

  const ratesList = ratesRes.data?.data || [];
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
export async function searchHotels({ destination, landmark = null, radiusKm = 6, max = 20 }) {
  if (!destination) {
    throw new Error("destination is required for hotel search.");
  }

  return await searchLiteApiHotels({
    destination,
    landmark: landmark && typeof landmark === "string" ? landmark.trim() : null,
    radiusKm,
    max
  });
}
