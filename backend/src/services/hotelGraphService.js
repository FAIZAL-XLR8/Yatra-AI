import axios from "axios";
import { getNeo4jSession } from "../config/neo4j.js";
import { discoverAttractions, getRoadRoute } from "./attractionGraphService.js";
import { normalizeCityName } from "../utils/cityNormalizer.js";
import Trip from "../models/Trip.js";

// ─── Resolve hotel coordinates via OpenStreetMap ──────────────────────────────
async function resolveCoordinates(hotelName, city) {
  // Try hotel + city first, fall back to just city center
  for (const query of [`${hotelName}, ${city}`, city]) {
    try {
      const { data } = await axios.get("https://nominatim.openstreetmap.org/search", {
        params: { q: query, format: "json", limit: 1 },
        headers: { "User-Agent": "YatraAI/1.0" },
        timeout: 7000
      });
      if (data[0]?.lat && data[0]?.lon) {
        return { latitude: parseFloat(data[0].lat), longitude: parseFloat(data[0].lon) };
      }
    } catch {}
  }
  return null;
}

// ─── Main: Link hotel to attractions in Neo4j ─────────────────────────────────
//
//  Graph schema (simple — hotel is the center, attractions are spokes):
//
//    (:Hotel { id, name, city, lat, lon })
//       -[:ROAD_ROUTE { distanceKm, durationMins }]->
//    (:Attraction { id, name, city, lat, lon, category, estVisitHours })
//
//  No attraction-to-attraction edges. The optimizer uses OSRM Trip API
//  to order attractions — Neo4j is only for hotel↔attraction distances.
//
export async function linkHotelToAttractions({ tripId, destinationCity, hotelId, hotelName, latitude, longitude }) {
  const canonicalCity = normalizeCityName(destinationCity);
  if (!canonicalCity || !hotelName) throw new Error("destinationCity and hotelName are required.");

  // 1. Resolve hotel coordinates
  let lat = parseFloat(latitude), lon = parseFloat(longitude);
  if (!lat || !lon || isNaN(lat) || isNaN(lon)) {
    const resolved = await resolveCoordinates(hotelName, canonicalCity);
    if (!resolved) throw new Error(`Cannot resolve coordinates for "${hotelName}" in "${canonicalCity}".`);
    lat = resolved.latitude;
    lon = resolved.longitude;
  }

  // 2. Discover attractions for this city via OpenStreetMap
  const attractions = await discoverAttractions(canonicalCity);
  if (!attractions.length) throw new Error(`No attractions found for "${canonicalCity}".`);

  // 3. Compute OSRM road distance from hotel to each attraction
  const edges = [];
  for (const attr of attractions) {
    const { distanceKm, durationMins } = await getRoadRoute(lat, lon, attr.latitude, attr.longitude);
    edges.push({ attractionId: attr.id, distanceKm, durationMins });
  }

  // 4. Use a session-scoped temporary hotel node in Neo4j, then clean up temporary hotel nodes
  const cleanCity = canonicalCity.toLowerCase();
  const planningSessionId = `legacy_${tripId || Date.now()}`;
  const cleanHotelId = `${planningSessionId}::${hotelId || `hotel_${hotelName.toLowerCase().replace(/\W/g, "_").slice(0, 24)}`}`;
  const session = getNeo4jSession();

  if (session) {
    try {
      // Upsert permanent attraction nodes (never storing hotels permanently)
      await session.run(
        `UNWIND $attractions AS a
         MERGE (n:Attraction { id: a.id })
         SET n.name = a.name, n.city = a.city, n.latitude = a.latitude, n.longitude = a.longitude,
             n.category = a.category, n.estVisitHours = a.estVisitHours`,
        { attractions }
      );

      // Create temporary hotel node + routes scoped to planningSessionId
      await session.run(
        `MERGE (h:TempHotel { tempId: $id })
         SET h.planningSessionId = $planningSessionId,
             h.name = $name, h.city = $city, h.latitude = $lat, h.longitude = $lon`,
        { id: cleanHotelId, planningSessionId, name: hotelName, city: cleanCity, lat, lon }
      );

      await session.run(
        `UNWIND $edges AS e
         MATCH (h:TempHotel { tempId: $hotelId, planningSessionId: $planningSessionId })
         MATCH (a:Attraction { id: e.attractionId })
         MERGE (h)-[r:TEMP_ROAD_ROUTE]->(a)
         SET r.planningSessionId = $planningSessionId,
             r.distanceKm = e.distanceKm, r.durationMins = e.durationMins`,
        { hotelId: cleanHotelId, planningSessionId, edges }
      );
    } finally {
      // Always clean up temporary hotel node so permanent graph stays hotel-free
      try {
        await session.run(
          `MATCH (h:TempHotel { planningSessionId: $planningSessionId }) DETACH DELETE h`,
          { planningSessionId }
        );
      } catch (cleanupErr) {
        console.warn("[HotelGraph] Temporary hotel cleanup warning:", cleanupErr.message);
      }
      await session.close();
    }
  }

  // 5. Update trip workflow in MongoDB
  if (tripId) {
    const trip = await Trip.findById(tripId);
    if (trip) {
      trip.workflowStatus = "HOTEL_GRAPH_LINKED";
      if (trip.selectedHotel) trip.selectedHotel.geoCode = { latitude: lat, longitude: lon };
      await trip.save();
    }
  }

  return {
    hotelId: cleanHotelId, hotelName, city: canonicalCity,
    latitude: lat, longitude: lon,
    attractionsLinked: attractions.length,
    routesCreated: edges.length
  };
}
