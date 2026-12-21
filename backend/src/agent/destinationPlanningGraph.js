import crypto from "crypto";
import axios from "axios";
import { StateGraph, START, END, MemorySaver, interrupt } from "@langchain/langgraph";
import { ChatGroq } from "@langchain/groq";
import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import { DestinationPlanningState } from "./state.js";
import { config as envConfig } from "../config/env.js";
import { normalizeCityName } from "../utils/cityNormalizer.js";
import { searchFlights } from "../services/flightService.js";
import { searchTrains, getLiveTrainFare } from "../services/trainService.js";
import { searchHotels, geocodeLandmark } from "../services/hotelService.js";
import { getOsrmTableMatrix, isValidCoordinate } from "../services/osrmService.js";
import {
  checkCityGraphInNeo4j,
  saveInitialCityGraphInNeo4j,
  createTemporaryHotelGraphInNeo4j,
  readTemporaryGraphMatricesFromNeo4j,
  deleteTemporaryHotelGraphInNeo4j
} from "../services/cityGraphNeo4jService.js";
import { solveExactBitmaskTsp } from "../services/tspSolver.js";
import { enrichDestination, discoverPopularPlacesViaOpenTripMap } from "../services/destinationEnrichmentService.js";
import { getNeo4jSession } from "../config/neo4j.js";

/**
 * Validates and normalizes mandatory search inputs BEFORE executing parallel flight/train searches.
 */
export function validatePlanningInputs({
  origin,
  destination,
  selectedCity,
  departureDate,
  passengers = 1
}) {
  const normalizedOrigin = normalizeCityName(origin);
  const normalizedDestination = normalizeCityName(selectedCity || destination);

  if (!normalizedOrigin) {
    throw new Error("Origin city is required before starting trip planning.");
  }
  if (!normalizedDestination) {
    throw new Error("Destination city is required before starting trip planning.");
  }
  if (normalizedOrigin.toLowerCase() === normalizedDestination.toLowerCase()) {
    throw new Error("Origin and destination cities cannot be the same.");
  }
  if (!departureDate || !/^\d{4}-\d{2}-\d{2}$/.test(String(departureDate).trim())) {
    throw new Error("A valid departureDate (YYYY-MM-DD) is required before searching flights and trains.");
  }
  const pax = Number(passengers) || 1;
  if (pax < 1) {
    throw new Error("Passenger count must be at least 1.");
  }

  return {
    origin: normalizedOrigin,
    selectedCity: normalizedDestination,
    departureDate: String(departureDate).trim(),
    passengers: pax
  };
}

function createStreamingGroqModel() {
  if (!envConfig.groqApiKey) return null;
  return new ChatGroq({
    apiKey: envConfig.groqApiKey,
    model: "openai/gpt-oss-20b",
    temperature: 0.2,
    streaming: true
  });
}

/**
 * Discovers top N real destinations in a normalized city via OpenStreetMap Nominatim
 * and enriches all N in parallel via Promise.all().
 * Never fabricates destinations, coordinates, or ratings.
 */
export async function discoverTopDestinationsReal(city, travelPreferences = {}) {
  const canonicalCity = normalizeCityName(city);
  const count = Math.min(8, Math.max(5, Number(travelPreferences.numberOfDestinations) || 8));
  const theme = String(travelPreferences.travelTheme || "Heritage and Forts").trim();

  // 1. Geocode the city center first to bound landmark searches within ~35 km
  let viewboxParam = null;
  let cityLat = null;
  let cityLon = null;
  try {
    const centerRes = await axios.get("https://nominatim.openstreetmap.org/search", {
      params: { q: `${canonicalCity}, India`, format: "json", limit: 1 },
      headers: { "User-Agent": "YatraAI/1.0 (contact@yatra.ai)" },
      timeout: 7000
    });
    if (centerRes.data?.[0]?.lat && centerRes.data?.[0]?.lon) {
      cityLat = parseFloat(centerRes.data[0].lat);
      cityLon = parseFloat(centerRes.data[0].lon);
      viewboxParam = `${cityLon - 0.35},${cityLat + 0.35},${cityLon + 0.35},${cityLat - 0.35}`;
    }
  } catch {
    // Continue without viewbox if center lookup fails
  }

  // 2. Build clean landmark queries tailored to travelTheme
  const themeLower = theme.toLowerCase();
  const primaryQueries = [];
  if (themeLower.includes("fort") || themeLower.includes("heritage") || themeLower.includes("history")) {
    primaryQueries.push(
      `fort in ${canonicalCity}`,
      `museum in ${canonicalCity}`,
      `monument in ${canonicalCity}`,
      `temple in ${canonicalCity}`,
      `palace in ${canonicalCity}`,
      `church in ${canonicalCity}`
    );
  } else if (themeLower.includes("beach") || themeLower.includes("coast")) {
    primaryQueries.push(`beach in ${canonicalCity}`, `fort in ${canonicalCity}`, `church in ${canonicalCity}`, `museum in ${canonicalCity}`, `temple in ${canonicalCity}`);
  } else if (themeLower.includes("spiritual") || themeLower.includes("temple")) {
    primaryQueries.push(`temple in ${canonicalCity}`, `ghat in ${canonicalCity}`, `church in ${canonicalCity}`, `monument in ${canonicalCity}`, `ashram in ${canonicalCity}`);
  } else {
    primaryQueries.push(`tourist attraction in ${canonicalCity}`, `fort in ${canonicalCity}`, `museum in ${canonicalCity}`, `temple in ${canonicalCity}`, `monument in ${canonicalCity}`);
  }

  const secondaryQueries = [
    `tourist attraction in ${canonicalCity}`,
    `memorial in ${canonicalCity}`,
    `park in ${canonicalCity}`,
    `garden in ${canonicalCity}`,
    `zoo in ${canonicalCity}`,
    `lake in ${canonicalCity}`
  ];

  const citySlug = canonicalCity.toLowerCase().replace(/\W/g, "_");
  const seenNames = new Set();
  const candidates = [];
  const skipGeneric = new Set(["temple", "church", "museum", "fort", "palace", "beach", "park", "garden", "tourist boats", "india tourism"]);
  const excludeTypes = new Set(["restaurant", "cafe", "fast_food", "bar", "pub", "hotel", "guest_house", "hostel", "bakery", "shop", "supermarket"]);

  // 2A. Prefer popular rated landmarks via OpenTripMap radius around the Nominatim city center
  if (cityLat !== null && cityLon !== null) {
    const otmPlaces = await discoverPopularPlacesViaOpenTripMap({
      latitude: cityLat,
      longitude: cityLon,
      limit: 20
    });
    for (const p of otmPlaces) {
      if (candidates.length >= count) break;
      const cleanName = String(p.name || "").trim();
      if (!cleanName || cleanName.length < 4 || seenNames.has(cleanName.toLowerCase())) continue;
      if (cleanName.toLowerCase() === canonicalCity.toLowerCase() || skipGeneric.has(cleanName.toLowerCase())) continue;
      seenNames.add(cleanName.toLowerCase());
      candidates.push({
        item: { type: p.kinds || "", class: "tourism", display_name: `${cleanName}, ${canonicalCity}, India`, extratags: {} },
        xid: p.xid,
        name: cleanName,
        lat: Number(p.point.lat),
        lon: Number(p.point.lon)
      });
    }
  }

  // 2B. Supplement / fallback via OpenStreetMap Nominatim (prioritizing items that have Wikipedia/Wikidata tags)
  async function collectFromQueries(queryList) {
    const responses = await Promise.allSettled(
      queryList.map((q) =>
        axios.get("https://nominatim.openstreetmap.org/search", {
          params: {
            q,
            format: "json",
            limit: 8,
            extratags: 1,
            ...(viewboxParam ? { viewbox: viewboxParam, bounded: 1 } : {})
          },
          headers: { "User-Agent": "YatraAI/1.0 (contact@yatra.ai)" },
          timeout: 9000
        })
      )
    );

    const buckets = responses
      .filter((r) => r.status === "fulfilled" && Array.isArray(r.value?.data))
      .map((r) => r.value.data);

    const rawItems = [];
    const maxLen = Math.max(0, ...buckets.map((b) => b.length));
    for (let i = 0; i < maxLen; i++) {
      for (const b of buckets) {
        if (b[i]) rawItems.push(b[i]);
      }
    }

    // Sort Nominatim items so landmarks with Wikipedia/Wikidata tags come BEFORE untagged neighborhood spots
    rawItems.sort((a, b) => {
      const scoreA = (a?.extratags?.wikipedia ? 2 : 0) + (a?.extratags?.wikidata ? 1 : 0);
      const scoreB = (b?.extratags?.wikipedia ? 2 : 0) + (b?.extratags?.wikidata ? 1 : 0);
      return scoreB - scoreA;
    });

    for (const item of rawItems) {
      if (candidates.length >= count) break;
      const name = item.display_name?.split(",")[0]?.trim();
      const lat = parseFloat(item.lat);
      const lon = parseFloat(item.lon);

      if (!name || name.length < 4 || seenNames.has(name.toLowerCase())) continue;
      if (name.toLowerCase() === canonicalCity.toLowerCase() || skipGeneric.has(name.toLowerCase())) continue;
      if (excludeTypes.has(String(item.type || "").toLowerCase())) continue;
      if (/tourism development|office|assembly constituency|district|udupi|sweet/i.test(name)) continue;
      if (!isValidCoordinate(lat, lon)) continue;

      if (cityLat !== null && cityLon !== null) {
        const approxDeg = Math.hypot(lat - cityLat, lon - cityLon);
        if (approxDeg > 0.45) continue;
      }

      seenNames.add(name.toLowerCase());
      candidates.push({ item, xid: null, name, lat, lon });
    }
  }

  if (candidates.length < count) {
    await collectFromQueries(primaryQueries);
  }
  if (candidates.length < count) {
    await collectFromQueries(secondaryQueries);
  }

  if (candidates.length < count) {
    throw new Error(
      `Destination discovery found only ${candidates.length} valid real destinations for "${canonicalCity}", fewer than the required ${count}.`
    );
  }

  // Enrich all N destinations in bounded batches of 4 to avoid OpenTripMap / Wikimedia rate throttling
  const selectedCandidates = candidates.slice(0, count);
  const enriched = [];
  const batchSize = 4;
  for (let start = 0; start < selectedCandidates.length; start += batchSize) {
    const batch = selectedCandidates.slice(start, start + batchSize);
    const batchResults = await Promise.all(
      batch.map(({ item, xid, name, lat, lon }, batchIdx) => {
        const idx = start + batchIdx;
        const slug = name.toLowerCase().replace(/[^\w]/g, "_").slice(0, 22);
        return enrichDestination({
          id: `${citySlug}_${slug}_${idx + 1}`,
          xid,
          name,
          city: canonicalCity,
          country: "India",
          latitude: lat,
          longitude: lon,
          osmType: item.type,
          osmClass: item.class,
          displayName: item.display_name,
          extratags: item.extratags || {}
        });
      })
    );
    enriched.push(...batchResults);
  }

  return enriched;
}

/**
 * Helper to invoke a streaming LLM cleanly inside a LangGraph node while forwarding `config`
 * so `app.streamEvents(..., { version: "v2" })` emits real token-by-token events.
 */
async function streamLlmNarrative(llmFactory, systemPrompt, userPrompt, fallbackText, runnableConfig) {
  try {
    const model = typeof llmFactory === "function" ? llmFactory() : llmFactory;
    if (!model) return fallbackText;
    const response = await model.invoke(
      [new SystemMessage(systemPrompt), new HumanMessage(userPrompt)],
      runnableConfig
    );
    const content =
      typeof response?.content === "string"
        ? response.content
        : Array.isArray(response?.content)
        ? response.content.map((c) => c?.text || "").join("")
        : "";
    return content.trim() || fallbackText;
  } catch (err) {
    console.warn("[DestinationPlanningGraph] Streaming LLM summary fallback:", err.message);
    return fallbackText;
  }
}

/**
 * Builds the unified compiled LangGraph StateGraph for Yatra AI Trip Planning:
 *
 * START
 *   ├── flight_search (parallel)
 *   └── train_search  (parallel)
 *          ↓
 *   summarize_transport (real streaming LLM tokens)
 *          ↓
 *   transport_selection_interrupt (HITL Gate #1: interrupt() + Command({ resume }))
 *          ↓
 *   check_existing_city_graph (Neo4j permanent destination graph check)
 *     ├── [exists & complete] ──────────────────────────┐
 *     └── [missing/incomplete] → fetch_top_destinations → build_initial_city_graph
 *                                                       ↓
 *                                                 hotel_search (ALWAYS fresh!)
 *                                                       ↓
 *                                               summarize_hotels (real streaming LLM tokens)
 *                                                       ↓
 *                                          hotel_selection_interrupt (HITL Gate #2)
 *                                                       ↓
 *                                            create_temporary_graph (isolated planningSessionId)
 *                                                       ↓
 *                                          complete_temporary_graph_osrm (OSRM hotel↔dest routes)
 *                                                       ↓
 *                                           optimize_destination_order (Exact Bitmask TSP)
 *                                                       ↓
 *                                              return_itinerary (real streaming LLM summary)
 *                                                       ↓
 *                                            delete_temporary_graph (guaranteed cleanup)
 *                                                       ↓
 *                                                      END
 */
export function buildDestinationPlanningGraph({
  sessionFactory = getNeo4jSession,
  flightSearcher = searchFlights,
  trainSearcher = searchTrains,
  liveTrainFareFetcher = getLiveTrainFare,
  discoverer = discoverTopDestinationsReal,
  hotelSearcher = searchHotels,
  matrixCalculator = getOsrmTableMatrix,
  landmarkGeocoder = geocodeLandmark,
  llmFactory = createStreamingGroqModel,
  checkpointer = new MemorySaver()
} = {}) {
  async function safeCleanupTempGraph(planningSessionId) {
    if (!planningSessionId) return;
    try {
      await deleteTemporaryHotelGraphInNeo4j(planningSessionId, { sessionFactory });
    } catch (cleanupErr) {
      console.error(
        `[DestinationPlanningGraph] Cleanup warning for session "${planningSessionId}":`,
        cleanupErr.message
      );
    }
  }

  // ── Node 1A: Parallel Flight Search ────────────────────────────────────────
  async function flightSearchNode(state) {
    const validated = validatePlanningInputs({
      origin: state.origin,
      selectedCity: state.selectedCity,
      departureDate: state.departureDate,
      passengers: state.passengers
    });

    try {
      const flights = await flightSearcher({
        origin: validated.origin,
        destination: validated.selectedCity,
        departureDate: validated.departureDate,
        passengers: validated.passengers
      });
      const list = Array.isArray(flights) ? flights.slice(0, 10) : [];
      return {
        origin: validated.origin,
        selectedCity: validated.selectedCity,
        flightResults: list,
        flightSearchStatus: list.length > 0 ? "success" : "empty",
        flightError: null,
        stage: "SEARCHING_TRANSPORT"
      };
    } catch (err) {
      return {
        origin: validated.origin,
        selectedCity: validated.selectedCity,
        flightResults: [],
        flightSearchStatus: "error",
        flightError: err.message || "Flight search failed.",
        errors: [`Flight search failed: ${err.message}`],
        stage: "SEARCHING_TRANSPORT"
      };
    }
  }

  // ── Node 1B: Parallel Train Search ─────────────────────────────────────────
  async function trainSearchNode(state) {
    const validated = validatePlanningInputs({
      origin: state.origin,
      selectedCity: state.selectedCity,
      departureDate: state.departureDate,
      passengers: state.passengers
    });

    try {
      const trains = await trainSearcher({
        origin: validated.origin,
        destination: validated.selectedCity,
        departureDate: validated.departureDate,
        passengers: validated.passengers
      });
      const list = Array.isArray(trains) ? trains.slice(0, 10) : [];
      return {
        trainResults: list,
        trainSearchStatus: list.length > 0 ? "success" : "empty",
        trainError: null,
        stage: "SEARCHING_TRANSPORT"
      };
    } catch (err) {
      console.warn("[DestinationPlanningGraph] Train search unavailable:", err.message);
      return {
        trainResults: [],
        trainSearchStatus: "error",
        trainError: err.message || "Train search failed.",
        stage: "SEARCHING_TRANSPORT"
      };
    }
  }

  // ── Node 2: Collect Parallel Transport Results & Stream Real LLM Intro ─────
  async function summarizeTransportNode(state, runnableConfig) {
    const flights = state.flightResults || [];
    const trains = state.trainResults || [];
    const flightErr = state.flightError;
    const trainErr = state.trainError;

    // If BOTH transport searches failed, fail loudly without fabricating options
    if (state.flightSearchStatus === "error" && state.trainSearchStatus === "error") {
      throw new Error(
        `Both flight and train searches failed. Flights: ${flightErr} | Trains: ${trainErr}`
      );
    }

    if (flights.length === 0 && trains.length === 0) {
      const details = [
        flightErr ? `Flights error: ${flightErr}` : "Flights: 0 found",
        trainErr ? `Trains error: ${trainErr}` : "Trains: 0 found"
      ].join(" | ");
      throw new Error(
        `No available flights or trains found from ${state.origin} to ${state.selectedCity} on ${state.departureDate} (${details}).`
      );
    }

    const availableParts = [];
    if (flights.length > 0) availableParts.push(`${flights.length} flight${flights.length > 1 ? "s" : ""}`);
    if (trains.length > 0) availableParts.push(`${trains.length} train${trains.length > 1 ? "s" : ""}`);
    const fallbackMsg = `Found ${availableParts.join(" and ")} from ${state.origin} to ${state.selectedCity} on ${state.departureDate}. Please select your preferred transport option below to continue.`;

    const systemPrompt =
      "You are Yatra AI. Briefly summarize ONLY the available transport options (flights and/or trains with count > 0) in 2 concise sentences without inventing any flight numbers, train numbers, or prices not present in the facts. Never mention unavailable modes or API errors. Prompt the user to select a card below.";
    const userPrompt = JSON.stringify({
      origin: state.origin,
      destination: state.selectedCity,
      departureDate: state.departureDate,
      ...(flights.length > 0 ? { flightsCount: flights.length, cheapestFlightInr: flights[0]?.priceInr ?? null } : {}),
      ...(trains.length > 0 ? { trainsCount: trains.length, cheapestTrainInr: trains[0]?.priceInr ?? null } : {})
    });

    const summary = await streamLlmNarrative(
      llmFactory,
      systemPrompt,
      userPrompt,
      fallbackMsg,
      runnableConfig
    );

    return {
      assistantSummary: summary,
      stage: "AWAITING_TRANSPORT_SELECTION"
    };
  }

  // ── Node 3: HITL Interrupt #1 — Transport Selection ────────────────────────
  async function transportSelectionInterruptNode(state) {
    const selectedTransport = interrupt({
      type: "TRANSPORT_SELECTION",
      threadId: state.threadId,
      planningSessionId: state.planningSessionId,
      origin: state.origin,
      selectedCity: state.selectedCity,
      departureDate: state.departureDate,
      flightResults: state.flightResults || [],
      trainResults: state.trainResults || [],
      flightError: state.flightError || null,
      trainError: state.trainError || null,
      message: `Select your preferred flight or train from ${state.origin} to ${state.selectedCity}.`
    });

    if (!selectedTransport || typeof selectedTransport !== "object") {
      throw new Error("A valid selectedTransport object is required to resume after transport selection.");
    }

    const transportType = String(selectedTransport.type || "").toUpperCase();
    if (!["FLIGHT", "TRAIN"].includes(transportType)) {
      throw new Error("selectedTransport.type must be 'FLIGHT' or 'TRAIN'.");
    }

    let finalTransport = { ...selectedTransport, type: transportType };

    // Optional live IRCTC fare verification on train selection
    if (transportType === "TRAIN" && liveTrainFareFetcher) {
      try {
        const trainNo =
          selectedTransport.trainNo ||
          selectedTransport.trainNumber ||
          (String(selectedTransport.identifier || "").match(/^(\d+)/)?.[1] || null);
        const fromStationCode = selectedTransport.from || selectedTransport.origin;
        const toStationCode = selectedTransport.to || selectedTransport.destination;
        const preferredClass = selectedTransport.travelClass || selectedTransport.fareClass || null;

        if (trainNo && fromStationCode && toStationCode) {
          const fareRes = await liveTrainFareFetcher({
            trainNo,
            fromStationCode,
            toStationCode,
            preferredClass
          });
          if (fareRes?.liveFare) {
            finalTransport = {
              ...finalTransport,
              priceInr: fareRes.liveFare,
              price: fareRes.liveFare,
              fareClass: fareRes.matchedClass || preferredClass,
              isLiveFare: true,
              fareBreakdown: fareRes.fareBreakdown || []
            };
          }
        }
      } catch (err) {
        console.warn("[DestinationPlanningGraph] Live train fare check skipped:", err.message);
      }
    }

    return {
      selectedTransport: finalTransport,
      stage: "TRANSPORT_SELECTED"
    };
  }

  // ── Node 4: Check Permanent Neo4j City Destination Graph ───────────────────
  async function checkExistingCityGraphNode(state) {
    const city = normalizeCityName(state.selectedCity);
    if (!city) {
      throw new Error("selectedCity is required to check the city destination graph.");
    }

    try {
      const check = await checkCityGraphInNeo4j(city, { sessionFactory });
      const requiredNodes = 8;
      const requiredEdgeCount = requiredNodes * (requiredNodes - 1);
      const isComplete =
        Boolean(check.exists) &&
        Array.isArray(check.destinations) &&
        check.destinations.length >= requiredNodes &&
        Array.isArray(check.edges) &&
        check.edges.length >= requiredEdgeCount;

      if (isComplete) {
        // Hydrate any cached Neo4j destinations missing real photos or rich descriptions
        let needsPersist = false;
        const topWithPhotos = await Promise.all(
          check.destinations.slice(0, requiredNodes).map(async (d) => {
            const hasAddressFallback = String(d.description || "").startsWith(`${d.name} (`);
            if (d.image && !hasAddressFallback) return d;

            needsPersist = true;
            const enriched = await enrichDestination({
              id: d.id,
              xid: d.xid || null,
              name: d.name,
              city,
              country: "India",
              latitude: d.latitude,
              longitude: d.longitude,
              displayName: d.description
            });
            return {
              ...d,
              xid: d.xid || enriched.xid || null,
              description: hasAddressFallback ? enriched.description : d.description,
              image: d.image || enriched.image || null,
              category: d.category === "LANDMARK" ? enriched.category : d.category,
              attribution: enriched.attribution
            };
          })
        );

        if (needsPersist) {
          saveInitialCityGraphInNeo4j(
            { city, destinations: topWithPhotos, edges: [] },
            { sessionFactory }
          ).catch(() => {});
        }

        return {
          selectedCity: city,
          existingGraph: true,
          initialGraphCreated: true,
          destinations: topWithPhotos,
          destinationEdges: check.edges,
          stage: "CITY_GRAPH_CHECKED"
        };
      }

      return {
        selectedCity: city,
        existingGraph: false,
        initialGraphCreated: false,
        errors: !check.neo4jAvailable
          ? ["Using live destination discovery and route calculation."]
          : [],
        stage: "CITY_GRAPH_CHECKED"
      };
    } catch (err) {
      console.warn("[DestinationPlanningGraph] City cache check warning:", err.message);
      return {
        selectedCity: city,
        existingGraph: false,
        initialGraphCreated: false,
        errors: ["Using live destination discovery for this session."],
        stage: "CITY_GRAPH_CHECKED"
      };
    }
  }

  // ── Node 5: Discover Top 8 Real Destinations ───────────────────────────────
  async function fetchTopDestinationsNode(state) {
    const top8 = await discoverer(state.selectedCity, {
      ...state.travelPreferences,
      numberOfDestinations: 8
    });
    if (!Array.isArray(top8) || top8.length < 8) {
      throw new Error(
        `Destination discovery returned ${Array.isArray(top8) ? top8.length : 0} destinations for "${state.selectedCity}"; 8 valid destinations are required.`
      );
    }

    const selected = top8.slice(0, 8);
    for (const d of selected) {
      if (!d?.name || !isValidCoordinate(Number(d.latitude), Number(d.longitude))) {
        throw new Error(`Discovered destination "${d?.name || "unknown"}" is missing valid coordinates.`);
      }
    }

    return {
      destinations: selected,
      stage: "DISCOVERING_DESTINATIONS"
    };
  }

  // ── Node 6: Build Permanent Neo4j City Destination Graph (NO hotels!) ──────
  async function buildInitialCityGraphNode(state) {
    const dests = state.destinations || [];
    const errors = [];
    const edges = [];

    if (dests.length < 8) {
      throw new Error(`Cannot build city graph for "${state.selectedCity}": fewer than 8 destinations.`);
    }

    // Calculate real Destination -> Destination OSRM road distance & duration matrix
    const matrix = await matrixCalculator(dests);
    for (let i = 0; i < dests.length; i++) {
      for (let j = 0; j < dests.length; j++) {
        if (i === j) continue;
        const dMeters = matrix.distances?.[i]?.[j];
        const dSecs = matrix.durations?.[i]?.[j];
        if (
          dMeters === null ||
          dMeters === undefined ||
          !Number.isFinite(Number(dMeters)) ||
          dSecs === null ||
          dSecs === undefined ||
          !Number.isFinite(Number(dSecs))
        ) {
          throw new Error(
            `OSRM returned missing/invalid road distance between "${dests[i].name}" and "${dests[j].name}".`
          );
        }
        edges.push({
          fromId: dests[i].id,
          toId: dests[j].id,
          distanceMeters: Math.round(Number(dMeters)),
          durationSeconds: Math.round(Number(dSecs)),
          calculatedAt: matrix.calculatedAt,
          provider: matrix.provider || "OSRM"
        });
      }
    }

    try {
      await saveInitialCityGraphInNeo4j(
        {
          city: state.selectedCity,
          theme: state.travelPreferences?.travelTheme || "",
          destinations: dests,
          edges
        },
        { sessionFactory }
      );
    } catch (err) {
      console.warn("[DestinationPlanningGraph] Permanent city cache save warning:", err.message);
    }

    return {
      initialGraphCreated: true,
      destinationEdges: edges,
      errors,
      stage: "PERMANENT_GRAPH_READY"
    };
  }

  // ── Node 7: ALWAYS Search Fresh Hotels ─────────────────────────────────────
  async function hotelSearchNode(state) {
    const checkin = state.departureDate || undefined;
    let checkout;
    if (checkin) {
      const nights = Math.min(2, Math.max(1, Number(state.nights) || 1));
      const outDate = new Date(`${checkin}T00:00:00Z`);
      if (!Number.isNaN(outDate.getTime())) {
        outDate.setUTCDate(outDate.getUTCDate() + nights);
        checkout = outDate.toISOString().split("T")[0];
      }
    }

    const hotels = await hotelSearcher({
      destination: state.selectedCity,
      checkin,
      checkout,
      passengers: state.passengers || 2,
      max: 8
    });

    if (!Array.isArray(hotels) || hotels.length === 0) {
      throw new Error(`Hotel search returned no available hotels in "${state.selectedCity}".`);
    }

    return {
      hotels,
      stage: "HOTELS_SEARCHED"
    };
  }

  function getActiveDestinations(state) {
    const tripDays = Math.min(2, Math.max(1, Number(state.nights) || 1));
    const all = state.destinations || [];
    return tripDays === 1 ? all.slice(0, 5) : all.slice(0, 8);
  }

  // ── Node 8: Stream Real LLM Intro for Destinations & Fresh Hotels ──────────
  async function summarizeHotelsNode(state, runnableConfig) {
    const visibleDests = getActiveDestinations(state);
    const destNames = visibleDests.map((d) => d.name).join(", ");
    const fallbackMsg = `Curated the top ${visibleDests.length} attractions in ${state.selectedCity} (${destNames}) and fetched ${state.hotels.length} live stay options. Please select a hotel below to calculate your optimized route.`;

    const systemPrompt =
      "You are Yatra AI. In 2 concise sentences, briefly highlight the curated landmarks and invite the user to select one of the live hotel options below. Never mention internal databases, graphs, algorithms, or external API names, and never invent hotel names or prices.";
    const userPrompt = JSON.stringify({
      city: state.selectedCity,
      reusedPermanentGraph: Boolean(state.existingGraph),
      destinations: visibleDests.map((d) => d.name),
      hotelsCount: state.hotels.length
    });

    const summary = await streamLlmNarrative(
      llmFactory,
      systemPrompt,
      userPrompt,
      fallbackMsg,
      runnableConfig
    );

    return {
      assistantSummary: summary,
      stage: "AWAITING_HOTEL_SELECTION"
    };
  }

  // ── Node 9: HITL Interrupt #2 — Hotel Selection ────────────────────────────
  async function hotelSelectionInterruptNode(state) {
    const visibleDests = getActiveDestinations(state);
    const selectedHotel = interrupt({
      type: "HOTEL_SELECTION",
      threadId: state.threadId,
      planningSessionId: state.planningSessionId,
      selectedCity: state.selectedCity,
      existingGraph: state.existingGraph,
      destinations: visibleDests,
      hotels: state.hotels,
      message: `Select one hotel in ${state.selectedCity} to create your session's temporary route graph and optimize the visiting order.`
    });

    if (!selectedHotel || !selectedHotel.name) {
      throw new Error("A valid selectedHotel object with a name is required to resume the workflow.");
    }

    let lat = Number(selectedHotel.geoCode?.latitude ?? selectedHotel.latitude);
    let lon = Number(selectedHotel.geoCode?.longitude ?? selectedHotel.longitude);

    if (!isValidCoordinate(lat, lon)) {
      const coords = await landmarkGeocoder(selectedHotel.name, state.selectedCity);
      if (!coords || !isValidCoordinate(Number(coords.latitude), Number(coords.longitude))) {
        throw new Error(`Unable to resolve valid coordinates for selected hotel "${selectedHotel.name}".`);
      }
      lat = Number(coords.latitude);
      lon = Number(coords.longitude);
    }

    return {
      selectedHotel: {
        ...selectedHotel,
        latitude: lat,
        longitude: lon,
        geoCode: { latitude: lat, longitude: lon }
      },
      hotelCoordinates: { latitude: lat, longitude: lon },
      stage: "HOTEL_SELECTED"
    };
  }

  // ── Node 10: Create Isolated Temporary Graph Copy (per planningSessionId) ──
  async function createTemporaryGraphNode(state) {
    const planningSessionId = state.planningSessionId || `session_${state.threadId || crypto.randomUUID()}`;
    const errors = [];
    let tempGraphCreated = false;

    try {
      const res = await createTemporaryHotelGraphInNeo4j(
        {
          planningSessionId,
          city: state.selectedCity,
          destinations: getActiveDestinations(state),
          destinationEdges: state.destinationEdges || [],
          hotel: {
            ...state.selectedHotel,
            latitude: state.hotelCoordinates.latitude,
            longitude: state.hotelCoordinates.longitude
          },
          hotelEdges: []
        },
        { sessionFactory }
      );
      tempGraphCreated = Boolean(res?.created);
      if (!res?.neo4jAvailable) {
        console.warn("[DestinationPlanningGraph] Neo4j unavailable; continuing with in-memory route matrices.");
      }
    } catch (err) {
      console.warn("[DestinationPlanningGraph] Temporary route store warning:", err.message);
    }

    return {
      planningSessionId,
      tempGraphCreated,
      errors,
      stage: "CREATING_TEMP_GRAPH"
    };
  }

  // ── Node 11: Complete Temporary Graph with Hotel <-> Destination OSRM ──────
  async function completeTemporaryGraphOsrmNode(state) {
    const planningSessionId = state.planningSessionId;
    try {
      const hotel = state.selectedHotel;
      const hotelPoint = {
        name: hotel.name,
        latitude: state.hotelCoordinates.latitude,
        longitude: state.hotelCoordinates.longitude
      };
      const dests = getActiveDestinations(state);
      const allPoints = [hotelPoint, ...dests];

      const matrix = await matrixCalculator(allPoints);

      const hotelEdges = [];
      for (let i = 0; i < dests.length; i++) {
        const outDist = matrix.distances?.[0]?.[i + 1];
        const outDur = matrix.durations?.[0]?.[i + 1];
        const inDist = matrix.distances?.[i + 1]?.[0];
        const inDur = matrix.durations?.[i + 1]?.[0];

        if (
          outDist === null ||
          outDist === undefined ||
          !Number.isFinite(Number(outDist)) ||
          outDur === null ||
          outDur === undefined ||
          !Number.isFinite(Number(outDur)) ||
          inDist === null ||
          inDist === undefined ||
          !Number.isFinite(Number(inDist)) ||
          inDur === null ||
          inDur === undefined ||
          !Number.isFinite(Number(inDur))
        ) {
          throw new Error(`OSRM found no drivable road route between "${hotel.name}" and "${dests[i].name}".`);
        }

        hotelEdges.push({
          destinationId: dests[i].id,
          outboundDistanceMeters: Math.round(Number(outDist)),
          outboundDurationSeconds: Math.round(Number(outDur)),
          inboundDistanceMeters: Math.round(Number(inDist)),
          inboundDurationSeconds: Math.round(Number(inDur)),
          calculatedAt: matrix.calculatedAt,
          provider: matrix.provider || "OSRM"
        });
      }

      const errors = [];
      try {
        await createTemporaryHotelGraphInNeo4j(
          {
            planningSessionId,
            city: state.selectedCity,
            destinations: dests,
            destinationEdges: state.destinationEdges || [],
            hotel: {
              ...hotel,
              latitude: state.hotelCoordinates.latitude,
              longitude: state.hotelCoordinates.longitude
            },
            hotelEdges
          },
          { sessionFactory }
        );
      } catch (err) {
        console.warn("[DestinationPlanningGraph] Temporary route store edge update warning:", err.message);
      }

      return {
        completedGraph: true,
        distanceMatrix: matrix.distances,
        durationMatrix: matrix.durations,
        errors,
        stage: "CALCULATING_OSRM_ROUTES"
      };
    } catch (err) {
      await safeCleanupTempGraph(planningSessionId);
      throw err;
    }
  }

  function sliceSubMatrix(matrix, selectedIndices) {
    const matrixIndices = [0, ...selectedIndices.map((idx) => idx + 1)];
    return matrixIndices.map((r) => matrixIndices.map((c) => matrix?.[r]?.[c] ?? null));
  }

  function selectSingleDayIndices(dests) {
    const limit = Math.min(5, dests.length);
    return Array.from({ length: limit }, (_, i) => i);
  }

  function splitTwoDayIndices(dests, hotelLat, hotelLon, distanceMatrix) {
    const n = dests.length;
    const day1Size = Math.ceil(n / 2); // 4 when n=8
    // Order stops by polar angle around hotel so cyclic partitions form contiguous geographic zones
    const angled = dests
      .map((d, i) => ({
        idx: i,
        angle: Math.atan2(Number(d.latitude) - hotelLat, Number(d.longitude) - hotelLon)
      }))
      .sort((a, b) => a.angle - b.angle)
      .map((x) => x.idx);

    const clusterSpread = (group) => {
      let sum = 0;
      for (let i = 0; i < group.length; i++) {
        for (let j = i + 1; j < group.length; j++) {
          const a = group[i] + 1;
          const b = group[j] + 1;
          sum += Number(distanceMatrix?.[a]?.[b] ?? 0) + Number(distanceMatrix?.[b]?.[a] ?? 0);
        }
      }
      return sum;
    };

    let bestA = angled.slice(0, day1Size);
    let bestB = angled.slice(day1Size);
    let bestScore = Infinity;

    for (let shift = 0; shift < n; shift++) {
      const rotated = [...angled.slice(shift), ...angled.slice(0, shift)];
      const groupA = rotated.slice(0, day1Size);
      const groupB = rotated.slice(day1Size);
      const score = clusterSpread(groupA) + clusterSpread(groupB);
      if (score < bestScore) {
        bestScore = score;
        bestA = groupA;
        bestB = groupB;
      }
    }

    return [bestA, bestB];
  }

  // ── Node 12: Exact Bitmask TSP Optimization on Temporary Graph ─────────────
  async function optimizeDestinationOrderNode(state) {
    try {
      let distanceMatrix = state.distanceMatrix;
      let durationMatrix = state.durationMatrix;
      const dests = getActiveDestinations(state);
      const tripDays = Math.min(2, Math.max(1, Number(state.nights) || 1));

      // Read matrices from the isolated temporary Neo4j graph when available
      try {
        const neo4jMatrices = await readTemporaryGraphMatricesFromNeo4j(
          {
            planningSessionId: state.planningSessionId,
            destinations: dests
          },
          { sessionFactory }
        );
        if (neo4jMatrices?.distances && neo4jMatrices?.durations) {
          distanceMatrix = neo4jMatrices.distances;
          durationMatrix = neo4jMatrices.durations;
        }
      } catch (readErr) {
        console.warn("[DestinationPlanningGraph] Using session OSRM matrices directly:", readErr.message);
      }

      const hotelInfo = {
        name: state.selectedHotel.name,
        latitude: state.hotelCoordinates.latitude,
        longitude: state.hotelCoordinates.longitude
      };

      const dayBuckets =
        tripDays >= 2 && dests.length >= 2
          ? splitTwoDayIndices(dests, hotelInfo.latitude, hotelInfo.longitude, distanceMatrix)
          : [selectSingleDayIndices(dests)];

      const dayRoutes = dayBuckets.map((indices, dIdx) => {
        const dayDests = indices.map((i) => dests[i]);
        const subDist = sliceSubMatrix(distanceMatrix, indices);
        const subDur = sliceSubMatrix(durationMatrix, indices);
        const tsp = solveExactBitmaskTsp({
          hotel: hotelInfo,
          destinations: dayDests,
          distanceMatrix: subDist,
          durationMatrix: subDur,
          objective: "distance"
        });
        return {
          dayNumber: dIdx + 1,
          ...tsp
        };
      });

      const totalDistanceMeters = dayRoutes.reduce((acc, r) => acc + (r.totalDistanceMeters || 0), 0);
      const totalDurationSeconds = dayRoutes.reduce((acc, r) => acc + (r.totalDurationSeconds || 0), 0);
      const totalDistanceKm = Number((totalDistanceMeters / 1000).toFixed(2));
      const totalDurationMins = Math.round(totalDurationSeconds / 60);

      const combinedOrdered = dayRoutes.flatMap((r) => r.orderedDestinations || []);
      const combinedLegs = dayRoutes.flatMap((r) => r.legs || []);

      const tspResult = {
        orderedDestinations: combinedOrdered,
        legs: combinedLegs,
        dayRoutes,
        totalDistanceMeters,
        totalDurationSeconds,
        totalDistanceKm,
        totalDurationMins
      };

      return {
        optimizedRoute: tspResult,
        totalDistance: totalDistanceMeters,
        totalDuration: totalDurationSeconds,
        stage: "OPTIMIZING_ITINERARY"
      };
    } catch (err) {
      await safeCleanupTempGraph(state.planningSessionId);
      throw err;
    }
  }

  // ── Node 13: Format Itinerary + Stream Real LLM Summary ────────────────────
  async function returnItineraryNode(state, runnableConfig) {
    try {
      const tsp = state.optimizedRoute || {};
      const dayRoutes =
        Array.isArray(tsp.dayRoutes) && tsp.dayRoutes.length > 0
          ? tsp.dayRoutes
          : [
              {
                dayNumber: 1,
                orderedDestinations: tsp.orderedDestinations || [],
                legs: tsp.legs || [],
                totalDistanceMeters: tsp.totalDistanceMeters || 0,
                totalDurationSeconds: tsp.totalDurationSeconds || 0,
                totalDistanceKm: tsp.totalDistanceKm || 0,
                totalDurationMins: tsp.totalDurationMins || 0
              }
            ];

      const mapStopsForDay = (ordered = [], legs = []) =>
        ordered.map((dest, idx) => {
          const outboundLeg = legs[idx];
          const toNextLeg = legs[idx + 1];
          return {
            visitOrder: dest.visitOrder,
            id: dest.id,
            xid: dest.xid || null,
            name: dest.name,
            title: dest.name,
            description: dest.description,
            category: dest.category,
            kind: dest.category?.toLowerCase() || "sight",
            image: dest.image || null,
            rating: dest.rating,
            latitude: dest.latitude,
            longitude: dest.longitude,
            lat: dest.latitude,
            lng: dest.longitude,
            arrivalFrom: outboundLeg?.from,
            travelFromPrevious: outboundLeg
              ? {
                  mode: "Drive",
                  distanceMeters: outboundLeg.distanceMeters,
                  distanceKm: outboundLeg.distanceKm,
                  durationSeconds: outboundLeg.durationSeconds,
                  minutes: outboundLeg.durationMins
                }
              : null,
            travelToNext: toNextLeg
              ? {
                  mode: "Drive",
                  km: toNextLeg.distanceKm,
                  minutes: toNextLeg.durationMins
                }
              : null
          };
        });

      const formatDayDate = (offset) => {
        if (!state.departureDate) return `Day ${offset + 1}`;
        const d = new Date(`${state.departureDate}T00:00:00Z`);
        if (Number.isNaN(d.getTime())) return `Day ${offset + 1}`;
        d.setUTCDate(d.getUTCDate() + offset);
        return d.toISOString().split("T")[0];
      };

      const days = dayRoutes.map((route, idx) => {
        const ordered = route.orderedDestinations || [];
        const legs = route.legs || [];
        return {
          day: idx + 1,
          dayNumber: idx + 1,
          date: formatDayDate(idx),
          title: `${state.selectedCity}: Day ${idx + 1} · ${state.travelPreferences?.travelTheme || "Curated Loop"}`,
          summary: `Round-trip loop starting & ending at ${state.selectedHotel.name} (${route.totalDistanceKm} km · ${route.totalDurationMins} mins driving)`,
          totalDistanceKm: route.totalDistanceKm,
          totalDurationMins: route.totalDurationMins,
          legs,
          stops: mapStopsForDay(ordered, legs)
        };
      });

      const formattedRoute = {
        ...tsp,
        planningSessionId: state.planningSessionId,
        city: state.selectedCity,
        theme: state.travelPreferences?.travelTheme || "Heritage and Forts",
        startAndEndHotel: {
          name: state.selectedHotel.name,
          latitude: state.hotelCoordinates.latitude,
          longitude: state.hotelCoordinates.longitude,
          pricePerNightInr: state.selectedHotel.pricePerNightInr || state.selectedHotel.pricePerNight
        },
        days
      };

      const daySummariesText = days
        .map(
          (d) =>
            `Day ${d.dayNumber}: ${d.stops.map((s) => s.name).join(" → ")} (${d.totalDistanceKm} km, ${d.totalDurationMins} mins)`
        )
        .join(" | ");

      const fallbackSummary = `Your ${days.length}-day ${state.selectedCity} itinerary starts and ends at ${state.selectedHotel.name}: ${daySummariesText}.`;

      const systemPrompt =
        "You are Yatra AI. Write a concise, helpful 3-4 sentence summary of this finalized round-trip sightseeing itinerary using ONLY the exact hotel name, per-day ordered stop names, distances (km), and driving durations provided. Do not invent prices or extra places, and do not mention internal algorithms or tools.";
      const userPrompt = JSON.stringify({
        city: state.selectedCity,
        hotel: state.selectedHotel.name,
        totalDays: days.length,
        days: days.map((d) => ({
          day: d.dayNumber,
          stops: d.stops.map((s) => s.name),
          distanceKm: d.totalDistanceKm,
          durationMins: d.totalDurationMins
        })),
        totalDistanceKm: tsp.totalDistanceKm,
        totalDurationMins: tsp.totalDurationMins
      });

      const summary = await streamLlmNarrative(
        llmFactory,
        systemPrompt,
        userPrompt,
        fallbackSummary,
        runnableConfig
      );

      return {
        optimizedRoute: formattedRoute,
        assistantSummary: summary,
        stage: "ITINERARY_GENERATED"
      };
    } catch (err) {
      await safeCleanupTempGraph(state.planningSessionId);
      throw err;
    }
  }

  // ── Node 14: Delete Session Temporary Graph (Permanent Graph Untouched) ────
  async function deleteTemporaryGraphNode(state) {
    const errors = [];
    let cleaned = false;

    try {
      const res = await deleteTemporaryHotelGraphInNeo4j(state.planningSessionId, { sessionFactory });
      cleaned = Boolean(res?.deleted || res?.neo4jAvailable === false);
      if (res?.neo4jAvailable === false) {
        cleaned = true;
      }
    } catch (err) {
      errors.push(`Temporary graph cleanup failed: ${err.message}`);
    }

    return {
      tempGraphCleanedUp: cleaned,
      errors,
      stage: "COMPLETED"
    };
  }

  // ── Conditional Edge After City Graph Check ────────────────────────────────
  function routeAfterGraphCheck(state) {
    return state.existingGraph ? "hotel_search" : "fetch_top_destinations";
  }

  const workflow = new StateGraph(DestinationPlanningState)
    .addNode("flight_search", flightSearchNode)
    .addNode("train_search", trainSearchNode)
    .addNode("summarize_transport", summarizeTransportNode)
    .addNode("transport_selection_interrupt", transportSelectionInterruptNode)
    .addNode("check_existing_city_graph", checkExistingCityGraphNode)
    .addNode("fetch_top_destinations", fetchTopDestinationsNode)
    .addNode("build_initial_city_graph", buildInitialCityGraphNode)
    .addNode("hotel_search", hotelSearchNode)
    .addNode("summarize_hotels", summarizeHotelsNode)
    .addNode("hotel_selection_interrupt", hotelSelectionInterruptNode)
    .addNode("create_temporary_graph", createTemporaryGraphNode)
    .addNode("complete_temporary_graph_osrm", completeTemporaryGraphOsrmNode)
    .addNode("optimize_destination_order", optimizeDestinationOrderNode)
    .addNode("return_itinerary", returnItineraryNode)
    .addNode("delete_temporary_graph", deleteTemporaryGraphNode)

    // Unconditional parallel fan-out from START (never conditional!)
    .addEdge(START, "flight_search")
    .addEdge(START, "train_search")
    // Fan-in to transport summary & HITL interrupt #1
    .addEdge("flight_search", "summarize_transport")
    .addEdge("train_search", "summarize_transport")
    .addEdge("summarize_transport", "transport_selection_interrupt")
    .addEdge("transport_selection_interrupt", "check_existing_city_graph")

    // Conditional edge ONLY decides permanent destination graph reuse vs discovery+build
    .addConditionalEdges("check_existing_city_graph", routeAfterGraphCheck, {
      hotel_search: "hotel_search",
      fetch_top_destinations: "fetch_top_destinations"
    })
    .addEdge("fetch_top_destinations", "build_initial_city_graph")
    .addEdge("build_initial_city_graph", "hotel_search")

    // Always-fresh hotel search -> summary -> HITL interrupt #2
    .addEdge("hotel_search", "summarize_hotels")
    .addEdge("summarize_hotels", "hotel_selection_interrupt")

    // Isolated temporary graph -> OSRM -> TSP -> stream itinerary -> delete temp graph -> END
    .addEdge("hotel_selection_interrupt", "create_temporary_graph")
    .addEdge("create_temporary_graph", "complete_temporary_graph_osrm")
    .addEdge("complete_temporary_graph_osrm", "optimize_destination_order")
    .addEdge("optimize_destination_order", "return_itinerary")
    .addEdge("return_itinerary", "delete_temporary_graph")
    .addEdge("delete_temporary_graph", END);

  return workflow.compile({ checkpointer });
}

let singletonDestinationApp = null;
const sharedDestinationCheckpointer = new MemorySaver();

export function getDestinationPlanningApp() {
  if (!singletonDestinationApp) {
    singletonDestinationApp = buildDestinationPlanningGraph({
      checkpointer: sharedDestinationCheckpointer
    });
  }
  return singletonDestinationApp;
}
