import test from "node:test";
import assert from "node:assert/strict";
import http from "http";
import { io as ioClient } from "socket.io-client";
import { Command, MemorySaver } from "@langchain/langgraph";
import { BaseChatModel } from "@langchain/core/language_models/chat_models";
import { AIMessageChunk } from "@langchain/core/messages";
import { buildDestinationPlanningGraph, validatePlanningInputs } from "../src/agent/destinationPlanningGraph.js";
import { solveExactBitmaskTsp } from "../src/services/tspSolver.js";
import { normalizeCityName, normalizeCityId } from "../src/utils/cityNormalizer.js";
import { resolveIataCode } from "../src/services/iataResolver.js";
import { resolveStationCode } from "../src/services/trainService.js";
import { initSocketIO } from "../src/realtime/socketManager.js";

/**
 * Stateful in-memory Neo4j Cypher session simulator supporting BOTH:
 *  - Permanent graphs: :City, :Destination, :HAS_DESTINATION, :ROAD_DISTANCE
 *  - Isolated temporary session graphs: :TempCity, :TempDestination, :TempHotel,
 *    :TEMP_HAS_DESTINATION, :TEMP_HAS_HOTEL, :TEMP_ROAD_DISTANCE
 */
function createStatefulNeo4jStore() {
  const cities = new Map();
  const destinations = new Map();
  const hasDestination = [];
  const destRoadEdges = new Map();

  // Temporary session-scoped storage
  const tempCities = new Map(); // key: `${planningSessionId}::${cityId}`
  const tempDestinations = new Map(); // key: tempId
  const tempHotels = new Map(); // key: tempId
  const tempEdges = new Map(); // key: `${planningSessionId}::${fromId}->${toId}`

  function sessionFactory() {
    return {
      async run(cypher, params = {}) {
        const q = cypher.trim();

        // 1. Check permanent City + Destinations (enforces graphVersion filter like production)
        if (q.startsWith("MATCH (c:City { cityId: $cityId") && q.includes("OPTIONAL MATCH")) {
          const cityNode = cities.get(params.cityId);
          if (!cityNode) return { records: [] };
          if (params.graphVersion && cityNode.graphVersion !== params.graphVersion) {
            return { records: [] };
          }
          const rels = hasDestination
            .filter((r) => r.cityId === params.cityId)
            .sort((a, b) => a.rank - b.rank)
            .map((r) => destinations.get(r.destId))
            .filter(Boolean);

          return {
            records: [
              {
                get(key) {
                  if (key === "destinations") return rels;
                  return cityNode[key === "cityName" ? "name" : key];
                }
              }
            ]
          };
        }

        // 2. Read permanent Destination -> Destination ROAD_DISTANCE edges
        if (q.includes("MATCH (d1)-[r:ROAD_DISTANCE]->(d2:Destination)")) {
          const cityDestIds = new Set(hasDestination.filter((x) => x.cityId === params.cityId).map((x) => x.destId));
          const rows = [];
          for (const e of destRoadEdges.values()) {
            if (cityDestIds.has(e.fromId) && cityDestIds.has(e.toId)) rows.push(e);
          }
          return {
            records: rows.map((row) => ({ get: (k) => row[k] }))
          };
        }

        // 3. MERGE permanent City
        if (q.startsWith("MERGE (c:City { cityId: $cityId })")) {
          cities.set(params.cityId, {
            cityId: params.cityId,
            name: params.cityName,
            theme: params.theme,
            graphVersion: params.graphVersion,
            updatedAt: params.updatedAt
          });
          return { records: [] };
        }

        // 4. MERGE permanent Destinations + HAS_DESTINATION
        if (q.includes("MERGE (dest:Destination { id: d.id })")) {
          for (const d of params.destinations || []) {
            destinations.set(d.id, d);
            const exists = hasDestination.find((r) => r.cityId === params.cityId && r.destId === d.id);
            if (!exists) hasDestination.push({ cityId: params.cityId, destId: d.id, rank: d.rank });
          }
          return { records: [] };
        }

        // 5. MERGE permanent Destination -> Destination ROAD_DISTANCE
        if (q.includes("MERGE (d1)-[r:ROAD_DISTANCE]->(d2)")) {
          for (const e of params.edges || []) {
            destRoadEdges.set(`${e.fromId}->${e.toId}`, e);
          }
          return { records: [] };
        }

        // 6. Temporary City
        if (q.includes("MERGE (tc:TempCity { planningSessionId: $planningSessionId")) {
          tempCities.set(`${params.planningSessionId}::${params.cityId}`, {
            planningSessionId: params.planningSessionId,
            cityId: params.cityId,
            name: params.cityName
          });
          return { records: [] };
        }

        // 7. Temporary Destinations
        if (q.includes("MERGE (td:TempDestination { tempId: d.tempId })")) {
          for (const d of params.destinations || []) {
            tempDestinations.set(d.tempId, { ...d, planningSessionId: params.planningSessionId });
          }
          return { records: [] };
        }

        // 8. Temporary Destination -> Destination edges (from params or copied from permanent)
        if (q.includes("MERGE (td1)-[r:TEMP_ROAD_DISTANCE]->(td2)")) {
          for (const e of params.edges || []) {
            tempEdges.set(`${params.planningSessionId}::${e.fromId}->${e.toId}`, {
              planningSessionId: params.planningSessionId,
              fromId: e.fromId,
              toId: e.toId,
              distanceMeters: e.distanceMeters,
              durationSeconds: e.durationSeconds
            });
          }
          return { records: [] };
        }
        if (q.includes("MERGE (td1)-[tr:TEMP_ROAD_DISTANCE]->(td2)")) {
          const cityDestIds = new Set(hasDestination.filter((x) => x.cityId === params.cityId).map((x) => x.destId));
          for (const e of destRoadEdges.values()) {
            if (cityDestIds.has(e.fromId) && cityDestIds.has(e.toId)) {
              tempEdges.set(`${params.planningSessionId}::${e.fromId}->${e.toId}`, {
                planningSessionId: params.planningSessionId,
                fromId: e.fromId,
                toId: e.toId,
                distanceMeters: e.distanceMeters,
                durationSeconds: e.durationSeconds
              });
            }
          }
          return { records: [] };
        }

        // 9. Temporary Hotel
        if (q.includes("MERGE (th:TempHotel { tempId: $tempHotelId })")) {
          tempHotels.set(params.tempHotelId, {
            tempId: params.tempHotelId,
            planningSessionId: params.planningSessionId,
            id: params.hotelId,
            name: params.name,
            latitude: params.latitude,
            longitude: params.longitude
          });
          return { records: [] };
        }

        // 10. Temporary Hotel <-> Destination edges
        if (q.includes("MERGE (th)-[rOut:TEMP_ROAD_DISTANCE]->(td)")) {
          for (const e of params.edges || []) {
            tempEdges.set(`${params.planningSessionId}::HOTEL->${e.destinationId}`, {
              planningSessionId: params.planningSessionId,
              fromId: "HOTEL",
              toId: e.destinationId,
              distanceMeters: e.outboundDistanceMeters,
              durationSeconds: e.outboundDurationSeconds
            });
            tempEdges.set(`${params.planningSessionId}::${e.destinationId}->HOTEL`, {
              planningSessionId: params.planningSessionId,
              fromId: e.destinationId,
              toId: "HOTEL",
              distanceMeters: e.inboundDistanceMeters,
              durationSeconds: e.inboundDurationSeconds
            });
          }
          return { records: [] };
        }

        // 11. Read back TempHotel <-> TempDestination edges
        if (q.includes("MATCH (th:TempHotel { planningSessionId: $planningSessionId })-[rOut:TEMP_ROAD_DISTANCE]->(td:TempDestination")) {
          const rows = [];
          for (const [k, outEdge] of tempEdges.entries()) {
            if (!k.startsWith(`${params.planningSessionId}::HOTEL->`)) continue;
            const destId = outEdge.toId;
            const inEdge = tempEdges.get(`${params.planningSessionId}::${destId}->HOTEL`);
            rows.push({
              destId,
              outDist: outEdge.distanceMeters,
              outDur: outEdge.durationSeconds,
              inDist: inEdge?.distanceMeters ?? null,
              inDur: inEdge?.durationSeconds ?? null
            });
          }
          return { records: rows.map((r) => ({ get: (key) => r[key] })) };
        }

        // 12. Read back TempDestination -> TempDestination edges
        if (q.includes("MATCH (td1:TempDestination { planningSessionId: $planningSessionId })-[r:TEMP_ROAD_DISTANCE]->(td2:TempDestination")) {
          const rows = [];
          for (const e of tempEdges.values()) {
            if (e.planningSessionId === params.planningSessionId && e.fromId !== "HOTEL" && e.toId !== "HOTEL") {
              rows.push({ fromId: e.fromId, toId: e.toId, dist: e.distanceMeters, dur: e.durationSeconds });
            }
          }
          return { records: rows.map((r) => ({ get: (key) => r[key] })) };
        }

        // 13. Delete session temporary graph ONLY
        if (q.includes("WHERE (n:TempCity OR n:TempDestination OR n:TempHotel)") && q.includes("DETACH DELETE")) {
          const sid = params.planningSessionId;
          let deletedCount = 0;
          for (const [k, v] of tempCities.entries()) {
            if (v.planningSessionId === sid) {
              tempCities.delete(k);
              deletedCount++;
            }
          }
          for (const [k, v] of tempDestinations.entries()) {
            if (v.planningSessionId === sid) {
              tempDestinations.delete(k);
              deletedCount++;
            }
          }
          for (const [k, v] of tempHotels.entries()) {
            if (v.planningSessionId === sid) {
              tempHotels.delete(k);
              deletedCount++;
            }
          }
          for (const [k, v] of tempEdges.entries()) {
            if (v.planningSessionId === sid) {
              tempEdges.delete(k);
            }
          }
          return { records: [{ get: (key) => (key === "deletedCount" ? deletedCount : null) }] };
        }

        return { records: [] };
      },
      async close() { }
    };
  }

  return {
    sessionFactory,
    cities,
    destinations,
    destRoadEdges,
    tempCities,
    tempDestinations,
    tempHotels,
    tempEdges
  };
}

class MockStreamingLlm extends BaseChatModel {
  _llmType() {
    return "mock-streaming";
  }
  async _generate(messages, options, runManager) {
    const tokens = ["Live ", "Yatra ", "AI ", "streamed ", "summary."];
    for (const t of tokens) {
      await runManager?.handleLLMNewToken(t);
    }
    return {
      generations: [{ text: tokens.join(""), message: new AIMessageChunk(tokens.join("")) }]
    };
  }
  async *_streamResponseChunks(messages, options, runManager) {
    const tokens = ["Live ", "Yatra ", "AI ", "streamed ", "summary."];
    for (const t of tokens) {
      yield { text: t, message: new AIMessageChunk(t) };
      await runManager?.handleLLMNewToken(t);
    }
  }
}

function makeSampleDests(city = "Goa", count = 8) {
  const slug = city.toLowerCase();
  const base = [
    { id: `${slug}_d1`, name: `${city} Fort 1`, description: "Historic coastal fort overlooking the sea.", latitude: 15.4922, longitude: 73.7734, category: "FORT", rating: null, city, image: `https://example.org/${slug}_1.jpg` },
    { id: `${slug}_d2`, name: `${city} Fort 2`, description: "Hilltop heritage fort with panoramic views.", latitude: 15.6064, longitude: 73.7365, category: "FORT", rating: null, city, image: `https://example.org/${slug}_2.jpg` },
    { id: `${slug}_d3`, name: `${city} Basilica 3`, description: "UNESCO World Heritage baroque church.", latitude: 15.5009, longitude: 73.9116, category: "HERITAGE_SHRINE", rating: null, city, image: `https://example.org/${slug}_3.jpg` },
    { id: `${slug}_d4`, name: `${city} Fort 4`, description: "Riverfront heritage fortress and museum.", latitude: 15.4979, longitude: 73.8091, category: "FORT", rating: null, city, image: `https://example.org/${slug}_4.jpg` },
    { id: `${slug}_d5`, name: `${city} Cathedral 5`, description: "Historic cathedral complex and courtyard.", latitude: 15.5034, longitude: 73.9125, category: "HERITAGE_SHRINE", rating: null, city, image: `https://example.org/${slug}_5.jpg` },
    { id: `${slug}_d6`, name: `${city} Beach 6`, description: "Scenic Arabian Sea shoreline promenade.", latitude: 15.5553, longitude: 73.7517, category: "BEACH_NATURE", rating: null, city, image: `https://example.org/${slug}_6.jpg` },
    { id: `${slug}_d7`, name: `${city} Museum 7`, description: "State cultural museum and heritage gallery.", latitude: 15.4931, longitude: 73.8336, category: "MUSEUM", rating: null, city, image: `https://example.org/${slug}_7.jpg` },
    { id: `${slug}_d8`, name: `${city} Shrine 8`, description: "Historic inland hilltop temple and viewpoint.", latitude: 15.4241, longitude: 73.9802, category: "HERITAGE_SHRINE", rating: null, city, image: `https://example.org/${slug}_8.jpg` }
  ];
  return base.slice(0, count);
}

function makeMatrixCalculator(counterObj) {
  return async (points) => {
    counterObj.calls++;
    const m = points.length;
    const distances = Array.from({ length: m }, (_, r) =>
      Array.from({ length: m }, (_, c) => (r === c ? 0 : 1200 + Math.abs(r - c) * 500))
    );
    const durations = Array.from({ length: m }, (_, r) =>
      Array.from({ length: m }, (_, c) => (r === c ? 0 : 180 + Math.abs(r - c) * 90))
    );
    return { distances, durations, missingLegs: [], provider: "OSRM", calculatedAt: new Date().toISOString() };
  };
}

// ── Test 1: City Normalization & Code Resolution ─────────────────────────────
test("Centralized city normalizer strips state suffixes and resolves real airport & station codes", async () => {
  assert.equal(normalizeCityName("Mumbai, Maharashtra"), "Mumbai");
  assert.equal(normalizeCityName("Kanpur, Uttar Pradesh, India"), "Kanpur");
  assert.equal(normalizeCityName("New Delhi, Delhi"), "Delhi");
  assert.equal(normalizeCityName("jaipur, rajasthan"), "Jaipur");
  assert.equal(normalizeCityId("Mumbai, Maharashtra"), "mumbai");
  assert.equal(normalizeCityId("Kanpur, Uttar Pradesh"), "kanpur");

  assert.equal(await resolveIataCode("Mumbai, Maharashtra"), "BOM");
  assert.equal(await resolveIataCode("Kanpur, Uttar Pradesh"), "KNU");
  assert.equal(await resolveIataCode("New Delhi, Delhi"), "DEL");

  assert.equal(resolveStationCode("Mumbai, Maharashtra"), "CSMT");
  assert.equal(resolveStationCode("Kanpur, Uttar Pradesh"), "CNB");
  assert.equal(resolveStationCode("New Delhi, Delhi"), "NDLS");
});

// ── Test 2: Exact Bitmask TSP Solver ─────────────────────────────────────────
test("Exact Bitmask TSP solver finds minimum closed hotel-to-hotel road loop", () => {
  const hotel = { name: "Test Hotel", latitude: 15.5, longitude: 73.8 };
  const dests = makeSampleDests("Goa", 5);

  const n = 6;
  const durationMatrix = Array.from({ length: n }, () => Array(n).fill(5000));
  const distanceMatrix = Array.from({ length: n }, () => Array(n).fill(15000));

  const optimalPairs = [
    [0, 3],
    [3, 1],
    [1, 5],
    [5, 2],
    [2, 4],
    [4, 0]
  ];
  for (const [u, v] of optimalPairs) {
    durationMatrix[u][v] = 100;
    distanceMatrix[u][v] = 2000;
  }

  const res = solveExactBitmaskTsp({ hotel, destinations: dests, distanceMatrix, durationMatrix });
  assert.deepEqual(
    res.orderedDestinations.map((d) => d.id),
    ["goa_d3", "goa_d1", "goa_d5", "goa_d2", "goa_d4"]
  );
  assert.equal(res.totalDistanceMeters, 12000);
  assert.equal(res.totalDurationSeconds, 600);
  assert.equal(res.legs.length, 6);
  assert.equal(res.legs[0].from, "Test Hotel");
  assert.equal(res.legs[5].to, "Test Hotel");
});

// ── Test 3: Full Unified Workflow (Missing Graph vs Existing Graph + Fresh Hotels + Temp Graph Isolation & Cleanup) ──
test("Full LangGraph workflow: parallel transport -> interrupt -> city graph -> fresh hotels -> interrupt -> isolated temp graph -> TSP -> cleanup", async () => {
  const store = createStatefulNeo4jStore();
  let flightCalls = 0;
  let trainCalls = 0;
  let discoverCalls = 0;
  let hotelSearchCalls = 0;
  const matrixCounter = { calls: 0 };
  const activeParallel = { flightRunning: false, trainRunning: false, sawOverlap: false };
  const seenNormalizedCities = [];

  const app = buildDestinationPlanningGraph({
    sessionFactory: store.sessionFactory,
    flightSearcher: async ({ origin, destination }) => {
      flightCalls++;
      seenNormalizedCities.push({ branch: "flight", origin, destination });
      activeParallel.flightRunning = true;
      await new Promise((r) => setTimeout(r, 30));
      if (activeParallel.trainRunning) activeParallel.sawOverlap = true;
      activeParallel.flightRunning = false;
      return [{ id: "FL-1", type: "FLIGHT", airline: "IndiGo", flightNo: "6E 101", priceInr: 4500 }];
    },
    trainSearcher: async ({ origin, destination }) => {
      trainCalls++;
      seenNormalizedCities.push({ branch: "train", origin, destination });
      activeParallel.trainRunning = true;
      await new Promise((r) => setTimeout(r, 30));
      if (activeParallel.flightRunning) activeParallel.sawOverlap = true;
      activeParallel.trainRunning = false;
      return [{ id: "12001", type: "TRAIN", trainName: "Shatabdi", trainNo: "12001", priceInr: 1200 }];
    },
    liveTrainFareFetcher: async () => ({ liveFare: null }),
    discoverer: async (city) => {
      discoverCalls++;
      return makeSampleDests(city);
    },
    hotelSearcher: async ({ destination }) => {
      hotelSearchCalls++;
      return [
        { hotelId: `h_${hotelSearchCalls}`, name: `Hotel ${hotelSearchCalls} in ${destination}`, pricePerNightInr: 5000 + hotelSearchCalls * 100 }
      ];
    },
    matrixCalculator: makeMatrixCalculator(matrixCounter),
    landmarkGeocoder: async () => ({ latitude: 15.495, longitude: 73.771 }),
    llmFactory: () => new MockStreamingLlm({ streaming: true }),
    checkpointer: new MemorySaver()
  });

  // ── Session 1 (Goa — Missing Permanent Graph, with state names passed in!) ──
  const cfg1 = { configurable: { thread_id: "thread_1" } };
  const validated1 = validatePlanningInputs({
    origin: "Mumbai, Maharashtra",
    selectedCity: "Goa, India",
    departureDate: "2026-12-20",
    passengers: 2
  });

  const step1 = await app.invoke(
    {
      threadId: "thread_1",
      planningSessionId: "sess_1",
      ...validated1
    },
    cfg1
  );

  // Confirm parallel flight + train search ran with normalized city names & paused at transport interrupt
  assert.equal(flightCalls, 1);
  assert.equal(trainCalls, 1);
  assert.equal(activeParallel.sawOverlap, true, "Flight and train searches MUST execute concurrently in parallel");
  assert.deepEqual(seenNormalizedCities[0], { branch: "flight", origin: "Mumbai", destination: "Goa" });
  assert.deepEqual(seenNormalizedCities[1], { branch: "train", origin: "Mumbai", destination: "Goa" });
  assert.equal(step1.__interrupt__?.[0]?.value?.type, "TRANSPORT_SELECTION");

  // Resume #1: Select transport -> Check City Graph (miss) -> Discover 8 -> Build Permanent Graph (56 edges) -> Fresh Hotel Search -> Hotel Interrupt
  const step2 = await app.invoke(
    new Command({
      resume: { id: "FL-1", type: "FLIGHT", airline: "IndiGo", flightNo: "6E 101", priceInr: 4500 }
    }),
    cfg1
  );

  assert.equal(flightCalls, 1, "Resuming MUST NOT re-run flight search");
  assert.equal(trainCalls, 1, "Resuming MUST NOT re-run train search");
  assert.equal(step2.existingGraph, false, "First trip for Goa should build new permanent graph");
  assert.equal(step2.initialGraphCreated, true);
  assert.equal(discoverCalls, 1);
  assert.equal(hotelSearchCalls, 1, "Fresh hotel search must run");
  assert.equal(store.destinations.size, 8, "Permanent graph stores 8 destinations");
  assert.equal(store.destRoadEdges.size, 56, "Permanent graph stores 56 destination-to-destination edges (8*7)");
  assert.equal(store.tempHotels.size, 0, "Permanent graph must NEVER contain hotel nodes");
  assert.equal(step2.__interrupt__?.[0]?.value?.type, "HOTEL_SELECTION");

  // Resume #2: Select hotel (with missing coords -> resolved via geocoder!) -> Temp graph -> OSRM -> TSP -> Delete temp graph
  const step3 = await app.invoke(
    new Command({
      resume: { hotelId: "h_1", name: "Hotel 1 in Goa", pricePerNightInr: 5100 }
    }),
    cfg1
  );

  assert.equal(discoverCalls, 1, "Resuming hotel interrupt MUST NOT re-run discovery");
  assert.equal(hotelSearchCalls, 1, "Resuming hotel interrupt MUST NOT re-run hotel search");
  assert.equal(step3.completedGraph, true);
  assert.equal(step3.tempGraphCleanedUp, true, "Temporary graph MUST be deleted after itinerary generation");
  assert.equal(store.tempCities.size, 0, "Zero TempCity nodes should remain after cleanup");
  assert.equal(store.tempDestinations.size, 0, "Zero TempDestination nodes should remain after cleanup");
  assert.equal(store.tempHotels.size, 0, "Zero TempHotel nodes should remain after cleanup");
  assert.equal(store.tempEdges.size, 0, "Zero Temp edges should remain after cleanup");
  assert.equal(store.destinations.size, 8, "Permanent destination nodes MUST remain intact");
  assert.equal(store.destRoadEdges.size, 56, "Permanent destination edges MUST remain intact");
  assert.equal(step3.optimizedRoute.orderedDestinations.length, 5);
  assert.equal(step3.optimizedRoute.legs.length, 6);
  assert.equal(step3.optimizedRoute.legs[0].from, "Hotel 1 in Goa");
  assert.equal(step3.optimizedRoute.legs[5].to, "Hotel 1 in Goa");

  // ── Session 2 (Goa 2-Day Trip — Existing Permanent Graph Reuse + 4+4 Split + Fresh Hotel Search!) ──
  const cfg2 = { configurable: { thread_id: "thread_2" } };
  const s2Step1 = await app.invoke(
    {
      threadId: "thread_2",
      planningSessionId: "sess_2",
      origin: "Delhi",
      selectedCity: "Goa",
      departureDate: "2026-12-22",
      nights: 2,
      passengers: 1
    },
    cfg2
  );

  assert.equal(flightCalls, 2, "Flight search MUST always run on new trip");
  assert.equal(trainCalls, 2, "Train search MUST always run on new trip");
  assert.equal(s2Step1.__interrupt__?.[0]?.value?.type, "TRANSPORT_SELECTION");

  const s2Step2 = await app.invoke(
    new Command({
      resume: { id: "12001", type: "TRAIN", trainName: "Shatabdi", trainNo: "12001", priceInr: 1200 }
    }),
    cfg2
  );

  assert.equal(s2Step2.existingGraph, true, "Second trip for Goa MUST reuse existing permanent destination graph");
  assert.equal(discoverCalls, 1, "Destination discovery MUST be skipped when valid graph exists");
  assert.equal(hotelSearchCalls, 2, "Fresh hotel search MUST STILL execute even when permanent graph exists!");
  assert.equal(s2Step2.__interrupt__?.[0]?.value?.type, "HOTEL_SELECTION");

  const s2Step3 = await app.invoke(
    new Command({
      resume: { hotelId: "h_2", name: "Hotel 2 in Goa", pricePerNightInr: 5200 }
    }),
    cfg2
  );

  assert.equal(s2Step3.optimizedRoute.days.length, 2, "2-day trip MUST split 8 stops into 2 daily loops");
  assert.equal(s2Step3.optimizedRoute.days[0].stops.length, 4);
  assert.equal(s2Step3.optimizedRoute.days[1].stops.length, 4);
  assert.equal(s2Step3.optimizedRoute.orderedDestinations.length, 8);
  assert.equal(s2Step3.tempGraphCleanedUp, true);
});

// ── Test 4: Two Sessions Isolated + Cleanup on Failure ──────────────────────
test("Two concurrent sessions keep temporary graphs isolated and cleanup runs even when TSP/OSRM fails", async () => {
  const store = createStatefulNeo4jStore();
  let shouldFailOsrmForSessionA = false;

  const app = buildDestinationPlanningGraph({
    sessionFactory: store.sessionFactory,
    flightSearcher: async () => [{ id: "FL-1", type: "FLIGHT", airline: "IndiGo", priceInr: 4000 }],
    trainSearcher: async () => [{ id: "12001", type: "TRAIN", trainName: "Express", priceInr: 1000 }],
    liveTrainFareFetcher: async () => ({ liveFare: null }),
    discoverer: async (city) => makeSampleDests(city),
    hotelSearcher: async () => [{ hotelId: "h_shared", name: "Shared Hotel", geoCode: { latitude: 26.9, longitude: 75.8 } }],
    matrixCalculator: async (points) => {
      // Only fail on the 6-point (hotel+5 dests) OSRM call when toggled
      if (shouldFailOsrmForSessionA && points.length === 6) {
        throw new Error("Simulated OSRM unreachable route failure");
      }
      const m = points.length;
      return {
        distances: Array.from({ length: m }, (_, r) => Array.from({ length: m }, (_, c) => (r === c ? 0 : 1500))),
        durations: Array.from({ length: m }, (_, r) => Array.from({ length: m }, (_, c) => (r === c ? 0 : 240))),
        missingLegs: [],
        provider: "OSRM",
        calculatedAt: new Date().toISOString()
      };
    },
    llmFactory: () => null,
    checkpointer: new MemorySaver()
  });

  // Start Session A & Session B for Jaipur up to HOTEL_SELECTION
  const cfgA = { configurable: { thread_id: "tA" } };
  const cfgB = { configurable: { thread_id: "tB" } };

  await app.invoke({ threadId: "tA", planningSessionId: "sess_A", origin: "Delhi", selectedCity: "Jaipur", departureDate: "2026-12-25" }, cfgA);
  await app.invoke(new Command({ resume: { id: "FL-1", type: "FLIGHT" } }), cfgA);

  await app.invoke({ threadId: "tB", planningSessionId: "sess_B", origin: "Mumbai", selectedCity: "Jaipur", departureDate: "2026-12-25" }, cfgB);
  await app.invoke(new Command({ resume: { id: "FL-1", type: "FLIGHT" } }), cfgB);

  // Force failure on Session A's OSRM hotel matrix after create_temporary_graph ran
  shouldFailOsrmForSessionA = true;
  await assert.rejects(
    app.invoke(
      new Command({ resume: { hotelId: "hA", name: "Hotel A", geoCode: { latitude: 26.91, longitude: 75.79 } } }),
      cfgA
    ),
    /Simulated OSRM unreachable route failure/
  );

  // Confirm Session A's temp nodes were cleaned up on error and permanent Jaipur graph survived!
  assert.equal(store.tempCities.has("sess_A::jaipur"), false, "Session A temp city must be deleted on error");
  assert.equal(store.destinations.size, 8, "Permanent Jaipur destination graph must remain intact after failure");

  // Now allow Session B to succeed cleanly
  shouldFailOsrmForSessionA = false;
  const resB = await app.invoke(
    new Command({ resume: { hotelId: "hB", name: "Hotel B", geoCode: { latitude: 26.92, longitude: 75.81 } } }),
    cfgB
  );

  assert.equal(resB.tempGraphCleanedUp, true);
  assert.equal(store.tempCities.size, 0);
  assert.equal(store.tempHotels.size, 0);
  assert.equal(store.destinations.size, 8);
});

// ── Test 5: Partial Transport API Failure Preserves Successful Branch ────────
test("Partial transport failure preserves working branch results; failing both throws clearly", async () => {
  const store = createStatefulNeo4jStore();

  const appOneFail = buildDestinationPlanningGraph({
    sessionFactory: store.sessionFactory,
    flightSearcher: async () => {
      throw new Error("Flight API 503");
    },
    trainSearcher: async () => [{ id: "12002", type: "TRAIN", trainName: "Shatabdi", priceInr: 1100 }],
    llmFactory: () => null,
    checkpointer: new MemorySaver()
  });

  const res = await appOneFail.invoke(
    { threadId: "t_partial", planningSessionId: "s_partial", origin: "Delhi", selectedCity: "Kanpur", departureDate: "2026-12-28" },
    { configurable: { thread_id: "t_partial" } }
  );

  assert.equal(res.flightResults.length, 0);
  assert.equal(res.flightError, "Flight API 503");
  assert.equal(res.trainResults.length, 1, "Successful train results MUST NOT be discarded when flights fail");
  assert.equal(res.__interrupt__?.[0]?.value?.type, "TRANSPORT_SELECTION");

  const appBothFail = buildDestinationPlanningGraph({
    sessionFactory: store.sessionFactory,
    flightSearcher: async () => {
      throw new Error("Flights down");
    },
    trainSearcher: async () => {
      throw new Error("Trains down");
    },
    llmFactory: () => null,
    checkpointer: new MemorySaver()
  });

  await assert.rejects(
    appBothFail.invoke(
      { threadId: "t_both_fail", planningSessionId: "s_both_fail", origin: "Delhi", selectedCity: "Kanpur", departureDate: "2026-12-28" },
      { configurable: { thread_id: "t_both_fail" } }
    ),
    /Both flight and train searches failed/
  );
});

// ── Test 6: Socket.IO Real-Time Token-by-Token Streaming & Interrupt Resume ─
test("Socket.IO streams real LLM tokens, planning stages, interrupts, and resumes on the same threadId", async () => {
  const store = createStatefulNeo4jStore();
  const app = buildDestinationPlanningGraph({
    sessionFactory: store.sessionFactory,
    flightSearcher: async () => [{ id: "FL-9", type: "FLIGHT", airline: "Air India", flightNo: "AI 9", priceInr: 5200 }],
    trainSearcher: async () => [{ id: "12952", type: "TRAIN", trainName: "Rajdhani", trainNo: "12952", priceInr: 2100 }],
    liveTrainFareFetcher: async () => ({ liveFare: null }),
    discoverer: async (city) => makeSampleDests(city),
    hotelSearcher: async () => [{ hotelId: "h_sio", name: "Socket Hotel", pricePerNightInr: 6500, geoCode: { latitude: 15.5, longitude: 73.8 } }],
    matrixCalculator: makeMatrixCalculator({ calls: 0 }),
    llmFactory: () => new MockStreamingLlm({ streaming: true }),
    checkpointer: new MemorySaver()
  });

  const server = http.createServer();
  const io = initSocketIO(server, { appOverride: app });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const client = ioClient(`http://127.0.0.1:${port}`, { transports: ["websocket"] });

  const stages = [];
  const tokens = [];
  let interruptCount = 0;

  try {
    await new Promise((resolve) => client.on("connect", resolve));

    client.on("plan:stage", (d) => stages.push(d.stage));
    client.on("agent:token", (d) => tokens.push(d.token));

    // Step 1: plan:start -> streams tokens + pauses at TRANSPORT_SELECTION
    const firstInterrupt = await new Promise((resolve, reject) => {
      client.once("plan:interrupt", (d) => {
        interruptCount++;
        resolve(d);
      });
      client.once("plan:error", (e) => reject(new Error(e.message)));
      client.emit("plan:start", {
        threadId: "sio_thread_1",
        planningSessionId: "sio_sess_1",
        origin: "Mumbai, Maharashtra",
        destination: "Goa, India",
        departureDate: "2026-12-30",
        passengers: 2
      });
    });

    assert.equal(firstInterrupt.interrupt.type, "TRANSPORT_SELECTION");
    assert.ok(tokens.length >= 5, "Real LLM tokens must stream incrementally via agent:token");
    assert.ok(stages.includes("SEARCHING_TRANSPORT"));

    const tokenCountAfterStep1 = tokens.length;

    // Step 2: plan:resume (transport) -> pauses at HOTEL_SELECTION
    const secondInterrupt = await new Promise((resolve, reject) => {
      client.once("plan:interrupt", (d) => {
        interruptCount++;
        resolve(d);
      });
      client.once("plan:error", (e) => reject(new Error(e.message)));
      client.emit("plan:resume", {
        threadId: "sio_thread_1",
        selectedTransport: { id: "FL-9", type: "FLIGHT", airline: "Air India", priceInr: 5200 }
      });
    });

    assert.equal(secondInterrupt.interrupt.type, "HOTEL_SELECTION");
    assert.ok(tokens.length > tokenCountAfterStep1, "Hotel summary must also stream LLM tokens");
    assert.ok(stages.includes("CHECKING_CITY_GRAPH"));
    assert.ok(stages.includes("SEARCHING_HOTELS"));

    // Step 3: plan:resume (hotel) -> plan:complete + temp graph deleted
    const completed = await new Promise((resolve, reject) => {
      client.once("plan:complete", resolve);
      client.once("plan:error", (e) => reject(new Error(e.message)));
      client.emit("plan:resume", {
        threadId: "sio_thread_1",
        selectedHotel: { hotelId: "h_sio", name: "Socket Hotel", geoCode: { latitude: 15.5, longitude: 73.8 } }
      });
    });

    assert.equal(interruptCount, 2);
    assert.equal(completed.status, "COMPLETED");
    assert.equal(completed.tempGraphCleanedUp, true);
    assert.equal(completed.itinerary.legs.length, 6);
    assert.ok(stages.includes("OPTIMIZING_ITINERARY"));
    assert.equal(store.tempHotels.size, 0);
  } finally {
    client.disconnect();
    io?.close();
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
});
