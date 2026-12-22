import "../src/config/env.js";
import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";
import { traceable } from "langsmith/traceable";
import { MemorySaver } from "@langchain/langgraph";
import { config } from "../src/config/env.js";
import { verifyNeo4jConnection, getNeo4jSession, closeNeo4jDriver } from "../src/config/neo4j.js";
import { searchFlights } from "../src/services/flightService.js";
import { searchTrains } from "../src/services/trainService.js";
import { getOsrmTableMatrix } from "../src/services/osrmService.js";
import {
  checkCityGraphInNeo4j,
  saveInitialCityGraphInNeo4j
} from "../src/services/cityGraphNeo4jService.js";
import {
  buildDestinationPlanningGraph,
  discoverTopDestinationsReal
} from "../src/agent/destinationPlanningGraph.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPORT_PATH = path.join(__dirname, "reports", "cv-benchmark-latest.json");

function futureIsoDate(daysAhead = 21) {
  return new Date(Date.now() + daysAhead * 86400_000).toISOString().split("T")[0];
}

function percentile(sortedNums, p) {
  if (!sortedNums.length) return 0;
  const idx = Math.min(sortedNums.length - 1, Math.max(0, Math.ceil((p / 100) * sortedNums.length) - 1));
  return sortedNums[idx];
}

/**
 * 1. Parallel Transport Fan-Out (START -> flight_search + train_search) vs Sequential Baseline
 */
const benchmarkParallelTransport = traceable(
  async function benchmarkParallelTransport() {
    const depDate = futureIsoDate(21);
    let flightMs = null;
    let trainMs = null;
    let flightCount = 0;
    let trainCount = 0;
    let flightErr = null;
    let trainErr = null;

    const graphApp = buildDestinationPlanningGraph({
      sessionFactory: () => null,
      flightSearcher: async (args) => {
        const t0 = performance.now();
        try {
          const res = await searchFlights(args);
          flightCount = res?.length || 0;
          return res;
        } catch (err) {
          flightErr = err.message;
          throw err;
        } finally {
          flightMs = Math.round(performance.now() - t0);
        }
      },
      trainSearcher: async (args) => {
        const t0 = performance.now();
        try {
          const res = await searchTrains(args);
          trainCount = res?.length || 0;
          return res;
        } catch (err) {
          trainErr = err.message;
          throw err;
        } finally {
          trainMs = Math.round(performance.now() - t0);
        }
      },
      llmFactory: () => null,
      checkpointer: new MemorySaver()
    });

    const wallStart = performance.now();
    try {
      await graphApp.invoke(
        {
          threadId: `bench_parallel_${Date.now()}`,
          planningSessionId: `bench_sess_${Date.now()}`,
          origin: "Delhi",
          selectedCity: "Mumbai",
          departureDate: depDate,
          passengers: 1
        },
        { configurable: { thread_id: `bench_parallel_${Date.now()}` } }
      );
    } catch (err) {
      console.warn("[Benchmark] Parallel live transport warning:", err.message);
    }
    const parallelWallMs = Math.round(performance.now() - wallStart);

    const safeFlightMs = flightMs ?? 0;
    const safeTrainMs = trainMs ?? 0;
    const sequentialEquivalentMs = safeFlightMs + safeTrainMs;
    const savedMs = Math.max(0, sequentialEquivalentMs - parallelWallMs);
    const reductionPct =
      sequentialEquivalentMs > 0
        ? Number(((savedMs / sequentialEquivalentMs) * 100).toFixed(1))
        : 0;

    return {
      route: "Delhi -> Mumbai",
      departureDate: depDate,
      flightMs: safeFlightMs,
      trainMs: safeTrainMs,
      flightCount,
      trainCount,
      flightErr,
      trainErr,
      sequentialEquivalentMs,
      parallelWallMs,
      latencySavedMs: savedMs,
      latencyReductionPct: reductionPct
    };
  },
  { name: "benchmark_parallel_transport" }
);

/**
 * 2. Neo4j City Graph Cache Hit vs Cold Cache Miss (GRAPH_VERSION = "v6")
 */
const benchmarkNeo4jCityCache = traceable(
  async function benchmarkNeo4jCityCache() {
    const neo4jOk = await verifyNeo4jConnection();

    const tDiscover0 = performance.now();
    const destinations = await discoverTopDestinationsReal("Jaipur", {
      numberOfDestinations: 8,
      travelTheme: "Heritage and Forts"
    });
    const discoveryMs = Math.round(performance.now() - tDiscover0);

    const tOsrm0 = performance.now();
    const matrix = await getOsrmTableMatrix(destinations);
    const osrm8x8Ms = Math.round(performance.now() - tOsrm0);

    const benchCityName = "BenchJaipur";
    const benchCityId = "benchjaipur";
    const benchDests = destinations.map((d, i) => ({
      ...d,
      id: `${benchCityId}_${i + 1}`
    }));

    const edges = [];
    for (let i = 0; i < benchDests.length; i++) {
      for (let j = 0; j < benchDests.length; j++) {
        if (i === j) continue;
        edges.push({
          fromId: benchDests[i].id,
          toId: benchDests[j].id,
          distanceMeters: Math.round(Number(matrix.distances[i][j])),
          durationSeconds: Math.round(Number(matrix.durations[i][j])),
          calculatedAt: matrix.calculatedAt,
          provider: matrix.provider || "OSRM"
        });
      }
    }

    let neo4jWriteMs = null;
    const warmReadSamples = [];

    if (neo4jOk) {
      const tWrite0 = performance.now();
      await saveInitialCityGraphInNeo4j({
        city: benchCityName,
        theme: "Heritage and Forts",
        destinations: benchDests,
        edges
      });
      neo4jWriteMs = Math.round(performance.now() - tWrite0);

      try {
        for (let i = 0; i < 5; i++) {
          const tRead0 = performance.now();
          const res = await checkCityGraphInNeo4j(benchCityName);
          const readMs = Math.round(performance.now() - tRead0);
          if (!res.exists || res.destinations.length < 8 || res.edges.length < 56) {
            throw new Error("Warm Neo4j cache read verification failed.");
          }
          warmReadSamples.push(readMs);
        }
      } finally {
        const session = getNeo4jSession();
        if (session) {
          try {
            await session.run(
              `MATCH (c:City { cityId: $benchCityId })
               OPTIONAL MATCH (c)-[:HAS_DESTINATION]->(d:Destination)
               DETACH DELETE c, d`,
              { benchCityId }
            );
          } finally {
            await session.close();
          }
        }
      }
    }

    const totalColdMissMs = discoveryMs + osrm8x8Ms + (neo4jWriteMs ?? 0);
    const sortedWarm = [...warmReadSamples].sort((a, b) => a - b);
    const warmP50Ms = percentile(sortedWarm, 50);
    const warmP95Ms = percentile(sortedWarm, 95);
    const warmAvgMs = warmReadSamples.length
      ? Math.round(warmReadSamples.reduce((a, b) => a + b, 0) / warmReadSamples.length)
      : 0;
    const speedupX =
      warmP50Ms > 0 ? Number((totalColdMissMs / warmP50Ms).toFixed(1)) : null;
    const savingsPct =
      totalColdMissMs > 0 && warmP50Ms > 0
        ? Number((((totalColdMissMs - warmP50Ms) / totalColdMissMs) * 100).toFixed(2))
        : null;

    return {
      neo4jConnected: neo4jOk,
      cityTested: "Jaipur (isolated BenchJaipur cache test)",
      coldMissBreakdownMs: {
        discoveryMs,
        osrm8x8Ms,
        neo4jWriteMs,
        totalColdMissMs
      },
      warmCacheHitMs: {
        samples: warmReadSamples,
        avgMs: warmAvgMs,
        p50Ms: warmP50Ms,
        p95Ms: warmP95Ms
      },
      speedupX,
      latencyReductionPct: savingsPct
    };
  },
  { name: "benchmark_neo4j_city_cache" }
);

async function main() {
  process.env.LANGSMITH_TRACING = config.langsmithApiKey ? "true" : "false";

  console.log("[CV-Benchmark] Running Parallel Transport & Neo4j City Cache benchmarks...");
  try {
    const transport = await benchmarkParallelTransport();
    const neo4jCache = await benchmarkNeo4jCityCache();

    const report = {
      timestamp: new Date().toISOString(),
      transportParallelization: transport,
      neo4jCityGraphCache: neo4jCache
    };

    await fs.mkdir(path.dirname(REPORT_PATH), { recursive: true });
    await fs.writeFile(REPORT_PATH, JSON.stringify(report, null, 2), "utf8");

    console.log("\n=== Measured Benchmark Report ===");
    console.log(JSON.stringify(report, null, 2));
    console.log(`\nSaved benchmark JSON to: ${REPORT_PATH}`);
  } finally {
    await closeNeo4jDriver();
  }
  process.exit(0);
}

main().catch((err) => {
  console.error("[CV-Benchmark] Fatal error:", err);
  process.exit(1);
});
