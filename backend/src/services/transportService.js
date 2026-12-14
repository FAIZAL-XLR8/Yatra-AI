import { searchFlights } from "./flightService.js";
import { searchTrains } from "./trainService.js";
import { normalizeCityName } from "../utils/cityNormalizer.js";

/**
 * Phase 1: Transport Search Fan-Out / Fan-In
 * Validates normalized inputs and runs live flight search and live train search
 * concurrently using Promise.allSettled.
 * Never discards successful results from one branch when the other branch fails.
 *
 * @param {Object} params
 * @param {string} params.origin - Origin city or station/airport code.
 * @param {string} params.destination - Destination city or station/airport code.
 * @param {string} params.departureDate - YYYY-MM-DD.
 * @param {number} [params.passengers=1] - Number of passengers.
 * @returns {Promise<{
 *   origin: string,
 *   destination: string,
 *   flightResults: Array,
 *   trainResults: Array,
 *   flightError: string|null,
 *   trainError: string|null,
 *   flightStatus: string,
 *   trainStatus: string
 * }>}
 */
export async function searchTransport({ origin, destination, departureDate, passengers = 1 }) {
  const normalizedOrigin = normalizeCityName(origin);
  const normalizedDestination = normalizeCityName(destination);

  if (!normalizedOrigin || !normalizedDestination || !departureDate) {
    throw new Error("origin, destination, and departureDate are required for transport search.");
  }

  if (normalizedOrigin.toLowerCase() === normalizedDestination.toLowerCase()) {
    throw new Error("Origin and destination cities cannot be the same.");
  }

  // Fan-Out: Execute flight search and train search concurrently
  const [flightsOutcome, trainsOutcome] = await Promise.allSettled([
    searchFlights({
      origin: normalizedOrigin,
      destination: normalizedDestination,
      departureDate,
      passengers
    }),
    searchTrains({
      origin: normalizedOrigin,
      destination: normalizedDestination,
      departureDate,
      passengers
    })
  ]);

  const flightResults =
    flightsOutcome.status === "fulfilled" && Array.isArray(flightsOutcome.value)
      ? flightsOutcome.value.slice(0, 10)
      : [];

  const flightError =
    flightsOutcome.status === "rejected"
      ? flightsOutcome.reason?.message || String(flightsOutcome.reason)
      : null;

  if (flightError) {
    console.error("[TransportService] Flight search branch failed:", flightError);
  }

  const trainResults =
    trainsOutcome.status === "fulfilled" && Array.isArray(trainsOutcome.value)
      ? trainsOutcome.value.slice(0, 10)
      : [];

  const trainError =
    trainsOutcome.status === "rejected"
      ? trainsOutcome.reason?.message || String(trainsOutcome.reason)
      : null;

  if (trainError) {
    console.error("[TransportService] Train search branch failed:", trainError);
  }

  return {
    origin: normalizedOrigin,
    destination: normalizedDestination,
    flightResults,
    trainResults,
    flightError,
    trainError,
    flightStatus: flightError ? "error" : flightResults.length > 0 ? "success" : "empty",
    trainStatus: trainError ? "error" : trainResults.length > 0 ? "success" : "empty"
  };
}
