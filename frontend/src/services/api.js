import axios from 'axios'

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api'

export const api = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true, // Enables httpOnly cookie transmission for anti-XSS JWT auth
  headers: {
    'Content-Type': 'application/json',
  },
})

// ── Auth Endpoints ─────────────────────────────────────────────────────────────
export const authApi = {
  register: (data) => api.post('/auth/register', data).then((res) => res.data),
  login: (data) => api.post('/auth/login', data).then((res) => res.data),
  logout: () => api.post('/auth/logout').then((res) => res.data),
  getMe: () => api.get('/auth/me').then((res) => res.data),
}

// ── Trip State Machine Endpoints ──────────────────────────────────────────────
export const tripApi = {
  // Get all authenticated user trips
  getTrips: () => api.get('/trips').then((res) => res.data),
  // Phase 0: Validate & create trip spec
  createTrip: (tripSpec) => api.post('/trips', tripSpec).then((res) => res.data),
  getTrip: (tripId) => api.get(`/trips/${tripId}`).then((res) => res.data),

  // Phase 1 & 2: Transport fan-out search & selection
  searchTransport: (tripId) => api.post(`/trips/${tripId}/transport/search`).then((res) => res.data),
  selectTransport: (tripId, data) => api.post(`/trips/${tripId}/transport/select`, data).then((res) => res.data),

  // Phase 3 & 4: Hotel discovery & selection
  searchHotels: (tripId, searchParams = {}) =>
    api.post(`/trips/${tripId}/hotels/search`, searchParams).then((res) => res.data),
  selectHotel: (tripId, data) => api.post(`/trips/${tripId}/hotels/select`, data).then((res) => res.data),

  // Phase 5: Invoice review & Razorpay payment
  getReview: (tripId) => api.get(`/trips/${tripId}/review`).then((res) => res.data),
  createPaymentOrder: (tripId) => api.post(`/trips/${tripId}/payment/order`).then((res) => res.data),
  verifyPayment: (tripId, data) => api.post(`/trips/${tripId}/payment/verify`, data).then((res) => res.data),

  // Phase 6 & 7: Neo4j hotel link & zero-backtracking itinerary
  linkHotelGraph: (tripId) => api.post(`/trips/${tripId}/hotel-graph/link`).then((res) => res.data),
  optimizeItinerary: (tripId, params = {}) =>
    api.post(`/trips/${tripId}/itinerary/optimize`, params).then((res) => res.data),
  getItinerary: (tripId) => api.get(`/trips/${tripId}/itinerary`).then((res) => res.data),
  getPlaceDetails: (params) => api.get('/trips/place-details', { params }).then((res) => res.data),
}

// ── AI Agent Endpoints ────────────────────────────────────────────────────────
export const agentApi = {
  chat: (params) => {
    const payload = typeof params === 'string' ? { message: params } : params
    return api.post('/agent/chat', payload).then((res) => res.data)
  },
  getStatus: () => api.get('/agent/status').then((res) => res.data),

  // LangGraph HITL + Neo4j + OSRM Destination Planning Endpoints
  startDestinationPlan: (payload) => api.post('/agent/plan/start', payload).then((res) => res.data),
  resumeDestinationPlan: (payload) => api.post('/agent/plan/resume', payload).then((res) => res.data),
  getDestinationPlanState: (threadId) => api.get(`/agent/plan/${threadId}`).then((res) => res.data),
}
