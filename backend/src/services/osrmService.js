import axios from "axios";

const OSRM_BASE_URL = "https://router.project-osrm.org";

/**
 * Validates that a point has finite numeric latitude and longitude.
 */
export function isValidCoordinate(lat, lon) {
  return (
    typeof lat === "number" &&
    typeof lon === "number" &&
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= -90 &&
    lat <= 90 &&
    lon >= -180 &&
    lon <= 180
  );
}

/**
 * Fetches an N x N real road-network distance (meters) and duration (seconds)
 * matrix from OSRM Table API.
 * Never falls back to straight-line Haversine distances.
 *
 * @param {Array<{ latitude: number, longitude: number, name?: string }>} points
 * @param {Object} [options]
 * @param {number[]} [options.sources] - Optional source indices
 * @param {number[]} [options.destinations] - Optional destination indices
 * @returns {Promise<{ distances: Array<Array<number|null>>, durations: Array<Array<number|null>>, provider: string, calculatedAt: string }>}
 */
export async function getOsrmTableMatrix(points, { sources = null, destinations = null } = {}) {
  if (!Array.isArray(points) || points.length < 2) {
    throw new Error("At least 2 valid coordinate points are required for OSRM Table API.");
  }

  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (!isValidCoordinate(Number(p?.latitude), Number(p?.longitude))) {
      throw new Error(`Invalid coordinates for point[${i}] (${p?.name || "unnamed"}).`);
    }
  }

  const coords = points.map((p) => `${Number(p.longitude)},${Number(p.latitude)}`).join(";");
  const params = { annotations: "distance,duration" };
  if (Array.isArray(sources) && sources.length > 0) {
    params.sources = sources.join(";");
  }
  if (Array.isArray(destinations) && destinations.length > 0) {
    params.destinations = destinations.join(";");
  }

  const url = `${OSRM_BASE_URL}/table/v1/driving/${coords}`;

  try {
    const { data } = await axios.get(url, { params, timeout: 12000 });

    if (data?.code !== "Ok" || !Array.isArray(data.durations) || !Array.isArray(data.distances)) {
      throw new Error(`OSRM Table API returned invalid status: ${data?.code || "Unknown"}`);
    }

    // Verify matrix completeness and flag any missing/unreachable legs
    const missingLegs = [];
    for (let r = 0; r < data.durations.length; r++) {
      for (let c = 0; c < data.durations[r].length; c++) {
        if (data.durations[r][c] === null || data.distances[r][c] === null) {
          missingLegs.push(`${r}->${c}`);
        }
      }
    }

    if (missingLegs.length > 0) {
      console.warn(`[OSRM] Incomplete matrix; unreachable legs: ${missingLegs.join(", ")}`);
    }

    return {
      distances: data.distances,
      durations: data.durations,
      missingLegs,
      provider: "OSRM",
      calculatedAt: new Date().toISOString()
    };
  } catch (error) {
    if (error.code === "ECONNABORTED") {
      throw new Error("OSRM Table API request timed out after 12000ms.");
    }
    throw new Error(`OSRM Table API failed: ${error.response?.data?.message || error.message}`);
  }
}

/**
 * Fetches an individual driving route between two points using OSRM Route API.
 * Used when detailed geometry or a single pair check is needed.
 */
export async function getOsrmRouteLeg(fromLat, fromLon, toLat, toLon, { includeGeometry = false } = {}) {
  if (!isValidCoordinate(Number(fromLat), Number(fromLon)) || !isValidCoordinate(Number(toLat), Number(toLon))) {
    throw new Error("Invalid coordinates supplied to OSRM Route API.");
  }

  const url = `${OSRM_BASE_URL}/route/v1/driving/${fromLon},${fromLat};${toLon},${toLat}`;
  try {
    const { data } = await axios.get(url, {
      params: { overview: includeGeometry ? "simplified" : "false", geometries: "geojson" },
      timeout: 10000
    });

    if (data?.code !== "Ok" || !Array.isArray(data.routes) || data.routes.length === 0) {
      throw new Error(`No drivable road route found (${data?.code || "NoRoute"}).`);
    }

    const route = data.routes[0];
    return {
      distanceMeters: Math.round(Number(route.distance)),
      durationSeconds: Math.round(Number(route.duration)),
      geometry: includeGeometry && route.geometry ? JSON.stringify(route.geometry) : null,
      provider: "OSRM",
      calculatedAt: new Date().toISOString()
    };
  } catch (error) {
    throw new Error(`OSRM Route API error: ${error.response?.data?.message || error.message}`);
  }
}
