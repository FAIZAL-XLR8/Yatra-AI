import { create } from "zustand";
import { api } from "../lib/api";

export const useTripStore = create((set, get) => ({
  currentTrip: null,
  tripId: null,
  workflowStatus: "IDLE", // IDLE, INPUT_VALIDATED, TRANSPORT_SEARCHED, TRANSPORT_SELECTED, HOTELS_SEARCHED, HOTEL_SELECTED, PAYMENT_PENDING, BOOKING_CONFIRMED, HOTEL_GRAPH_LINKED, ITINERARY_FINALIZED
  loading: false,
  error: null,

  // Search Results State
  flightResults: [],
  trainResults: [],
  hotelResults: [],
  invoice: null,
  paymentOrder: null,
  itinerary: null,

  // Reset Trip State
  resetTrip: () =>
    set({
      currentTrip: null,
      tripId: null,
      workflowStatus: "IDLE",
      loading: false,
      error: null,
      flightResults: [],
      trainResults: [],
      hotelResults: [],
      invoice: null,
      paymentOrder: null,
      itinerary: null,
    }),

  // Phase 0: Create & Validate Trip Spec
  initTrip: async (tripSpec) => {
    set({ loading: true, error: null });
    try {
      const res = await api.createTrip(tripSpec);
      set({
        tripId: res.tripId,
        workflowStatus: res.workflowStatus,
        currentTrip: { _id: res.tripId, tripSpec: res.tripSpec, workflowStatus: res.workflowStatus },
        loading: false,
      });
      return { success: true, tripId: res.tripId };
    } catch (err) {
      set({ loading: false, error: err.message });
      return { success: false, error: err.message };
    }
  },

  // Load Existing Trip State
  loadTrip: async (tripId) => {
    if (!tripId) return;
    set({ loading: true, error: null });
    try {
      const trip = await api.getTripById(tripId);
      set({
        currentTrip: trip,
        tripId: trip._id,
        workflowStatus: trip.workflowStatus,
        flightResults: trip.flightResults || [],
        trainResults: trip.trainResults || [],
        hotelResults: trip.hotelResults || [],
        itinerary: trip.itinerary || null,
        loading: false,
      });
      return { success: true, trip };
    } catch (err) {
      set({ loading: false, error: err.message });
      return { success: false, error: err.message };
    }
  },

  // Phase 1: Search Transport (Flights + Trains Fan-out)
  searchTransport: async (id) => {
    const targetId = id || get().tripId;
    if (!targetId) return;
    set({ loading: true, error: null });
    try {
      const res = await api.searchTransport(targetId);
      set({
        workflowStatus: res.workflowStatus,
        flightResults: res.flightResults || [],
        trainResults: res.trainResults || [],
        loading: false,
      });
      return { success: true, flights: res.flightResults, trains: res.trainResults };
    } catch (err) {
      set({ loading: false, error: err.message });
      return { success: false, error: err.message };
    }
  },

  // Phase 2: Select Transport (HITL Gate)
  selectTransport: async (transportPayload, id) => {
    const targetId = id || get().tripId;
    if (!targetId) return;
    set({ loading: true, error: null });
    try {
      const res = await api.selectTransport(targetId, transportPayload);
      set((state) => ({
        workflowStatus: res.workflowStatus,
        currentTrip: state.currentTrip ? { ...state.currentTrip, selectedTransport: res.selectedTransport } : null,
        loading: false,
      }));
      return { success: true, selectedTransport: res.selectedTransport };
    } catch (err) {
      set({ loading: false, error: err.message });
      return { success: false, error: err.message };
    }
  },

  // Phase 3A: Search Hotels
  searchHotels: async (landmarkSearch = {}, id) => {
    const targetId = id || get().tripId;
    if (!targetId) return;
    set({ loading: true, error: null });
    try {
      const res = await api.searchHotels(targetId, landmarkSearch);
      set({
        workflowStatus: res.workflowStatus,
        hotelResults: res.hotelResults || [],
        loading: false,
      });
      return { success: true, hotels: res.hotelResults };
    } catch (err) {
      set({ loading: false, error: err.message });
      return { success: false, error: err.message };
    }
  },

  // Phase 4: Select Hotel (HITL Gate)
  selectHotel: async (hotelPayload, id) => {
    const targetId = id || get().tripId;
    if (!targetId) return;
    set({ loading: true, error: null });
    try {
      const res = await api.selectHotel(targetId, hotelPayload);
      set((state) => ({
        workflowStatus: res.workflowStatus,
        currentTrip: state.currentTrip ? { ...state.currentTrip, selectedHotel: res.selectedHotel } : null,
        loading: false,
      }));
      return { success: true, selectedHotel: res.selectedHotel };
    } catch (err) {
      set({ loading: false, error: err.message });
      return { success: false, error: err.message };
    }
  },

  // Phase 5A: Get Invoice Review
  loadReview: async (id) => {
    const targetId = id || get().tripId;
    if (!targetId) return;
    set({ loading: true, error: null });
    try {
      const res = await api.getTripReview(targetId);
      set({
        invoice: res.invoice,
        workflowStatus: res.workflowStatus,
        loading: false,
      });
      return { success: true, invoice: res.invoice };
    } catch (err) {
      set({ loading: false, error: err.message });
      return { success: false, error: err.message };
    }
  },

  // Phase 5B: Create Razorpay Order
  createPaymentOrder: async (id) => {
    const targetId = id || get().tripId;
    if (!targetId) return;
    set({ loading: true, error: null });
    try {
      const res = await api.createPaymentOrder(targetId);
      set({ paymentOrder: res, loading: false });
      return { success: true, order: res };
    } catch (err) {
      set({ loading: false, error: err.message });
      return { success: false, error: err.message };
    }
  },

  // Phase 5C: Verify Payment & Confirm Booking
  verifyPayment: async (paymentPayload, id) => {
    const targetId = id || get().tripId;
    if (!targetId) return;
    set({ loading: true, error: null });
    try {
      const res = await api.verifyPayment(targetId, paymentPayload);
      set((state) => ({
        workflowStatus: res.workflowStatus,
        currentTrip: state.currentTrip
          ? { ...state.currentTrip, paymentStatus: res.paymentStatus, bookingStatus: res.bookingStatus }
          : null,
        loading: false,
      }));
      return { success: true, confirmation: res };
    } catch (err) {
      set({ loading: false, error: err.message });
      return { success: false, error: err.message };
    }
  },

  // Phase 6: Link Hotel to Neo4j Graph
  linkHotelGraph: async (id) => {
    const targetId = id || get().tripId;
    if (!targetId) return;
    set({ loading: true, error: null });
    try {
      const res = await api.linkHotelGraph(targetId);
      set({ workflowStatus: res.workflowStatus, loading: false });
      return { success: true, result: res };
    } catch (err) {
      set({ loading: false, error: err.message });
      return { success: false, error: err.message };
    }
  },

  // Phase 7: Optimize Itinerary (Zero-Backtracking Cypher + OSRM)
  optimizeItinerary: async (options = { mode: "all" }, id) => {
    const targetId = id || get().tripId;
    if (!targetId) return;
    set({ loading: true, error: null });
    try {
      const res = await api.optimizeItinerary(targetId, options);
      set({
        workflowStatus: res.workflowStatus,
        itinerary: res.itinerary,
        loading: false,
      });
      return { success: true, itinerary: res.itinerary };
    } catch (err) {
      set({ loading: false, error: err.message });
      return { success: false, error: err.message };
    }
  },

  // Get Saved Itinerary
  loadItinerary: async (id) => {
    const targetId = id || get().tripId;
    if (!targetId) return;
    set({ loading: true, error: null });
    try {
      const res = await api.getTripItinerary(targetId);
      set({ itinerary: res.itinerary, loading: false });
      return { success: true, itinerary: res.itinerary };
    } catch (err) {
      set({ loading: false, error: err.message });
      return { success: false, error: err.message };
    }
  },
}));
