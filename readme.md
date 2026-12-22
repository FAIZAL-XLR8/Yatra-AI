# Yatra AI ✈️🚆🏨

**Yatra AI** is a full-stack Indian domestic travel planning, live booking, and route-optimization platform. Unlike generic chatbots that fabricate flight numbers and hotel rates, Yatra AI queries live travel APIs, enriches real landmarks, calculates road driving matrices via OSRM, manages permanent and session-isolated Neo4j graphs, streams LangGraph workflows over Socket.IO, processes payments with Razorpay, and generates day-by-day zero-backtracking itineraries with downloadable PDF passes.

---

## Architecture & Workflows

### 1. Guided Trip Planning Workflow (LangGraph HITL + Socket.IO)

Powered by `backend/src/agent/destinationPlanningGraph.js` and streamed in real time via `backend/src/realtime/socketManager.js` (with REST fallbacks under `/api/agent/plan/*`):

```
User Blueprint (Origin, Destination, Date, 1D or 2D, Travellers, Theme, Budget)
  │
  ├── [Parallel Fan-Out]
  │     ├── flight_search (LiteAPI v3.0 ➔ RapidAPI Google Flights2 fallback + Offline IATA Resolver)
  │     └── train_search  (IRCTC via RapidAPI + Station Resolver)
  │
  ├── summarize_transport (Streaming Groq LLM narrative)
  │
  ├── [HITL Gate #1] transport_selection_interrupt
  │     └── User picks Flight or Train (Train triggers live IRCTC class fare check via getFare)
  │
  ├── check_existing_city_graph (Neo4j permanent graph check: v6, >= 8 landmarks, 56 road edges)
  │     ├── [Hit]  Reuses cached landmarks & pairwise OSRM road distances
  │     └── [Miss] fetch_top_destinations (OpenTripMap + Nominatim + Wikidata/Wikipedia/Commons)
  │                ➔ build_initial_city_graph (OSRM Table Matrix ➔ Neo4j Permanent Graph)
  │
  ├── hotel_search (Always fresh live LiteAPI v3.0 INR room rates)
  │     └── summarize_hotels ➔ [HITL Gate #2] hotel_selection_interrupt
  │           (Displays top 5 landmarks for 1-day trips, or 8 landmarks for 2-day trips)
  │
  ├── create_temporary_graph (Session-isolated :TempCity / :TempDestination / :TempHotel in Neo4j)
  ├── complete_temporary_graph_osrm (OSRM Table Matrix for Hotel ↔ Attractions)
  ├── optimize_destination_order
  │     ├── 1-Day Trip: Exact Held-Karp Bitmask TSP loop (Hotel ➔ 5 stops ➔ Hotel)
  │     └── 2-Day Trip: Polar-angle geographic clustering into 4+4 stops + 2 per-day Bitmask TSP loops
  ├── return_itinerary (Streaming summary + structured days/legs payload)
  └── delete_temporary_graph (Guaranteed cleanup of session :Temp* nodes; permanent graph stays intact)
```

### 2. Conversational ReAct Agent

Powered by `backend/src/agent/graph.js` and `backend/src/agent/tools.js` (`POST /api/agent/chat` or Socket.IO `agent:chat`):
- Runs a LangGraph `agent` ↔ `tools` loop on Groq (`openai/gpt-oss-20b`) with `MemorySaver` per `thread_id`.
- Exposes **9 in-process tools** (no MCP subprocess overhead):
  - `search_flights`, `search_trains`, `search_hotels`, `optimize_itinerary`, `get_trip_status`
  - `get_current_weather`, `get_weather_forecast` (Open-Meteo)
  - `get_place_photos` (Wikimedia Commons), `get_place_details`

### 3. Stateful Trip Lifecycle & Payment Flow (`/api/trips`)

Every saved trip is persisted in MongoDB (`Trip` model) and tracked across deterministic workflow stages:

```
INPUT_VALIDATED
      ↓
TRANSPORT_SEARCHED
      ↓
TRANSPORT_SELECTED   (HITL Gate 1 + Live IRCTC Fare)
      ↓
HOTELS_SEARCHED      (Triggers Background Attraction Discovery)
      ↓
HOTEL_SELECTED       (HITL Gate 2 + Hotel Coordinates)
      ↓
PAYMENT_PENDING      (Razorpay Order Created)
      ↓
BOOKING_CONFIRMED    (Razorpay HMAC-SHA256 Verified)
      ↓
HOTEL_GRAPH_LINKED   (Hotel-to-Attractions Neo4j Link)
      ↓
ITINERARY_FINALIZED  (Zero-Backtracking Daily Itinerary)
```

---

## Tech Stack

| Layer | Technologies & Libraries |
|---|---|
| **Runtime & Backend** | Node.js (ES Modules), Express 4.21, Mongoose 8.9, Socket.IO 4.8 |
| **Databases** | MongoDB / MongoDB Atlas (`User`, `Trip`, `CityGraph`), Neo4j 5+ (`neo4j-driver` 6.2; gracefully bypassed if unconfigured) |
| **Authentication** | JWT in `httpOnly` cookie (`sameSite: "none"` + `secure: true` in production; `sameSite: "lax"` in dev) + `bcryptjs` |
| **AI & Agents** | `@langchain/langgraph` 1.7, `@langchain/groq` 1.3 (`openai/gpt-oss-20b`), `@langchain/core` 1.4, `zod` 4.6 |
| **Flights & Hotels** | LiteAPI v3.0 (`LITEAPI_KEY`), RapidAPI Google Flights2 fallback (`RAPID_API_KEY`), offline `airport-data` IATA resolver |
| **Trains** | IRCTC via RapidAPI (`trainBetweenStations` + `getFare` live class fare verification) |
| **Places, Media & Weather** | OpenTripMap, OpenStreetMap Nominatim, Wikidata, Wikipedia REST API, Wikimedia Commons, Open-Meteo + server image proxy |
| **Routing & Optimization** | OSRM (`router.project-osrm.org` Table, Route, and Trip APIs) + Exact Held-Karp Bitmask TSP solver |
| **Payments & Documents** | Razorpay SDK 2.9 (Orders + HMAC-SHA256 verification + dev mock fallback) + client-side `jsPDF` 4.2 ticket/invoice export |
| **Frontend** | React 19, Vite 8, Tailwind CSS v4, DaisyUI 5, `motion` 15, `framer-motion` 14, GSAP 3.15, Leaflet 1.9 / `react-leaflet` 5, React Router 7, Axios, `socket.io-client` 4.8 |

---

## Project Structure

```text
Yatra-AI/
├── backend/
│   ├── server.js                              # Express + HTTP + Socket.IO server entry
│   ├── src/
│   │   ├── agent/
│   │   │   ├── destinationPlanningGraph.js    # 15-node HITL LangGraph workflow (1D/2D + Neo4j + OSRM + TSP)
│   │   │   ├── graph.js                       # Conversational ReAct agent (Groq openai/gpt-oss-20b)
│   │   │   ├── state.js                       # LangGraph Annotation state schemas
│   │   │   └── tools.js                       # 9 in-process LangChain tools
│   │   ├── config/
│   │   │   ├── db.js                          # MongoDB connection
│   │   │   ├── env.js                         # Env loader + CORS origin parser + cookie/prod config
│   │   │   └── neo4j.js                       # Lazy Neo4j driver & session helpers
│   │   ├── controllers/                       # authController.js, tripController.js, agentController.js
│   │   ├── middleware/                        # authMiddleware.js (JWT cookie verification)
│   │   ├── models/                            # User.js, Trip.js, CityGraph.js
│   │   ├── realtime/                          # socketManager.js (Socket.IO stage & token streaming + trip sync)
│   │   ├── routes/                            # authRoutes.js, tripRoutes.js, agentRoutes.js
│   │   ├── services/
│   │   │   ├── attractionGraphService.js      # Basic OSM discovery & OSRM single-leg route helper
│   │   │   ├── cityGraphNeo4jService.js       # Permanent (v6) & session-isolated temporary Neo4j graphs
│   │   │   ├── destinationEnrichmentService.js# OpenTripMap/Wikidata/Wikipedia/Commons enrichment & image proxy
│   │   │   ├── flightService.js               # LiteAPI v3.0 + RapidAPI Google Flights2 flight search
│   │   │   ├── hotelGraphService.js           # Hotel-to-attraction Neo4j linking
│   │   │   ├── hotelService.js                # LiteAPI v3.0 live hotel metadata & INR rates + Nominatim geocoding
│   │   │   ├── iataResolver.js                # Offline 7,000+ airport IATA resolver with Indian priority
│   │   │   ├── itineraryService.js            # Standalone city itinerary builder (Neo4j + OSRM Trip API)
│   │   │   ├── optimizerService.js            # Multi-day REST itinerary optimizer (nearest / within / all)
│   │   │   ├── osrmService.js                 # OSRM Table Matrix & Route API client
│   │   │   ├── paymentService.js              # Itemized invoice, Razorpay orders & HMAC-SHA256 verification
│   │   │   ├── trainService.js                # Station code resolver, IRCTC train search & live fare check
│   │   │   ├── transportService.js            # Parallel Promise.allSettled flight + train orchestrator
│   │   │   └── tspSolver.js                   # Exact Held-Karp Bitmask TSP solver
│   │   └── utils/                             # cityNormalizer.js, generateToken.js
│   └── tests/
│       └── destinationPlanningGraph.test.js   # Unit & Socket.IO streaming tests (node:test)
└── frontend/
    ├── index.html                             # Loads fonts + Razorpay Checkout script
    └── src/
        ├── App.jsx                            # Router + AuthProvider + TripProvider + AppMotionProvider
        ├── context/                           # AuthContext.jsx, TripContext.jsx
        ├── lib/
        │   ├── env.js                         # Centralized VITE_API_URL / VITE_API_BASE_URL / VITE_SOCKET_URL resolver
        │   ├── generateTripPdf.js             # jsPDF boarding pass, hotel voucher, GST invoice & route PDF
        │   ├── cityNormalizer.js, data.js, motion.js, utils.js
        ├── pages/
        │   ├── HomePage.jsx                   # Editorial landing page (`/`)
        │   ├── AuthPage.jsx                   # Sign-in & registration (`/auth`, `/login`, `/register`)
        │   ├── PlannerPage.jsx                # Protected AI planner & live Socket.IO wizard (`/planner`)
        │   ├── TripsPage.jsx                  # Saved trips dashboard (`/trips`)
        │   ├── ExplorePage.jsx                # Filterable Indian destinations + Leaflet map (`/explore`)
        │   ├── ItineraryPage.jsx              # Multi-day timeline, stop modal & Leaflet route map (`/itinerary`)
        │   ├── BookingsPage.jsx               # Review invoice, Razorpay checkout & PDF download (`/bookings`)
        │   └── SettingsPage.jsx               # Traveler profile & interest preferences (`/settings`)
        ├── components/                        # chat/, itinerary/, bookings/, explore/, map/, travel/, landing/, shell/, ui/
        └── services/                          # api.js (Axios), socket.js (Socket.IO client)
```

---

## API Endpoints & Real-Time Events

### Authentication (`/api/auth`)
* `POST /api/auth/register` — Creates user, hashes password with bcrypt, sets `jwt` `httpOnly` cookie.
* `POST /api/auth/login` — Verifies credentials, sets `jwt` `httpOnly` cookie.
* `POST /api/auth/logout` — Clears `jwt` cookie using matching production/dev cookie flags.
* `GET /api/auth/me` — Returns current authenticated user and saved preferences.

### Trip Lifecycle & Places (`/api/trips`, also mounted at `/api/trip`)
* `GET /api/trips/place-image?url=...&name=...&city=...` — Allowlisted server-side image proxy (Wikimedia / Wikipedia / OpenTripMap) with 15-minute cache.
* `GET /api/trips/place-details?xid=...&name=...&city=...&lat=...&lng=...` — Fetches rich landmark details for Itinerary View modals.
* `GET /api/trip/itinerary?city=...` — Standalone city itinerary built from Neo4j attractions + OSRM Trip API.
* `GET /api/trips` — Lists all saved trips for the authenticated user.
* `POST /api/trips` — Initializes and validates a trip spec (`INPUT_VALIDATED`).
* `GET /api/trips/:tripId` — Fetches current trip state and saved results.
* `POST /api/trips/:tripId/transport/search` — Parallel flight + train search (`TRANSPORT_SEARCHED`).
* `POST /api/trips/:tripId/transport/select` — Saves transport choice & fetches live IRCTC train fare (`TRANSPORT_SELECTED`).
* `POST /api/trips/:tripId/hotels/search` — Searches city-wide or landmark-radius stays (`HOTELS_SEARCHED`).
* `POST /api/trips/:tripId/hotels/select` — Saves hotel selection with coordinates (`HOTEL_SELECTED`).
* `GET /api/trips/:tripId/review` — Generates itemized checkout invoice.
* `POST /api/trips/:tripId/payment/order` — Creates a Razorpay order or dev mock order (`PAYMENT_PENDING`).
* `POST /api/trips/:tripId/payment/verify` — Verifies Razorpay HMAC-SHA256 signature (`BOOKING_CONFIRMED`) and triggers background hotel graph linking.
* `POST /api/trips/:tripId/hotel-graph/link` — Links confirmed hotel to city attractions in Neo4j (`HOTEL_GRAPH_LINKED`).
* `POST /api/trips/:tripId/itinerary/optimize` — Optimizes daily itinerary (`nearest` / `within` / `all`) via Neo4j & OSRM (`ITINERARY_FINALIZED`).
* `GET /api/trips/:tripId/itinerary` — Retrieves saved itinerary.

### AI Agent & Planning Graph (`/api/agent`)
* `GET /api/agent/status` — Checks Groq API key configuration and agent runtime info.
* `POST /api/agent/chat` — Conversational ReAct agent (`openai/gpt-oss-20b` via Groq) with automated tool execution.
* `POST /api/agent/plan/start` — Starts the HITL destination planning graph through Transport Selection.
* `POST /api/agent/plan/resume` — Resumes a paused checkpoint (`Command({ resume })`) for Transport or Hotel selection.
* `GET /api/agent/plan/:threadId` — Inspects current LangGraph checkpoint state.

### Health Check
* `GET /api/health` — Returns `{ status: "ok", timestamp }`.

### Socket.IO Events
* **Client → Server:** `plan:start`, `plan:resume`, `plan:join`, `agent:chat`
* **Server → Client:** `plan:stage`, `agent:stream_start`, `agent:token`, `agent:stream_end`, `plan:interrupt`, `plan:complete`, `plan:state_sync`, `plan:error`, `agent:chat_complete`, `agent:error`

---

## Environment Configuration

### Backend (`backend/.env`)

```env
# Server & CORS
PORT=5000
NODE_ENV=development
CLIENT_ORIGIN=http://localhost:5173
# Optional overrides for cross-origin cookie behavior
# COOKIE_SAME_SITE=none
# COOKIE_SECURE=true

# Authentication
JWT_SECRET=your_super_secret_jwt_key_here

# MongoDB (Required)
MONGODB_URI=mongodb://127.0.0.1:27017/yatra_ai

# Neo4j Graph Database (Optional - bypassed gracefully if omitted)
NEO4J_URI=bolt://localhost:7687
NEO4J_USER=neo4j
NEO4J_PASSWORD=your_neo4j_password

# LiteAPI v3.0 (Primary live flights & hotels)
LITEAPI_KEY=your_liteapi_key

# RapidAPI (IRCTC trains + Google Flights2 fallback)
RAPID_API_KEY=your_rapidapi_key

# OpenTripMap (Optional - enriches landmark descriptions & photos alongside Wikidata/Wikipedia)
OPENTRIPMAP_API_KEY=your_opentripmap_api_key

# Razorpay (Optional - automatically falls back to dev mock orders if omitted)
RAZORPAY_KEY_ID=your_razorpay_key_id
RAZORPAY_KEY_SECRET=your_razorpay_key_secret

# LLM / Groq (Required for AI agents)
GROQ_API_KEY=your_groq_api_key
```

### Frontend (`frontend/.env` or Hosting Environment Variables)

See `frontend/.env.example`:

```env
# Set to your deployed backend URL in production (supports root URL or /api suffix)
VITE_API_URL=http://localhost:5000
VITE_API_BASE_URL=http://localhost:5000/api
VITE_SOCKET_URL=http://localhost:5000
```

> **Deployment Note:** On separate frontend/backend domains (e.g., Vercel + Render), set `NODE_ENV=production` and `CLIENT_ORIGIN=https://<your-frontend-domain>` on the backend (so cross-origin `SameSite=None; Secure` cookies and `trust proxy` are enabled), and set `VITE_API_URL` (or `VITE_API_BASE_URL`) on the frontend before building.

---

## Local Development & Verification

```bash
# 1. Start Backend
cd backend
npm install
npm run dev

# 2. Start Frontend (in another terminal)
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173` in your browser.

### Tests & Build Checks

```bash
# Backend unit & Socket.IO tests
cd backend
node --test tests/destinationPlanningGraph.test.js

# Frontend production build & lint
cd frontend
npm run build
npm run lint
```
