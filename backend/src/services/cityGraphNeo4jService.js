import { getNeo4jSession } from "../config/neo4j.js";
import { normalizeCityName, normalizeCityId } from "../utils/cityNormalizer.js";
import { isValidCoordinate } from "./osrmService.js";

const GRAPH_VERSION = "v6";

/**
 * Checks Neo4j for an existing PERMANENT City -> >=8 Destination graph
 * and cached Destination -> Destination ROAD_DISTANCE relationships.
 * Permanent graphs never contain Hotel nodes.
 */
export async function checkCityGraphInNeo4j(city, { sessionFactory = getNeo4jSession } = {}) {
  const canonicalCity = normalizeCityName(city);
  const cityId = normalizeCityId(canonicalCity);
  const session = sessionFactory ? sessionFactory() : null;

  if (!session) {
    return {
      exists: false,
      cityId,
      cityName: canonicalCity,
      cityNode: null,
      destinations: [],
      edges: [],
      neo4jAvailable: false
    };
  }

  try {
    const cityRes = await session.run(
      `MATCH (c:City { cityId: $cityId, graphVersion: $graphVersion })
       OPTIONAL MATCH (c)-[rel:HAS_DESTINATION]->(d:Destination)
       WITH c, d, rel
       ORDER BY rel.rank ASC
       RETURN c.cityId AS cityId, c.name AS cityName, c.theme AS theme,
              c.graphVersion AS graphVersion, c.updatedAt AS updatedAt,
              collect(CASE WHEN d IS NOT NULL THEN {
                id: d.id,
                xid: d.xid,
                name: d.name,
                description: d.description,
                latitude: d.latitude,
                longitude: d.longitude,
                category: d.category,
                image: d.image,
                rating: d.rating,
                city: d.city
              } ELSE null END) AS destinations`,
      { cityId, graphVersion: GRAPH_VERSION }
    );

    if (!cityRes.records || cityRes.records.length === 0) {
      return {
        exists: false,
        cityId,
        cityName: canonicalCity,
        cityNode: null,
        destinations: [],
        edges: [],
        neo4jAvailable: true
      };
    }

    const record = cityRes.records[0];
    const rawDestinations = (record.get("destinations") || []).filter(Boolean);
    const validDestinations = rawDestinations.filter(
      (d) =>
        d.id &&
        d.name &&
        isValidCoordinate(Number(d.latitude), Number(d.longitude))
    ).map((d) => ({
      ...d,
      latitude: Number(d.latitude),
      longitude: Number(d.longitude),
      rating: d.rating !== undefined && d.rating !== null ? Number(d.rating) : null
    }));

    if (validDestinations.length < 8) {
      return {
        exists: false,
        cityId,
        cityName: canonicalCity,
        cityNode: null,
        destinations: [],
        edges: [],
        neo4jAvailable: true
      };
    }

    const topN = validDestinations.slice(0, 8);
    const topIds = new Set(topN.map((d) => d.id));

    // Retrieve cached Destination -> Destination road distances
    const edgeRes = await session.run(
      `MATCH (c:City { cityId: $cityId })-[:HAS_DESTINATION]->(d1:Destination)
       MATCH (d1)-[r:ROAD_DISTANCE]->(d2:Destination)<-[:HAS_DESTINATION]-(c)
       RETURN d1.id AS fromId, d2.id AS toId,
              r.distanceMeters AS distanceMeters,
              r.durationSeconds AS durationSeconds,
              r.calculatedAt AS calculatedAt,
              r.provider AS provider`,
      { cityId }
    );

    const edges = (edgeRes.records || [])
      .map((r) => ({
        fromId: r.get("fromId"),
        toId: r.get("toId"),
        distanceMeters: Number(r.get("distanceMeters")),
        durationSeconds: Number(r.get("durationSeconds")),
        calculatedAt: r.get("calculatedAt"),
        provider: r.get("provider") || "OSRM"
      }))
      .filter(
        (e) =>
          topIds.has(e.fromId) &&
          topIds.has(e.toId) &&
          Number.isFinite(e.distanceMeters) &&
          Number.isFinite(e.durationSeconds)
      );

    return {
      exists: true,
      neo4jAvailable: true,
      cityId,
      cityName: canonicalCity,
      cityNode: {
        cityId: record.get("cityId"),
        name: record.get("cityName") || canonicalCity,
        theme: record.get("theme"),
        graphVersion: record.get("graphVersion"),
        updatedAt: record.get("updatedAt")
      },
      destinations: topN,
      edges
    };
  } finally {
    await session.close();
  }
}

/**
 * Saves or updates the PERMANENT City -> 8 Destinations Neo4j graph
 * along with Destination -> Destination OSRM road distances & durations.
 * Strictly NEVER stores any Hotel nodes or hotel relationships.
 */
export async function saveInitialCityGraphInNeo4j(
  { city, theme = "", destinations = [], edges = [] },
  { sessionFactory = getNeo4jSession } = {}
) {
  const canonicalCity = normalizeCityName(city);
  const cityId = normalizeCityId(canonicalCity);
  const session = sessionFactory ? sessionFactory() : null;
  if (!session) {
    return { saved: false, neo4jAvailable: false, cityId, cityName: canonicalCity };
  }

  const now = new Date().toISOString();
  const rankedDestinations = destinations.slice(0, 8).map((d, idx) => ({
    ...d,
    xid: d.xid || null,
    city: canonicalCity,
    latitude: Number(d.latitude),
    longitude: Number(d.longitude),
    image: d.image || null,
    rank: idx + 1,
    rating: d.rating !== undefined && d.rating !== null ? Number(d.rating) : null
  }));

  try {
    // 1. MERGE permanent City node
    await session.run(
      `MERGE (c:City { cityId: $cityId })
       SET c.name = $cityName,
           c.theme = $theme,
           c.graphVersion = $graphVersion,
           c.updatedAt = $updatedAt`,
      {
        cityId,
        cityName: canonicalCity,
        theme,
        graphVersion: GRAPH_VERSION,
        updatedAt: now
      }
    );

    // 2. MERGE permanent Destination nodes and City -[:HAS_DESTINATION]-> Destination
    await session.run(
      `MATCH (c:City { cityId: $cityId })
       UNWIND $destinations AS d
       MERGE (dest:Destination { id: d.id })
       SET dest.name = d.name,
           dest.xid = d.xid,
           dest.description = d.description,
           dest.latitude = d.latitude,
           dest.longitude = d.longitude,
           dest.category = d.category,
           dest.image = d.image,
           dest.rating = d.rating,
           dest.city = d.city
       MERGE (c)-[rel:HAS_DESTINATION]->(dest)
       SET rel.rank = d.rank`,
      { cityId, destinations: rankedDestinations }
    );

    // 3. MERGE permanent Destination -[:ROAD_DISTANCE]-> Destination OSRM edges
    if (edges.length > 0) {
      await session.run(
        `UNWIND $edges AS e
         MATCH (d1:Destination { id: e.fromId })
         MATCH (d2:Destination { id: e.toId })
         MERGE (d1)-[r:ROAD_DISTANCE]->(d2)
         SET r.distanceMeters = e.distanceMeters,
             r.durationSeconds = e.durationSeconds,
             r.calculatedAt = e.calculatedAt,
             r.provider = e.provider`,
        { edges }
      );
    }

    return {
      saved: true,
      neo4jAvailable: true,
      cityId,
      cityName: canonicalCity,
      destinationsCount: rankedDestinations.length,
      edgesCount: edges.length
    };
  } finally {
    await session.close();
  }
}

/**
 * Creates a completely isolated TEMPORARY Neo4j graph for a single planningSessionId.
 * - Copies the permanent destination nodes and destination-to-destination OSRM edges
 *   into session-scoped :TempCity / :TempDestination nodes (never mutating :City / :Destination).
 * - Adds a session-scoped :TempHotel node with real coordinates.
 * - Connects :TempHotel <-> :TempDestination with OSRM road distances & durations.
 */
export async function createTemporaryHotelGraphInNeo4j(
  {
    planningSessionId,
    city,
    destinations = [],
    destinationEdges = [],
    hotel,
    hotelEdges = []
  },
  { sessionFactory = getNeo4jSession } = {}
) {
  if (!planningSessionId) {
    throw new Error("planningSessionId is required to create an isolated temporary graph.");
  }

  const canonicalCity = normalizeCityName(city);
  const cityId = normalizeCityId(canonicalCity);
  const session = sessionFactory ? sessionFactory() : null;
  if (!session) {
    return {
      created: false,
      neo4jAvailable: false,
      planningSessionId,
      cityId
    };
  }

  const now = new Date().toISOString();
  const baseHotelId = String(hotel.hotelId || hotel.id || `hotel_${normalizeCityId(hotel.name)}`);
  const tempHotelId = `${planningSessionId}::${baseHotelId}`;

  const tempDestinations = destinations.slice(0, 8).map((d, idx) => ({
    tempId: `${planningSessionId}::${d.id}`,
    id: d.id,
    name: d.name,
    description: d.description || "",
    latitude: Number(d.latitude),
    longitude: Number(d.longitude),
    category: d.category || "LANDMARK",
    rating: d.rating !== undefined && d.rating !== null ? Number(d.rating) : null,
    city: canonicalCity,
    rank: idx + 1
  }));

  const tempDestEdges = (destinationEdges || []).map((e) => ({
    fromTempId: `${planningSessionId}::${e.fromId}`,
    toTempId: `${planningSessionId}::${e.toId}`,
    fromId: e.fromId,
    toId: e.toId,
    distanceMeters: Math.round(Number(e.distanceMeters)),
    durationSeconds: Math.round(Number(e.durationSeconds)),
    calculatedAt: e.calculatedAt || now,
    provider: e.provider || "OSRM"
  }));

  const tempHotelEdges = (hotelEdges || []).map((e) => ({
    destTempId: `${planningSessionId}::${e.destinationId}`,
    destinationId: e.destinationId,
    outboundDistanceMeters: Math.round(Number(e.outboundDistanceMeters)),
    outboundDurationSeconds: Math.round(Number(e.outboundDurationSeconds)),
    inboundDistanceMeters: Math.round(Number(e.inboundDistanceMeters)),
    inboundDurationSeconds: Math.round(Number(e.inboundDurationSeconds)),
    calculatedAt: e.calculatedAt || now,
    provider: e.provider || "OSRM"
  }));

  try {
    // 1. Create isolated TempCity node
    await session.run(
      `MERGE (tc:TempCity { planningSessionId: $planningSessionId, cityId: $cityId })
       SET tc.name = $cityName,
           tc.createdAt = $createdAt`,
      {
        planningSessionId,
        cityId,
        cityName: canonicalCity,
        createdAt: now
      }
    );

    // 2. Copy Destination nodes into isolated TempDestination nodes for this session
    await session.run(
      `MATCH (tc:TempCity { planningSessionId: $planningSessionId, cityId: $cityId })
       UNWIND $destinations AS d
       MERGE (td:TempDestination { tempId: d.tempId })
       SET td.planningSessionId = $planningSessionId,
           td.id = d.id,
           td.name = d.name,
           td.description = d.description,
           td.latitude = d.latitude,
           td.longitude = d.longitude,
           td.category = d.category,
           td.rating = d.rating,
           td.city = d.city
       MERGE (tc)-[rel:TEMP_HAS_DESTINATION]->(td)
       SET rel.planningSessionId = $planningSessionId,
           rel.rank = d.rank`,
      { planningSessionId, cityId, destinations: tempDestinations }
    );

    // 3. Copy Destination -> Destination edges (or read from permanent graph if not provided)
    if (tempDestEdges.length > 0) {
      await session.run(
        `UNWIND $edges AS e
         MATCH (td1:TempDestination { tempId: e.fromTempId, planningSessionId: $planningSessionId })
         MATCH (td2:TempDestination { tempId: e.toTempId, planningSessionId: $planningSessionId })
         MERGE (td1)-[r:TEMP_ROAD_DISTANCE]->(td2)
         SET r.planningSessionId = $planningSessionId,
             r.distanceMeters = e.distanceMeters,
             r.durationSeconds = e.durationSeconds,
             r.calculatedAt = e.calculatedAt,
             r.provider = e.provider`,
        { planningSessionId, edges: tempDestEdges }
      );
    } else {
      // Copy directly in Neo4j from the permanent Destination -> Destination ROAD_DISTANCE edges
      await session.run(
        `MATCH (c:City { cityId: $cityId })-[:HAS_DESTINATION]->(d1:Destination)-[r:ROAD_DISTANCE]->(d2:Destination)<-[:HAS_DESTINATION]-(c)
         MATCH (td1:TempDestination { planningSessionId: $planningSessionId, id: d1.id })
         MATCH (td2:TempDestination { planningSessionId: $planningSessionId, id: d2.id })
         MERGE (td1)-[tr:TEMP_ROAD_DISTANCE]->(td2)
         SET tr.planningSessionId = $planningSessionId,
             tr.distanceMeters = r.distanceMeters,
             tr.durationSeconds = r.durationSeconds,
             tr.calculatedAt = r.calculatedAt,
             tr.provider = r.provider`,
        { planningSessionId, cityId }
      );
    }

    // 4. Create isolated TempHotel node and connect TempCity -> TempHotel
    await session.run(
      `MATCH (tc:TempCity { planningSessionId: $planningSessionId, cityId: $cityId })
       MERGE (th:TempHotel { tempId: $tempHotelId })
       SET th.planningSessionId = $planningSessionId,
           th.id = $hotelId,
           th.name = $name,
           th.city = $cityName,
           th.latitude = $latitude,
           th.longitude = $longitude,
           th.starRating = $starRating,
           th.pricePerNightInr = $pricePerNightInr,
           th.providerReference = $providerReference,
           th.createdAt = $createdAt
       MERGE (tc)-[rel:TEMP_HAS_HOTEL]->(th)
       SET rel.planningSessionId = $planningSessionId`,
      {
        planningSessionId,
        cityId,
        tempHotelId,
        hotelId: baseHotelId,
        name: hotel.name,
        cityName: canonicalCity,
        latitude: Number(hotel.latitude),
        longitude: Number(hotel.longitude),
        starRating: hotel.starRating ? Number(hotel.starRating) : null,
        pricePerNightInr: hotel.pricePerNightInr ? Number(hotel.pricePerNightInr) : null,
        providerReference: hotel.providerReference || "LITEAPI",
        createdAt: now
      }
    );

    // 5. Connect TempHotel <-> TempDestination with OSRM road distances & durations
    if (tempHotelEdges.length > 0) {
      await session.run(
        `MATCH (th:TempHotel { tempId: $tempHotelId, planningSessionId: $planningSessionId })
         UNWIND $edges AS e
         MATCH (td:TempDestination { tempId: e.destTempId, planningSessionId: $planningSessionId })
         MERGE (th)-[rOut:TEMP_ROAD_DISTANCE]->(td)
         SET rOut.planningSessionId = $planningSessionId,
             rOut.distanceMeters = e.outboundDistanceMeters,
             rOut.durationSeconds = e.outboundDurationSeconds,
             rOut.calculatedAt = e.calculatedAt,
             rOut.provider = e.provider
         MERGE (td)-[rIn:TEMP_ROAD_DISTANCE]->(th)
         SET rIn.planningSessionId = $planningSessionId,
             rIn.distanceMeters = e.inboundDistanceMeters,
             rIn.durationSeconds = e.inboundDurationSeconds,
             rIn.calculatedAt = e.calculatedAt,
             rIn.provider = e.provider`,
        { planningSessionId, tempHotelId, edges: tempHotelEdges }
      );
    }

    return {
      created: true,
      neo4jAvailable: true,
      planningSessionId,
      cityId,
      tempHotelId,
      destinationsCount: tempDestinations.length,
      hotelEdgesCount: tempHotelEdges.length
    };
  } finally {
    await session.close();
  }
}

/**
 * Reads back the complete (1 + N) x (1 + N) distance & duration matrices
 * from the session's isolated temporary Neo4j graph.
 */
export async function readTemporaryGraphMatricesFromNeo4j(
  { planningSessionId, destinations = [] },
  { sessionFactory = getNeo4jSession } = {}
) {
  const session = sessionFactory ? sessionFactory() : null;
  if (!session || !planningSessionId || !destinations.length) {
    return null;
  }

  const n = destinations.length;
  const idxById = new Map(destinations.map((d, i) => [d.id, i + 1]));
  const distances = Array.from({ length: n + 1 }, (_, r) =>
    Array.from({ length: n + 1 }, (_, c) => (r === c ? 0 : null))
  );
  const durations = Array.from({ length: n + 1 }, (_, r) =>
    Array.from({ length: n + 1 }, (_, c) => (r === c ? 0 : null))
  );

  try {
    // Hotel <-> Destination edges
    const hotelRes = await session.run(
      `MATCH (th:TempHotel { planningSessionId: $planningSessionId })-[rOut:TEMP_ROAD_DISTANCE]->(td:TempDestination { planningSessionId: $planningSessionId })
       OPTIONAL MATCH (td)-[rIn:TEMP_ROAD_DISTANCE]->(th)
       RETURN td.id AS destId,
              rOut.distanceMeters AS outDist, rOut.durationSeconds AS outDur,
              rIn.distanceMeters AS inDist, rIn.durationSeconds AS inDur`,
      { planningSessionId }
    );

    for (const rec of hotelRes.records || []) {
      const dIdx = idxById.get(rec.get("destId"));
      if (!dIdx) continue;
      const outDist = rec.get("outDist");
      const outDur = rec.get("outDur");
      const inDist = rec.get("inDist");
      const inDur = rec.get("inDur");
      if (outDist !== null && outDist !== undefined) distances[0][dIdx] = Number(outDist);
      if (outDur !== null && outDur !== undefined) durations[0][dIdx] = Number(outDur);
      if (inDist !== null && inDist !== undefined) distances[dIdx][0] = Number(inDist);
      if (inDur !== null && inDur !== undefined) durations[dIdx][0] = Number(inDur);
    }

    // Destination -> Destination edges
    const destRes = await session.run(
      `MATCH (td1:TempDestination { planningSessionId: $planningSessionId })-[r:TEMP_ROAD_DISTANCE]->(td2:TempDestination { planningSessionId: $planningSessionId })
       RETURN td1.id AS fromId, td2.id AS toId,
              r.distanceMeters AS dist, r.durationSeconds AS dur`,
      { planningSessionId }
    );

    for (const rec of destRes.records || []) {
      const i = idxById.get(rec.get("fromId"));
      const j = idxById.get(rec.get("toId"));
      if (!i || !j) continue;
      const dist = rec.get("dist");
      const dur = rec.get("dur");
      if (dist !== null && dist !== undefined) distances[i][j] = Number(dist);
      if (dur !== null && dur !== undefined) durations[i][j] = Number(dur);
    }

    // Verify matrix completeness before returning
    for (let r = 0; r <= n; r++) {
      for (let c = 0; c <= n; c++) {
        if (r === c) continue;
        if (!Number.isFinite(distances[r][c]) || !Number.isFinite(durations[r][c])) {
          return null;
        }
      }
    }

    return { distances, durations };
  } finally {
    await session.close();
  }
}

/**
 * Deletes ONLY the temporary Neo4j graph belonging to the given planningSessionId.
 * Safe to retry (idempotent). Never touches permanent :City or :Destination nodes
 * or any other user's planningSessionId.
 */
export async function deleteTemporaryHotelGraphInNeo4j(
  planningSessionId,
  { sessionFactory = getNeo4jSession, maxRetries = 2 } = {}
) {
  if (!planningSessionId) {
    return { deleted: false, reason: "Missing planningSessionId" };
  }

  let lastError = null;
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    const session = sessionFactory ? sessionFactory() : null;
    if (!session) {
      return { deleted: false, neo4jAvailable: false, planningSessionId };
    }

    try {
      const res = await session.run(
        `MATCH (n)
         WHERE (n:TempCity OR n:TempDestination OR n:TempHotel)
           AND n.planningSessionId = $planningSessionId
         WITH collect(n) AS tempNodes
         FOREACH (node IN tempNodes | DETACH DELETE node)
         RETURN size(tempNodes) AS deletedCount`,
        { planningSessionId }
      );

      const deletedCountRaw = res.records?.[0]?.get("deletedCount");
      const deletedCount =
        typeof deletedCountRaw?.toNumber === "function"
          ? deletedCountRaw.toNumber()
          : Number(deletedCountRaw || 0);

      return {
        deleted: true,
        neo4jAvailable: true,
        planningSessionId,
        deletedCount
      };
    } catch (err) {
      lastError = err;
      if (attempt < maxRetries) {
        await new Promise((resolve) => setTimeout(resolve, 250 * attempt));
      }
    } finally {
      await session.close();
    }
  }

  throw new Error(
    `Failed to delete temporary Neo4j graph for session "${planningSessionId}": ${lastError?.message || "Unknown error"}`
  );
}

/**
 * Backward-compatible alias that delegates to isolated temporary graph creation
 * when planningSessionId is supplied, preventing hotel nodes from polluting permanent graphs.
 */
export async function completeCityGraphWithHotelInNeo4j(
  { planningSessionId, city, destinations = [], destinationEdges = [], hotel, hotelEdges = [] },
  options = {}
) {
  if (!planningSessionId) {
    throw new Error("planningSessionId is required; hotels must never be persisted to the permanent city graph.");
  }
  return createTemporaryHotelGraphInNeo4j(
    { planningSessionId, city, destinations, destinationEdges, hotel, hotelEdges },
    options
  );
}
