import axios from "axios";
import { config } from "../config/env.js";
import { resolveIataCode } from "./iataResolver.js";
import { normalizeCityName } from "../utils/cityNormalizer.js";

/**
 * Search live flights via LiteAPI v3.0 (Nuitée Connect) using LITEAPI_KEY.
 */
async function searchFlightsViaLiteApi({ originIata, destIata, departureDate, passengers = 1 }) {
  const { liteApiKey } = config;
  if (!liteApiKey) return [];

  try {
    const response = await axios.post(
      "https://api.liteapi.travel/v3.0/flights/rates",
      {
        legs: [
          {
            origin: originIata,
            destination: destIata,
            date: departureDate
          }
        ],
        adults: Math.max(1, Number(passengers) || 1),
        currency: "INR"
      },
      {
        headers: {
          "X-API-Key": liteApiKey,
          Accept: "application/json",
          "Content-Type": "application/json"
        },
        timeout: 20000
      }
    );

    const offers = response.data?.data || [];
    const normalized = [];

    for (let i = 0; i < offers.length && normalized.length < 10; i++) {
      const offer = offers[i];
      const slices = Array.isArray(offer.slices)
        ? offer.slices
        : Array.isArray(offer.itineraries)
        ? offer.itineraries
        : [];
      const firstSlice = slices[0];
      const segments = Array.isArray(firstSlice?.segments) ? firstSlice.segments : [];
      if (segments.length === 0) continue;

      const firstSeg = segments[0];
      const lastSeg = segments[segments.length - 1];

      const carrierCode = firstSeg.carrier?.iataCode || firstSeg.carrierCode || "FL";
      const airline = firstSeg.carrier?.name || firstSeg.airline || carrierCode;
      const rawNum = firstSeg.flightNumber || firstSeg.number || "";
      const flightNumber = rawNum.startsWith(carrierCode) ? rawNum : `${carrierCode} ${rawNum}`.trim();

      const depRaw = firstSeg.departureTime || firstSeg.departure?.at || "";
      const arrRaw = lastSeg.arrivalTime || lastSeg.arrival?.at || "";
      const depTime = depRaw.match(/\d{2}:\d{2}/)?.[0] || depRaw;
      const arrTime = arrRaw.match(/\d{2}:\d{2}/)?.[0] || arrRaw;

      const rawPrice =
        offer.pricing?.display?.total ??
        offer.pricing?.total ??
        offer.totalAmount ??
        offer.price?.total ??
        offer.price ??
        0;
      const priceInr = Math.round(Number(rawPrice));
      const duration = firstSlice?.duration || offer.duration || "1h 15m";
      const stops = Math.max(0, segments.length - 1);

      normalized.push({
        id: String(offer.offerId || offer.id || `LA-${carrierCode}-${i}`),
        type: "FLIGHT",
        providerReference: "LITEAPI",
        carrier: carrierCode,
        code: carrierCode,
        operatorName: airline,
        airline,
        identifier: flightNumber,
        flightNumber,
        flightNo: flightNumber,
        origin: originIata,
        destination: destIata,
        from: originIata,
        to: destIata,
        departureTime: depRaw,
        arrivalTime: arrRaw,
        departure: depTime,
        arrival: arrTime,
        duration,
        stops,
        priceInr,
        price: priceInr,
        cabinClass: (firstSeg.cabin || "ECONOMY").toUpperCase()
      });
    }

    return normalized;
  } catch (error) {
    const msg = error.response?.data?.error?.message || error.response?.data?.message || error.message;
    console.error(`[FlightService] LiteAPI flights failed for ${originIata}->${destIata}:`, msg);
    throw new Error(`LiteAPI Flights error (${originIata}->${destIata}): ${msg}`);
  }
}

/**
 * Search live flights via Google Flights2 RapidAPI using RAPID_API_KEY.
 */
async function searchFlightsViaRapidApi({ originIata, destIata, departureDate, passengers = 1 }) {
  const { rapidApiKey } = config;
  if (!rapidApiKey) return [];

  try {
    const response = await axios.get("https://google-flights2.p.rapidapi.com/api/v1/searchFlights", {
      headers: {
        "X-RapidAPI-Key": rapidApiKey,
        "X-RapidAPI-Host": "google-flights2.p.rapidapi.com"
      },
      params: {
        departure_id: originIata,
        arrival_id: destIata,
        outbound_date: departureDate,
        adults: String(Math.max(1, Number(passengers) || 1)),
        currency: "INR",
        travel_class: "ECONOMY"
      },
      timeout: 25000
    });

    const itineraries = response.data?.data?.itineraries || {};
    const combined = [
      ...(Array.isArray(itineraries.topFlights) ? itineraries.topFlights : []),
      ...(Array.isArray(itineraries.otherFlights) ? itineraries.otherFlights : [])
    ];

    const normalized = [];
    for (let i = 0; i < combined.length && normalized.length < 10; i++) {
      const offer = combined[i];
      const segments = Array.isArray(offer.flights) ? offer.flights : [];
      if (segments.length === 0) continue;

      const firstSeg = segments[0];
      const lastSeg = segments[segments.length - 1];
      const airline = firstSeg.airline || "Airline";
      const flightNumber = firstSeg.flight_number || airline.slice(0, 2).toUpperCase();
      const carrierCode = flightNumber.split(" ")[0] || airline.slice(0, 2).toUpperCase();

      const depRaw = firstSeg.departure_airport?.time || offer.departure_time || "";
      const arrRaw = lastSeg.arrival_airport?.time || offer.arrival_time || "";
      const depTime = depRaw.match(/\d{2}:\d{2}/)?.[0] || depRaw;
      const arrTime = arrRaw.match(/\d{2}:\d{2}/)?.[0] || arrRaw;

      const priceInr = Math.round(Number(offer.price || 0));
      const durationText = offer.duration?.text || "1h 15m";
      const stops = Math.max(
        typeof offer.stops === "number" ? offer.stops : 0,
        Math.max(0, segments.length - 1),
        Array.isArray(offer.layovers) ? offer.layovers.length : 0
      );

      normalized.push({
        id: `GF-${carrierCode}-${i}-${flightNumber.replace(/\s+/g, "")}`,
        type: "FLIGHT",
        providerReference: "RAPIDAPI_GOOGLE_FLIGHTS",
        carrier: carrierCode,
        code: carrierCode,
        operatorName: airline,
        airline,
        identifier: flightNumber,
        flightNumber,
        flightNo: flightNumber,
        origin: originIata,
        destination: destIata,
        from: originIata,
        to: destIata,
        departureTime: depRaw,
        arrivalTime: arrRaw,
        departure: depTime,
        arrival: arrTime,
        duration: durationText,
        stops,
        priceInr,
        price: priceInr,
        cabinClass: "ECONOMY"
      });
    }

    return normalized;
  } catch (error) {
    const msg = error.response?.data?.message || error.message;
    console.error(`[FlightService] RapidAPI Google Flights2 failed for ${originIata}->${destIata}:`, msg);
    throw new Error(`Google Flights2 API error (${originIata}->${destIata}): ${msg}`);
  }
}

export async function searchFlights({ origin, destination, departureDate, passengers = 1 }) {
  const normalizedOrigin = normalizeCityName(origin);
  const normalizedDestination = normalizeCityName(destination);
  const originIata = await resolveIataCode(normalizedOrigin);
  const destIata = await resolveIataCode(normalizedDestination);

  if (!originIata || !destIata) {
    throw new Error(`Unable to resolve airport IATA code for "${normalizedOrigin || origin}" or "${normalizedDestination || destination}".`);
  }

  if (originIata === destIata) {
    return [];
  }

  // 1. Primary: LiteAPI v3.0 Flights
  if (config.liteApiKey) {
    try {
      const liteResults = await searchFlightsViaLiteApi({ originIata, destIata, departureDate, passengers });
      if (liteResults.length > 0) return liteResults;
    } catch (liteErr) {
      if (!config.rapidApiKey) throw liteErr;
      console.warn(`[FlightService] LiteAPI flights unavailable (${liteErr.message}), trying RapidAPI Google Flights2...`);
    }
  }

  // 2. Fallback: RapidAPI Google Flights2
  if (config.rapidApiKey) {
    return await searchFlightsViaRapidApi({ originIata, destIata, departureDate, passengers });
  }

  throw new Error("Flight API unavailable: please set LITEAPI_KEY or RAPID_API_KEY in backend/.env.");
}
