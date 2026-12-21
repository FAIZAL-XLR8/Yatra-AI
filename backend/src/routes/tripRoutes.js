import express from "express";
import {
  createTripRequest,
  getUserTrips,
  getTripById,
  searchTripTransport,
  selectTripTransport,
  searchTripHotels,
  selectTripHotel,
  getTripReview,
  createTripPaymentOrder,
  verifyTripPayment,
  linkTripHotelGraph,
  optimizeTripItineraryController,
  getTripItinerary
} from "../controllers/tripController.js";
import { protect } from "../middleware/authMiddleware.js";

import { buildItinerary } from "../services/itineraryService.js";
import { getPlaceRichDetails, fetchProxiedPlaceImage } from "../services/destinationEnrichmentService.js";

const router = express.Router();

// GET /api/trips/place-image?url=...&name=...&city=...
router.get("/place-image", async (req, res) => {
  try {
    const { url = "", name = "", city = "" } = req.query;
    if (!url && !name) {
      return res.status(400).json({ message: "Image url or place name is required." });
    }
    const { buffer, contentType } = await fetchProxiedPlaceImage({
      url: String(url || ""),
      name: String(name || ""),
      city: String(city || "")
    });
    res.setHeader("Content-Type", contentType || "image/jpeg");
    res.setHeader("Cache-Control", "public, max-age=86400");
    return res.send(buffer);
  } catch (err) {
    return res.status(404).json({ message: err.message || "Place image unavailable." });
  }
});

// GET /api/trips/place-details?xid=...&name=...&city=...&lat=...&lng=...
router.get("/place-details", async (req, res) => {
  try {
    const { xid, name, city, lat, lng } = req.query;
    if (!xid && !name) {
      return res.status(400).json({ message: "Place name or xid is required." });
    }
    const details = await getPlaceRichDetails({
      xid: xid || null,
      name: name || "",
      city: city || "",
      latitude: lat,
      longitude: lng
    });
    return res.json({ details });
  } catch (err) {
    return res.status(500).json({ message: err.message || "Failed to fetch place details." });
  }
});

// GET /api/trip/itinerary?city=Jaipur
router.get("/itinerary", async (req, res) => {
  try {
    const { city } = req.query;
    if (!city) {
      return res.status(400).json({ message: "City query parameter is required" });
    }
    const days = await buildItinerary(city);
    return res.json({ city, days });
  } catch (err) {
    return res.status(err.status || 500).json({ message: err.message });
  }
});

router.get("/", protect, getUserTrips);
router.post("/", protect, createTripRequest);
router.get("/:tripId", protect, getTripById);

// Phase 1: Concurrent Transport Search Fan-Out / Fan-In
router.post("/:tripId/transport/search", protect, searchTripTransport);

// Phase 2: HITL Transport Selection Gate
router.post("/:tripId/transport/select", protect, selectTripTransport);

// Phase 3A: Hotel Discovery (City-wide or Landmark Radius)
router.post("/:tripId/hotels/search", protect, searchTripHotels);

// Phase 4: HITL Hotel Selection Gate
router.post("/:tripId/hotels/select", protect, selectTripHotel);

// Phase 5: Review Checkout & Razorpay Payment Nodes
router.get("/:tripId/review", protect, getTripReview);
router.post("/:tripId/payment/order", protect, createTripPaymentOrder);
router.post("/:tripId/payment/verify", protect, verifyTripPayment);

// Phase 6: Confirmed Hotel-to-Attractions Neo4j Edge Node
router.post("/:tripId/hotel-graph/link", protect, linkTripHotelGraph);

// Phase 7: Parameterized Cypher Itinerary Optimizer Node
router.post("/:tripId/itinerary/optimize", protect, optimizeTripItineraryController);
router.get("/:tripId/itinerary", protect, getTripItinerary);

export default router;
