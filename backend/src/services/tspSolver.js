/**
 * Exact Travelling Salesperson Problem (TSP) Solver using Bitmask Dynamic Programming
 * (Held-Karp algorithm) for small N (e.g., N = 5 destinations).
 *
 * Node indexing in `distanceMatrix` & `durationMatrix`:
 *   - Index 0: Selected Hotel (start & end point)
 *   - Indices 1..N: The N destinations (0..N-1 in `destinations` array)
 *
 * Objective: Start at Hotel (0), visit every destination 1..N exactly once,
 * and return to Hotel (0), minimizing total OSRM road distance (with duration tie-breaker)
 * or total OSRM road duration when `objective: "duration"` is requested.
 */
export function solveExactBitmaskTsp({
  hotel,
  destinations,
  distanceMatrix,
  durationMatrix,
  objective = "distance"
}) {
  const n = destinations.length;
  if (n === 0) {
    return {
      orderedDestinations: [],
      legs: [],
      totalDistanceMeters: 0,
      totalDurationSeconds: 0,
      totalDistanceKm: 0,
      totalDurationMins: 0
    };
  }

  const getCost = (fromIdx, toIdx) => {
    const dist = distanceMatrix?.[fromIdx]?.[toIdx];
    const dur = durationMatrix?.[fromIdx]?.[toIdx];
    if (
      dist === null ||
      dist === undefined ||
      !Number.isFinite(Number(dist)) ||
      dur === null ||
      dur === undefined ||
      !Number.isFinite(Number(dur))
    ) {
      return null;
    }
    const dMeters = Number(dist);
    const dSecs = Number(dur);
    if (objective === "duration") {
      return dSecs + dMeters * 1e-9;
    }
    return dMeters + dSecs * 1e-6;
  };

  const INF = Number.MAX_SAFE_INTEGER / 4;
  const fullMask = (1 << n) - 1;

  // dp[mask][lastDestIdx] where lastDestIdx is 0..n-1 (maps to matrix index lastDestIdx + 1)
  const dp = Array.from({ length: 1 << n }, () => Array(n).fill(INF));
  const parent = Array.from({ length: 1 << n }, () => Array(n).fill(-1));

  // Base cases: Hotel (matrix 0) -> Destination i (matrix i + 1)
  for (let i = 0; i < n; i++) {
    const cost = getCost(0, i + 1);
    if (cost !== null) {
      dp[1 << i][i] = cost;
    }
  }

  // Transitions across subsets
  for (let mask = 1; mask <= fullMask; mask++) {
    for (let last = 0; last < n; last++) {
      if (!(mask & (1 << last))) continue;
      const curCost = dp[mask][last];
      if (curCost >= INF) continue;

      for (let next = 0; next < n; next++) {
        if (mask & (1 << next)) continue;
        const legCost = getCost(last + 1, next + 1);
        if (legCost === null) continue;

        const nextMask = mask | (1 << next);
        const candidate = curCost + legCost;
        if (candidate < dp[nextMask][next]) {
          dp[nextMask][next] = candidate;
          parent[nextMask][next] = last;
        }
      }
    }
  }

  // Close the tour back to Hotel (matrix index 0)
  let bestTotalCost = INF;
  let bestLast = -1;

  for (let last = 0; last < n; last++) {
    const tourCost = dp[fullMask][last];
    const returnCost = getCost(last + 1, 0);
    if (tourCost < INF && returnCost !== null) {
      const total = tourCost + returnCost;
      if (total < bestTotalCost) {
        bestTotalCost = total;
        bestLast = last;
      }
    }
  }

  if (bestLast === -1) {
    throw new Error("Cannot compute closed TSP tour: one or more OSRM road legs are missing or unreachable.");
  }

  // Reconstruct destination visit order
  const order = [];
  let mask = fullMask;
  let curr = bestLast;
  while (curr !== -1) {
    order.push(curr);
    const prev = parent[mask][curr];
    mask ^= 1 << curr;
    curr = prev;
  }
  order.reverse();

  // Build consecutive route legs: Hotel -> D1 -> D2 -> ... -> Dn -> Hotel
  const nodesSequence = [
    { type: "HOTEL", matrixIdx: 0, name: hotel.name, latitude: hotel.latitude, longitude: hotel.longitude },
    ...order.map((destIdx) => ({
      type: "DESTINATION",
      matrixIdx: destIdx + 1,
      ...destinations[destIdx]
    })),
    { type: "HOTEL", matrixIdx: 0, name: hotel.name, latitude: hotel.latitude, longitude: hotel.longitude }
  ];

  const legs = [];
  let totalDistanceMeters = 0;
  let totalDurationSeconds = 0;

  for (let i = 0; i < nodesSequence.length - 1; i++) {
    const fromNode = nodesSequence[i];
    const toNode = nodesSequence[i + 1];
    const rawDist = distanceMatrix?.[fromNode.matrixIdx]?.[toNode.matrixIdx];
    const rawDur = durationMatrix?.[fromNode.matrixIdx]?.[toNode.matrixIdx];

    if (rawDist === null || rawDist === undefined || rawDur === null || rawDur === undefined) {
      throw new Error(`Missing OSRM route leg data between "${fromNode.name}" and "${toNode.name}".`);
    }

    const dist = Math.round(Number(rawDist));
    const dur = Math.round(Number(rawDur));

    totalDistanceMeters += dist;
    totalDurationSeconds += dur;

    legs.push({
      step: i + 1,
      from: fromNode.name,
      fromType: fromNode.type,
      to: toNode.name,
      toType: toNode.type,
      distanceMeters: dist,
      distanceKm: Number((dist / 1000).toFixed(2)),
      durationSeconds: dur,
      durationMins: Math.max(1, Math.round(dur / 60))
    });
  }

  const orderedDestinations = order.map((destIdx, idx) => ({
    visitOrder: idx + 1,
    ...destinations[destIdx]
  }));

  return {
    orderedDestinations,
    legs,
    totalDistanceMeters,
    totalDurationSeconds,
    totalDistanceKm: Number((totalDistanceMeters / 1000).toFixed(2)),
    totalDurationMins: Math.round(totalDurationSeconds / 60)
  };
}
