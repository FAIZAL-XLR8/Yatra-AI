import axios from "axios";
import { config } from "../config/env.js";
import { resolveIataCode } from "./iataResolver.js";
import { normalizeCityName } from "../utils/cityNormalizer.js";

/**
 * Formats LiteAPI v3.0 duration (`{ iso8601, minutes }` or string) into `"Xh Ym"`.
 */
function formatLiteApiDuration(totalDuration, legDurations) {
  const raw = totalDuration ?? legDurations?.[0]?.duration;
  if (typeof raw === "string" && raw.trim()) return raw.trim();

  const mins = Number(raw?.minutes);
  if (Number.isFinite(mins) && mins > 0) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return h > 0 ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}m`;
  }

  return "1h 15m";
}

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

    const dataArr = Array.isArray(response.data?.data) ? response.data.data : [];
    // LiteAPI v3.0 returns wrapper items containing `journeys[]`
    const journeys = dataArr.flatMap((entry) =>
      Array.isArray(entry?.journeys) ? entry.journeys : [entry]
    );

    const normalized = [];

    for (let i = 0; i < journeys.length && normalized.length < 10; i++) {
      const journey = journeys[i];
      const offer =
        journey?.cheapestOffer ||
        (Array.isArray(journey?.offers) ? journey.offers[0] : null) ||
        journey;

      const slices = Array.isArray(journey?.slices)
        ? journey.slices
        : Array.isArray(journey?.itineraries)
        ? journey.itineraries
        : [];
      const segments = Array.isArray(journey?.segments)
        ? journey.segments
        : Array.isArray(slices[0]?.segments)
        ? slices[0].segments
        : [];

      if (segments.length === 0) continue;

      const firstSeg = segments[0];
      const lastSeg = segments[segments.length - 1];

      const carrierCode =
        firstSeg.carrier?.marketingCode ||
        firstSeg.carrier?.operatingCode ||
        firstSeg.carrier?.iataCode ||
        firstSeg.carrierCode ||
        "FL";
      const airline =
        firstSeg.carrier?.marketingName ||
        firstSeg.carrier?.operatingName ||
        firstSeg.carrier?.name ||
        firstSeg.airline ||
        carrierCode;
      const rawNum = String(
        firstSeg.flight?.marketingNumber ||
          firstSeg.flight?.operatingNumber ||
          firstSeg.flightNumber ||
          firstSeg.number ||
          ""
      ).trim();
      const flightNumber = rawNum.startsWith(carrierCode) ? rawNum : `${carrierCode} ${rawNum}`.trim();

      const depRaw = firstSeg.departureTime || firstSeg.departure?.at || "";
      const arrRaw = lastSeg.arrivalTime || lastSeg.arrival?.at || "";
      const depTime = depRaw.match(/\d{2}:\d{2}/)?.[0] || depRaw;
      const arrTime = arrRaw.match(/\d{2}:\d{2}/)?.[0] || arrRaw;

      const rawPrice =
        offer?.pricing?.display?.perPassenger?.adult?.total ??
        offer?.pricing?.display?.total ??
        offer?.pricing?.total ??
        offer?.totalAmount ??
        offer?.price?.total ??
        offer?.price ??
        0;
      const priceInr = Math.round(Number(rawPrice));
      const duration = formatLiteApiDuration(
        journey?.totalDuration ?? slices[0]?.duration ?? offer?.duration,
        journey?.legDurations
      );
      const stops = Math.max(0, segments.length - 1);
      const cabin =
        offer?.segmentFares?.[0]?.cabinClass ||
        offer?.fare?.cabin ||
        firstSeg.cabin ||
        "ECONOMY";

      normalized.push({
        id: String(offer?.offerId || journey?.journeyKey || offer?.id || `LA-${carrierCode}-${i}`),
        type: "FLIGHT",
        providerReference: "LITEAPI",
        carrier: carrierCode,
        code: carrierCode,
        operatorName: airline,
        airline,
        identifier: flightNumber,
        flightNumber,
        flightNo: flightNumber,
        origin: firstSeg.originCode || originIata,
        destination: lastSeg.destinationCode || destIata,
        from: firstSeg.originCode || originIata,
        to: lastSeg.destinationCode || destIata,
        departureTime: depRaw,
        arrivalTime: arrRaw,
        departure: depTime,
        arrival: arrTime,
        duration,
        stops,
        priceInr,
        price: priceInr,
        cabinClass: String(cabin).toUpperCase()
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
