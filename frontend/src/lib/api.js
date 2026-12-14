const BASE = import.meta.env.VITE_API_URL || "http://localhost:5000";

const req = async (path, options = {}) => {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 40000);

  try {
    const res = await fetch(`${BASE}${path}`, {
      headers: { "Content-Type": "application/json" },
      credentials: "include", // sends HTTP-only JWT cookies automatically
      signal: options.signal || controller.signal,
      ...options,
    });

    clearTimeout(timeoutId);

    let data;
    try {
      data = await res.json();
    } catch {
      data = {};
    }

    if (!res.ok) {
      throw new Error(data.message || `Request failed with status ${res.status}`);
    }
    return data;
  } catch (err) {
    clearTimeout(timeoutId);
    if (err.name === "AbortError") {
      throw new Error("Request timed out. Live transport APIs or LLM took too long to respond.");
    }
    throw err;
  }
};

export const api = {
  // ── Authentication ──────────────────────────────────────────────────────────
  register: (name, email, password, preferences = {}) =>
    req("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({ name, email, password, preferences }),
    }),

  login: (email, password) =>
    req("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),

  logout: () =>
    req("/api/auth/logout", {
      method: "POST",
    }),

  getMe: () =>
    req("/api/auth/me"),

  // ── Conversational AI Agent (LangGraph + Groq) ──────────────────────────────
  getAgentStatus: () =>
    req("/api/agent/status"),

  chatWithAgent: (message, history = [], tripId = null) =>
    req("/api/agent/chat", {
      method: "POST",
      body: JSON.stringify({ message, history, tripId }),
    }),

  // ── Trip Workflow Engine (Phases 0–7) ───────────────────────────────────────
  // Get all trips for the authenticated user
  getTrips: () =>
    req("/api/trips"),

  // Phase 0: Trip Spec Validation & Session Creation
  createTrip: (tripSpec) =>
    req("/api/trips", {
      method: "POST",
      body: JSON.stringify(tripSpec),
    }),

  // Get Trip state by ID
  getTripById: (tripId) =>
    req(`/api/trips/${tripId}`),

  // Phase 1: Concurrent Transport Search (Flights & Trains)
  searchTransport: (tripId) =>
    req(`/api/trips/${tripId}/transport/search`, {
      method: "POST",
    }),

  // Phase 2: Transport Selection (HITL Gate + Live Train Fare)
  selectTransport: (tripId, transportPayload) =>
    req(`/api/trips/${tripId}/transport/select`, {
      method: "POST",
      body: JSON.stringify(transportPayload),
    }),

  // Phase 3A: Hotel Discovery (City or Landmark Radius)
  searchHotels: (tripId, landmarkSearch = {}) =>
    req(`/api/trips/${tripId}/hotels/search`, {
      method: "POST",
      body: JSON.stringify(landmarkSearch),
    }),

  // Phase 4: Hotel Selection (HITL Gate)
  selectHotel: (tripId, hotelPayload) =>
    req(`/api/trips/${tripId}/hotels/select`, {
      method: "POST",
      body: JSON.stringify(hotelPayload),
    }),

  // Phase 5A: Review Checkout Invoice
  getTripReview: (tripId) =>
    req(`/api/trips/${tripId}/review`),

  // Phase 5B: Razorpay Payment Order Creation
  createPaymentOrder: (tripId) =>
    req(`/api/trips/${tripId}/payment/order`, {
      method: "POST",
    }),

  // Phase 5C: Razorpay Payment Verification
  verifyPayment: (tripId, paymentPayload) =>
    req(`/api/trips/${tripId}/payment/verify`, {
      method: "POST",
      body: JSON.stringify(paymentPayload),
    }),

  // Phase 6: Neo4j Hotel-to-Attraction Graph Linking
  linkHotelGraph: (tripId) =>
    req(`/api/trips/${tripId}/hotel-graph/link`, {
      method: "POST",
    }),

  // Phase 7: Parameterized Cypher Itinerary Optimizer
  optimizeItinerary: (tripId, options = {}) =>
    req(`/api/trips/${tripId}/itinerary/optimize`, {
      method: "POST",
      body: JSON.stringify(options),
    }),

  // Get Finalized Itinerary
  getTripItinerary: (tripId) =>
    req(`/api/trips/${tripId}/itinerary`),

  // Standalone City Itinerary (Neo4j + OSRM)
  getCityItinerary: (city) =>
    req(`/api/trip/itinerary?city=${encodeURIComponent(city)}`),
};
