import { useState, useEffect } from "react";
import { useParams, useNavigate, useSearchParams, Link } from "react-router-dom";
import {
  Plane,
  Train,
  Hotel,
  Calendar,
  MapPin,
  Clock,
  ShieldCheck,
  CheckCircle2,
  ArrowRight,
  ArrowLeft,
  Loader2,
  SlidersHorizontal,
  Compass,
  Sparkles,
  Info
} from "lucide-react";
import AppShell from "../components/layout/AppShell";
import { useTripStore } from "../store/tripStore";

const WORKFLOW_STEPS = [
  { id: 0, label: "Trip Spec", icon: MapPin },
  { id: 1, label: "Transport", icon: Plane },
  { id: 2, label: "Hotel", icon: Hotel },
  { id: 3, label: "Checkout", icon: ShieldCheck },
  { id: 4, label: "Itinerary", icon: Compass },
];

export default function TripWorkflowPage() {
  const { tripId: routeTripId } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const {
    currentTrip,
    tripId,
    workflowStatus,
    loading,
    error,
    flightResults,
    trainResults,
    hotelResults,
    invoice,
    paymentOrder,
    itinerary,
    initTrip,
    loadTrip,
    searchTransport,
    selectTransport,
    searchHotels,
    selectHotel,
    loadReview,
    createPaymentOrder,
    verifyPayment,
    linkHotelGraph,
    optimizeItinerary,
  } = useTripStore();

  const activeTripId = routeTripId || tripId;

  // Active Wizard Tab
  const [currentStep, setCurrentStep] = useState(0);

  // Form State for Phase 0
  const initialDest = searchParams.get("dest") || "Jaipur";
  const [origin, setOrigin] = useState("Delhi");
  const [destination, setDestination] = useState(initialDest);
  const [departureDate, setDepartureDate] = useState("2026-12-15");
  const [returnDate, setReturnDate] = useState("2026-12-18");
  const [passengers, setPassengers] = useState(2);
  const [budgetTier, setBudgetTier] = useState("mid-range");
  const [travelStyle, setTravelStyle] = useState("couple");
  const [dietary, setDietary] = useState("Any");

  // State for Phase 3A: Landmark Hotel Search
  const [landmark, setLandmark] = useState("");
  const [radiusKm, setRadiusKm] = useState(6);

  // State for Phase 7: Optimizer Mode
  const [optimizerMode, setOptimizerMode] = useState("all");
  const [nearestCount, setNearestCount] = useState(6);
  const [radiusLimitKm, setRadiusLimitKm] = useState(10);

  // Load trip on mount if ID in URL
  useEffect(() => {
    if (routeTripId) {
      loadTrip(routeTripId).then((res) => {
        if (res?.success && res.trip) {
          const spec = res.trip.tripSpec;
          if (spec) {
            setOrigin(spec.origin || "Delhi");
            setDestination(spec.destination || "Jaipur");
            setDepartureDate(spec.departureDate || "2026-12-15");
            setReturnDate(spec.returnDate || "2026-12-18");
            setPassengers(spec.passengers || 2);
          }
          // Set wizard step based on backend workflow status
          const status = res.trip.workflowStatus;
          if (["INPUT_VALIDATED"].includes(status)) setCurrentStep(1);
          else if (["TRANSPORT_SEARCHED", "TRANSPORT_SELECTED"].includes(status)) setCurrentStep(1);
          else if (["HOTELS_SEARCHED", "HOTEL_SELECTED"].includes(status)) setCurrentStep(2);
          else if (["PAYMENT_PENDING", "BOOKING_CONFIRMED"].includes(status)) setCurrentStep(3);
          else if (["HOTEL_GRAPH_LINKED", "ITINERARY_FINALIZED"].includes(status)) setCurrentStep(4);
        }
      });
    }
  }, [routeTripId]);

  // Phase 0: Submit Trip Spec
  const handleCreateTrip = async (e) => {
    e.preventDefault();
    const res = await initTrip({
      origin,
      destination,
      departureDate,
      returnDate,
      passengers: Number(passengers),
      preferences: { budgetTier, travelStyle, dietary },
    });
    if (res.success) {
      navigate(`/plan/${res.tripId}`, { replace: true });
      setCurrentStep(1);
      // Automatically trigger concurrent transport search
      searchTransport(res.tripId);
    }
  };

  // Phase 2: Select Transport (HITL Gate)
  const handleSelectTransport = async (item, type) => {
    const payload = {
      type,
      providerReference: item.providerReference || (type === "FLIGHT" ? "AMADEUS" : "IRCTC"),
      operatorName: item.operatorName || item.trainName || item.airline || "",
      identifier: item.identifier || item.flightNumber || item.id,
      departureTime: item.departureTime,
      arrivalTime: item.arrivalTime,
      duration: item.duration,
      priceInr: item.priceInr || item.priceRange?.min || 2500,
      fareClass: item.cabinClass || item.availableClasses?.[0] || "Standard",
      fromStation: item.origin,
      toStation: item.destination,
      trainNumber: item.trainNumber,
    };
    const res = await selectTransport(payload, activeTripId);
    if (res.success) {
      setCurrentStep(2);
      // Trigger hotel discovery
      searchHotels({}, activeTripId);
    }
  };

  // Phase 4: Select Hotel (HITL Gate)
  const handleSelectHotel = async (hotel) => {
    const payload = {
      hotelId: hotel.hotelId,
      name: hotel.name,
      location: hotel.location,
      starRating: hotel.starRating || 4,
      pricePerNightInr: hotel.pricePerNightInr || 3200,
      totalPriceInr: (hotel.pricePerNightInr || 3200) * 3,
      nights: 3,
      geoCode: hotel.geoCode,
    };
    const res = await selectHotel(payload, activeTripId);
    if (res.success) {
      setCurrentStep(3);
      loadReview(activeTripId);
    }
  };

  // Phase 5B & 5C: Razorpay Checkout Simulation
  const handlePayment = async () => {
    const orderRes = await createPaymentOrder(activeTripId);
    if (orderRes.success) {
      // Simulate Razorpay signature verification
      const verifyRes = await verifyPayment(
        {
          razorpay_order_id: orderRes.order.orderId,
          razorpay_payment_id: `pay_${Date.now()}`,
          razorpay_signature: "mock_signature_valid",
        },
        activeTripId
      );
      if (verifyRes.success) {
        setCurrentStep(4);
        // Link hotel to Neo4j graph & run Cypher optimizer
        await linkHotelGraph(activeTripId);
        await optimizeItinerary({ mode: optimizerMode, n: nearestCount, km: radiusLimitKm }, activeTripId);
      }
    }
  };

  // Re-run Cypher Optimizer with mode parameters
  const handleRunOptimizer = async () => {
    await optimizeItinerary({ mode: optimizerMode, n: nearestCount, km: radiusLimitKm }, activeTripId);
  };

  return (
    <AppShell>
      <div className="flex-1 overflow-y-auto px-6 py-8 md:px-12 bg-[#faf7f1]">
        <div className="mx-auto max-w-5xl">
          {/* Header */}
          <div className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[#e8e2d5]">
            <div>
              <p className="text-xs font-semibold tracking-wider text-[#71717a] uppercase">Trip Engine</p>
              <h1 className="font-serif text-3xl md:text-4xl font-normal text-[#18181b] mt-0.5">
                {activeTripId ? `${origin} → ${destination} Journey` : "Plan a New Journey"}
              </h1>
              <p className="text-xs text-[#71717a] mt-1">
                {activeTripId ? `Trip ID: ${activeTripId} · State: ${workflowStatus}` : "Real flight & train data, verified stays, and Neo4j route optimization."}
              </p>
            </div>

            {activeTripId && (
              <span className="rounded-full bg-emerald-100 px-3.5 py-1 text-xs font-semibold text-emerald-800 self-start sm:self-auto">
                {workflowStatus}
              </span>
            )}
          </div>

          {/* Stepper Progress Bar */}
          <div className="grid grid-cols-5 gap-2 mb-8">
            {WORKFLOW_STEPS.map((step) => {
              const Icon = step.icon;
              const isActive = currentStep === step.id;
              const isDone = currentStep > step.id;
              return (
                <button
                  key={step.id}
                  disabled={!activeTripId && step.id !== 0}
                  onClick={() => setCurrentStep(step.id)}
                  className={`flex items-center gap-2 rounded-xl p-3 text-left transition-all border ${
                    isActive
                      ? "border-[#18181b] bg-[#18181b] text-[#faf7f1] shadow-soft"
                      : isDone
                      ? "border-emerald-300 bg-emerald-50/70 text-emerald-900"
                      : "border-[#e8e2d5] bg-white text-[#71717a] opacity-70"
                  }`}
                >
                  <Icon className="size-4 shrink-0" />
                  <span className="text-xs font-semibold hidden md:inline truncate">{step.label}</span>
                </button>
              );
            })}
          </div>

          {/* Error Message */}
          {error && (
            <div className="mb-6 rounded-2xl bg-red-50 p-4 text-xs text-red-700 border border-red-200">
              {error}
            </div>
          )}

          {/* ═══════════════════════════════════════════════════════════════════════
              STEP 0: Phase 0 Trip Spec
             ═══════════════════════════════════════════════════════════════════════ */}
          {currentStep === 0 && (
            <div className="rounded-3xl border border-[#e8e2d5] bg-white p-8 shadow-soft">
              <h2 className="text-lg font-bold text-[#18181b] mb-1">Phase 0: Trip Spec Validation</h2>
              <p className="text-xs text-[#71717a] mb-6">Specify origin, destination, and passenger preferences.</p>

              <form onSubmit={handleCreateTrip} className="space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-[#71717a] uppercase mb-1">Origin City / Airport</label>
                    <input
                      type="text"
                      required
                      value={origin}
                      onChange={(e) => setOrigin(e.target.value)}
                      placeholder="e.g. Delhi, Mumbai, BLR"
                      className="w-full rounded-xl border border-[#e8e2d5] bg-[#faf7f1]/50 px-3.5 py-2.5 text-sm text-[#18181b] outline-none focus:border-[#18181b]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#71717a] uppercase mb-1">Destination City / Airport</label>
                    <input
                      type="text"
                      required
                      value={destination}
                      onChange={(e) => setDestination(e.target.value)}
                      placeholder="e.g. Jaipur, Goa, Varanasi"
                      className="w-full rounded-xl border border-[#e8e2d5] bg-[#faf7f1]/50 px-3.5 py-2.5 text-sm text-[#18181b] outline-none focus:border-[#18181b]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-[#71717a] uppercase mb-1">Departure Date</label>
                    <input
                      type="date"
                      required
                      value={departureDate}
                      onChange={(e) => setDepartureDate(e.target.value)}
                      className="w-full rounded-xl border border-[#e8e2d5] bg-[#faf7f1]/50 px-3.5 py-2.5 text-sm text-[#18181b] outline-none focus:border-[#18181b]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#71717a] uppercase mb-1">Return Date (Optional)</label>
                    <input
                      type="date"
                      value={returnDate}
                      onChange={(e) => setReturnDate(e.target.value)}
                      className="w-full rounded-xl border border-[#e8e2d5] bg-[#faf7f1]/50 px-3.5 py-2.5 text-sm text-[#18181b] outline-none focus:border-[#18181b]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#71717a] uppercase mb-1">Passengers</label>
                    <input
                      type="number"
                      min={1}
                      max={9}
                      value={passengers}
                      onChange={(e) => setPassengers(e.target.value)}
                      className="w-full rounded-xl border border-[#e8e2d5] bg-[#faf7f1]/50 px-3.5 py-2.5 text-sm text-[#18181b] outline-none focus:border-[#18181b]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-[#f4efe6] pt-4">
                  <div>
                    <label className="block text-xs font-semibold text-[#71717a] uppercase mb-1">Budget Tier</label>
                    <select
                      value={budgetTier}
                      onChange={(e) => setBudgetTier(e.target.value)}
                      className="w-full rounded-xl border border-[#e8e2d5] bg-[#faf7f1]/50 px-3 py-2.5 text-sm text-[#18181b] outline-none focus:border-[#18181b]"
                    >
                      <option value="budget">Budget (Hostels & Standard)</option>
                      <option value="mid-range">Mid-Range (Boutique Stays)</option>
                      <option value="luxury">Luxury (Heritage Suites)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#71717a] uppercase mb-1">Travel Style</label>
                    <select
                      value={travelStyle}
                      onChange={(e) => setTravelStyle(e.target.value)}
                      className="w-full rounded-xl border border-[#e8e2d5] bg-[#faf7f1]/50 px-3 py-2.5 text-sm text-[#18181b] outline-none focus:border-[#18181b]"
                    >
                      <option value="solo">Solo Traveler</option>
                      <option value="couple">Couple</option>
                      <option value="family">Family</option>
                      <option value="friends">Friends</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#71717a] uppercase mb-1">Dietary</label>
                    <input
                      type="text"
                      value={dietary}
                      onChange={(e) => setDietary(e.target.value)}
                      placeholder="e.g. Vegetarian, Jain, Any"
                      className="w-full rounded-xl border border-[#e8e2d5] bg-[#faf7f1]/50 px-3.5 py-2.5 text-sm text-[#18181b] outline-none focus:border-[#18181b]"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#18181b] py-3.5 text-xs font-semibold text-white hover:bg-[#27272a] shadow-sm disabled:opacity-50 mt-4"
                >
                  {loading ? <Loader2 className="size-4 animate-spin" /> : <span>Initialize Trip & Search Transport →</span>}
                </button>
              </form>
            </div>
          )}

          {/* ═══════════════════════════════════════════════════════════════════════
              STEP 1: Phase 1 & 2 Transport Search & Selection
             ═══════════════════════════════════════════════════════════════════════ */}
          {currentStep === 1 && (
            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-lg font-bold text-[#18181b]">Phase 1 &amp; 2: Transport Search &amp; Selection</h2>
                  <p className="text-xs text-[#71717a]">Live flights via Amadeus API and Indian Railways trains via IRCTC.</p>
                </div>

                <button
                  onClick={() => searchTransport(activeTripId)}
                  disabled={loading}
                  className="rounded-full border border-[#e8e2d5] bg-white px-4 py-2 text-xs font-semibold text-[#18181b] hover:bg-[#faf7f1] shadow-soft"
                >
                  {loading ? "Searching…" : "Refresh Live Search"}
                </button>
              </div>

              {/* Flights Section */}
              <div className="rounded-3xl border border-[#e8e2d5] bg-white p-6 shadow-soft">
                <div className="flex items-center gap-2 mb-4 text-xs font-bold text-sky-800 uppercase tracking-wider">
                  <Plane className="size-4 text-sky-600" />
                  <span>Available Flights ({flightResults.length})</span>
                </div>

                {flightResults.length > 0 ? (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {flightResults.map((flight) => (
                      <div
                        key={flight.id || flight.identifier}
                        className="rounded-2xl border border-[#e8e2d5] p-4 bg-[#faf7f1]/50 hover:border-[#18181b] transition-all flex flex-col justify-between"
                      >
                        <div>
                          <div className="flex justify-between items-start">
                            <div>
                              <p className="text-sm font-bold text-[#18181b]">{flight.operatorName} · {flight.flightNumber}</p>
                              <p className="text-[11px] text-[#71717a]">{flight.origin} → {flight.destination}</p>
                            </div>
                            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                              {flight.stops === 0 ? "Non-stop" : `${flight.stops} Stop`}
                            </span>
                          </div>

                          <div className="flex items-center justify-between my-3 text-xs text-[#71717a]">
                            <span>Dep: {flight.departureTime ? flight.departureTime.split("T")[1]?.slice(0, 5) : "--"}</span>
                            <span>{flight.duration || "--"}</span>
                            <span>Arr: {flight.arrivalTime ? flight.arrivalTime.split("T")[1]?.slice(0, 5) : "--"}</span>
                          </div>
                        </div>

                        <div className="flex items-center justify-between pt-3 border-t border-[#e8e2d5] mt-2">
                          <p className="font-serif text-base font-bold text-[#18181b]">₹{flight.priceInr?.toLocaleString("en-IN")}</p>
                          <button
                            onClick={() => handleSelectTransport(flight, "FLIGHT")}
                            className="rounded-full bg-[#18181b] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#27272a]"
                          >
                            Select Flight
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-[#71717a] py-4 text-center">No direct flight offers returned for this route/date.</p>
                )}
              </div>

              {/* Trains Section */}
              <div className="rounded-3xl border border-[#e8e2d5] bg-white p-6 shadow-soft">
                <div className="flex items-center gap-2 mb-4 text-xs font-bold text-emerald-800 uppercase tracking-wider">
                  <Train className="size-4 text-emerald-700" />
                  <span>Indian Railways (IRCTC) Trains ({trainResults.length})</span>
                </div>

                {trainResults.length > 0 ? (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {trainResults.map((train) => (
                      <div
                        key={train.id || train.trainNumber}
                        className="rounded-2xl border border-[#e8e2d5] p-4 bg-[#faf7f1]/50 hover:border-[#18181b] transition-all flex flex-col justify-between"
                      >
                        <div>
                          <div className="flex justify-between items-start">
                            <div>
                              <p className="text-sm font-bold text-[#18181b]">{train.trainName} ({train.trainNumber})</p>
                              <p className="text-[11px] text-[#71717a]">{train.origin} → {train.destination}</p>
                            </div>
                            <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-semibold text-blue-800">
                              IRCTC Live
                            </span>
                          </div>

                          <div className="flex items-center justify-between my-3 text-xs text-[#71717a]">
                            <span>Dep: {train.departureTime ? train.departureTime.split("T")[1]?.slice(0, 5) : "--"}</span>
                            <span>{train.duration || "--"}</span>
                            <span>Arr: {train.arrivalTime ? train.arrivalTime.split("T")[1]?.slice(0, 5) : "--"}</span>
                          </div>

                          <div className="flex flex-wrap gap-1 mb-2">
                            {train.availableClasses?.map((cls) => (
                              <span key={cls} className="rounded bg-white px-1.5 py-0.5 text-[10px] border border-[#e8e2d5] text-[#71717a]">
                                {cls}
                              </span>
                            ))}
                          </div>
                        </div>

                        <div className="flex items-center justify-between pt-3 border-t border-[#e8e2d5] mt-2">
                          <p className="font-serif text-base font-bold text-[#18181b]">
                            {train.priceInr ? `₹${train.priceInr.toLocaleString("en-IN")}` : `₹${train.priceRange?.min} – ₹${train.priceRange?.max}`}
                          </p>
                          <button
                            onClick={() => handleSelectTransport(train, "TRAIN")}
                            className="rounded-full bg-[#18181b] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#27272a]"
                          >
                            Select Train &amp; Fare
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="py-6 text-center text-xs text-slate-500 bg-slate-50 rounded-2xl p-4 border border-dashed border-slate-200">
                    <p className="font-semibold text-slate-700">No live train schedules returned for this station pair / date.</p>
                    <p className="mt-1 text-slate-400">
                      Note: RapidAPI IRCTC Basic free tier has a monthly request quota. If exceeded on RapidAPI, update your <code className="bg-white px-1.5 py-0.5 rounded border border-slate-200 font-mono text-[11px]">RAPID_API_KEY</code> in backend/.env.
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ═══════════════════════════════════════════════════════════════════════
              STEP 2: Phase 3A & 4 Hotel Discovery & Selection
             ═══════════════════════════════════════════════════════════════════════ */}
          {currentStep === 2 && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-bold text-[#18181b]">Phase 3A &amp; 4: Hotel Discovery &amp; Selection</h2>
                  <p className="text-xs text-[#71717a]">Amadeus &amp; OpenStreetMap verified hotels. Optionally filter near a landmark.</p>
                </div>

                {/* Landmark filter controls */}
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    placeholder="e.g. Hawa Mahal, Baga Beach"
                    value={landmark}
                    onChange={(e) => setLandmark(e.target.value)}
                    className="rounded-xl border border-[#e8e2d5] bg-white px-3 py-1.5 text-xs outline-none focus:border-[#18181b]"
                  />
                  <button
                    onClick={() => searchHotels({ landmark: landmark || null, radiusKm }, activeTripId)}
                    className="rounded-full bg-[#18181b] px-4 py-2 text-xs font-semibold text-white hover:bg-[#27272a]"
                  >
                    Search Landmark
                  </button>
                </div>
              </div>

              {hotelResults.length > 0 ? (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {hotelResults.map((hotel) => (
                    <div
                      key={hotel.hotelId}
                      className="rounded-3xl border border-[#e8e2d5] bg-white p-5 shadow-soft hover:shadow-card transition-all flex flex-col justify-between"
                    >
                      <div>
                        <div className="flex justify-between items-start">
                          <div>
                            <h3 className="text-sm font-bold text-[#18181b]">{hotel.name}</h3>
                            <p className="text-[11px] text-[#71717a] line-clamp-1">{hotel.location || destination}</p>
                          </div>
                          <span className="text-xs font-bold text-amber-700">★ {hotel.starRating || 4}</span>
                        </div>

                        {hotel.geoCode?.latitude && (
                          <p className="mt-3 text-[11px] text-[#71717a] flex items-center gap-1">
                            <MapPin className="size-3 text-emerald-800" />
                            <span>Coords: {hotel.geoCode.latitude.toFixed(3)}, {hotel.geoCode.longitude.toFixed(3)}</span>
                          </p>
                        )}
                      </div>

                      <div className="flex items-center justify-between pt-4 border-t border-[#f4efe6] mt-4">
                        <div>
                          <p className="font-serif text-base font-bold text-[#18181b]">
                            ₹{hotel.pricePerNightInr?.toLocaleString("en-IN") || "3,200"}
                          </p>
                          <p className="text-[10px] text-[#71717a]">per night</p>
                        </div>
                        <button
                          onClick={() => handleSelectHotel(hotel)}
                          className="rounded-full bg-[#18181b] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#27272a]"
                        >
                          Select Hotel
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="rounded-3xl border border-[#e8e2d5] bg-white p-8 text-center text-xs text-[#71717a]">
                  No hotel offers loaded yet. Click &quot;Search Landmark&quot; or refresh.
                </div>
              )}
            </div>
          )}

          {/* ═══════════════════════════════════════════════════════════════════════
              STEP 3: Phase 5 Review & Razorpay Checkout
             ═══════════════════════════════════════════════════════════════════════ */}
          {currentStep === 3 && (
            <div className="space-y-6">
              <div>
                <h2 className="text-lg font-bold text-[#18181b]">Phase 5: Itemized Checkout &amp; Razorpay Payment</h2>
                <p className="text-xs text-[#71717a]">Calculated total based on selected transport and accommodation.</p>
              </div>

              {invoice ? (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  <div className="md:col-span-2 space-y-4">
                    {/* Transport invoice card */}
                    <div className="rounded-3xl border border-[#e8e2d5] bg-white p-6 shadow-soft">
                      <div className="flex items-center gap-2 mb-3 text-xs font-bold text-[#71717a] uppercase tracking-wider">
                        <Plane className="size-4 text-sky-600" />
                        <span>Confirmed Transport</span>
                      </div>
                      <div className="flex justify-between items-start">
                        <div>
                          <p className="text-sm font-bold text-[#18181b]">{invoice.transport?.operatorName || "Selected Transport"}</p>
                          <p className="text-xs text-[#71717a]">{invoice.transport?.identifier} · {invoice.transport?.fareClass}</p>
                          <p className="text-xs text-[#71717a] mt-1">{invoice.transport?.departureTime} → {invoice.transport?.arrivalTime}</p>
                        </div>
                        <p className="font-serif text-base font-bold text-[#18181b]">₹{invoice.transport?.priceInr?.toLocaleString("en-IN")}</p>
                      </div>
                    </div>

                    {/* Hotel invoice card */}
                    <div className="rounded-3xl border border-[#e8e2d5] bg-white p-6 shadow-soft">
                      <div className="flex items-center gap-2 mb-3 text-xs font-bold text-[#71717a] uppercase tracking-wider">
                        <Hotel className="size-4 text-amber-600" />
                        <span>Confirmed Accommodation</span>
                      </div>
                      <div className="flex justify-between items-start">
                        <div>
                          <p className="text-sm font-bold text-[#18181b]">{invoice.hotel?.name}</p>
                          <p className="text-xs text-[#71717a]">{invoice.hotel?.location || destination} · {invoice.hotel?.nights} Nights</p>
                        </div>
                        <p className="font-serif text-base font-bold text-[#18181b]">₹{invoice.hotel?.totalPriceInr?.toLocaleString("en-IN")}</p>
                      </div>
                    </div>
                  </div>

                  {/* Summary & Pay Action */}
                  <div className="rounded-3xl border border-[#e8e2d5] bg-white p-6 shadow-soft flex flex-col justify-between">
                    <div>
                      <h3 className="text-xs font-bold text-[#71717a] uppercase tracking-wider mb-4">Total Amount</h3>
                      <div className="space-y-2 text-xs text-[#71717a] border-b border-[#e8e2d5] pb-4">
                        <div className="flex justify-between">
                          <span>Transport</span>
                          <span className="font-semibold text-[#18181b]">₹{invoice.transport?.priceInr?.toLocaleString("en-IN")}</span>
                        </div>
                        <div className="flex justify-between">
                          <span>Stay</span>
                          <span className="font-semibold text-[#18181b]">₹{invoice.hotel?.totalPriceInr?.toLocaleString("en-IN")}</span>
                        </div>
                      </div>

                      <div className="flex justify-between items-baseline pt-3">
                        <span className="text-sm font-bold text-[#18181b]">Total Cost</span>
                        <span className="font-serif text-2xl font-bold text-[#18181b]">₹{invoice.totalCostInr?.toLocaleString("en-IN")}</span>
                      </div>
                    </div>

                    <button
                      onClick={handlePayment}
                      disabled={loading}
                      className="mt-6 w-full rounded-full bg-[#18181b] py-3.5 text-xs font-semibold text-white hover:bg-[#27272a] shadow-sm disabled:opacity-50"
                    >
                      {loading ? <Loader2 className="size-4 animate-spin mx-auto" /> : `Pay with Razorpay →`}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="rounded-3xl border border-[#e8e2d5] bg-white p-8 text-center text-xs text-[#71717a]">
                  <button onClick={() => loadReview(activeTripId)} className="rounded-full bg-[#18181b] px-4 py-2 text-white">
                    Load Checkout Invoice
                  </button>
                </div>
              )}
            </div>
          )}

          {/* ═══════════════════════════════════════════════════════════════════════
              STEP 4: Phase 6 & 7 Neo4j Itinerary Optimization
             ═══════════════════════════════════════════════════════════════════════ */}
          {currentStep === 4 && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-bold text-[#18181b]">Phase 6 &amp; 7: Neo4j Zero-Backtracking Optimization</h2>
                  <p className="text-xs text-[#71717a]">Parameterized Cypher traversal with OSRM driving matrix.</p>
                </div>

                <div className="flex items-center gap-2">
                  <select
                    value={optimizerMode}
                    onChange={(e) => setOptimizerMode(e.target.value)}
                    className="rounded-xl border border-[#e8e2d5] bg-white px-3 py-1.5 text-xs outline-none"
                  >
                    <option value="all">Mode: All City Attractions</option>
                    <option value="nearest">Mode: N Nearest to Hotel</option>
                    <option value="within">Mode: Within Radius of Hotel</option>
                  </select>

                  <button
                    onClick={handleRunOptimizer}
                    disabled={loading}
                    className="rounded-full bg-[#18181b] px-4 py-2 text-xs font-semibold text-white hover:bg-[#27272a]"
                  >
                    {loading ? "Optimizing…" : "Run Cypher Optimizer"}
                  </button>
                </div>
              </div>

              {itinerary?.days ? (
                <div className="space-y-6">
                  <div className="rounded-2xl border border-emerald-300 bg-emerald-50/70 p-4 flex items-center justify-between text-xs text-emerald-900">
                    <span className="flex items-center gap-2 font-medium">
                      <CheckCircle2 className="size-4 text-emerald-700" />
                      Zero-Backtracking Itinerary Finalized ({itinerary.totalDays} Days · Mode: {itinerary.mode})
                    </span>
                    <Link to="/itinerary" className="font-semibold underline">
                      View in Timeline Itinerary Viewer →
                    </Link>
                  </div>

                  {itinerary.days.map((day) => (
                    <div key={day.day} className="rounded-3xl border border-[#e8e2d5] bg-white p-6 shadow-soft">
                      <div className="flex justify-between items-center mb-4">
                        <h3 className="font-serif text-xl font-medium text-[#18181b]">
                          Day {day.day} {day.date ? `· ${day.date}` : ""}
                        </h3>
                        <span className="text-xs text-[#71717a]">{day.stops?.length || 0} Sights Scheduled</span>
                      </div>

                      <div className="space-y-3">
                        {day.timeline?.map((evt, idx) => (
                          <div key={idx} className="flex items-start gap-4 text-xs border-l-2 border-[#e8e2d5] pl-4 py-1">
                            <span className="font-bold text-emerald-800 w-16 shrink-0">{evt.time}</span>
                            <div className="flex-1">
                              <p className="font-semibold text-[#18181b]">{evt.event}</p>
                              {evt.category && <span className="rounded bg-[#f4efe6] px-1.5 py-0.5 text-[10px] text-[#71717a]">{evt.category}</span>}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="rounded-3xl border border-[#e8e2d5] bg-white p-8 text-center text-xs text-[#71717a]">
                  Click &quot;Run Cypher Optimizer&quot; to calculate the spatial route.
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
