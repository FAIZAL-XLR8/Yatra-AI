import { Annotation } from "@langchain/langgraph";

/**
 * Existing LangGraph ReAct Chat Agent State Schema (preserved for /api/agent/chat).
 */
export const TripAgentState = Annotation.Root({
  messages: Annotation({
    reducer: (x, y) => x.concat(y),
    default: () => []
  }),
  tripSpec: Annotation({
    reducer: (x, y) => ({ ...x, ...y }),
    default: () => ({})
  }),
  tripId: Annotation({
    reducer: (x, y) => y ?? x,
    default: () => null
  }),
  workflowStage: Annotation({
    reducer: (x, y) => y ?? x,
    default: () => "DISCOVERY"
  })
});

/**
 * Unified Yatra AI Trip Planning State Schema.
 * Supports:
 *   - Parallel Flight + Train search
 *   - Transport Selection HITL interrupt
 *   - Neo4j Permanent Destination Graph check / build
 *   - Always-Fresh Hotel Search
 *   - Hotel Selection HITL interrupt
 *   - Isolated Temporary Neo4j Hotel Graph (per planningSessionId) + OSRM + Exact Bitmask TSP + Cleanup
 */
export const DestinationPlanningState = Annotation.Root({
  threadId: Annotation({
    reducer: (x, y) => y ?? x,
    default: () => null
  }),
  planningSessionId: Annotation({
    reducer: (x, y) => y ?? x,
    default: () => null
  }),
  tripId: Annotation({
    reducer: (x, y) => y ?? x,
    default: () => null
  }),
  origin: Annotation({
    reducer: (x, y) => (y !== undefined && y !== null ? y : x),
    default: () => ""
  }),
  selectedCity: Annotation({
    reducer: (x, y) => (y !== undefined && y !== null ? y : x),
    default: () => ""
  }),
  departureDate: Annotation({
    reducer: (x, y) => (y !== undefined && y !== null ? y : x),
    default: () => ""
  }),
  returnDate: Annotation({
    reducer: (x, y) => (y !== undefined ? y : x),
    default: () => null
  }),
  passengers: Annotation({
    reducer: (x, y) => (y !== undefined && y !== null ? Number(y) : x),
    default: () => 1
  }),
  nights: Annotation({
    reducer: (x, y) => (y !== undefined && y !== null ? Number(y) : x),
    default: () => 3
  }),
  travelPreferences: Annotation({
    reducer: (x, y) => ({ ...x, ...y }),
    default: () => ({
      numberOfDestinations: 5,
      travelTheme: "Heritage and Forts",
      budgetTier: "mid-range"
    })
  }),

  // Parallel Transport Search State
  flightResults: Annotation({
    reducer: (x, y) => (Array.isArray(y) ? y : x),
    default: () => []
  }),
  trainResults: Annotation({
    reducer: (x, y) => (Array.isArray(y) ? y : x),
    default: () => []
  }),
  flightSearchStatus: Annotation({
    reducer: (x, y) => y ?? x,
    default: () => "pending"
  }),
  trainSearchStatus: Annotation({
    reducer: (x, y) => y ?? x,
    default: () => "pending"
  }),
  flightError: Annotation({
    reducer: (x, y) => (y !== undefined ? y : x),
    default: () => null
  }),
  trainError: Annotation({
    reducer: (x, y) => (y !== undefined ? y : x),
    default: () => null
  }),
  selectedTransport: Annotation({
    reducer: (x, y) => (y !== undefined ? y : x),
    default: () => null
  }),

  // Permanent Destination Graph State
  destinations: Annotation({
    reducer: (x, y) => (Array.isArray(y) ? y : x),
    default: () => []
  }),
  destinationEdges: Annotation({
    reducer: (x, y) => (Array.isArray(y) ? y : x),
    default: () => []
  }),
  existingGraph: Annotation({
    reducer: (x, y) => (y !== undefined ? y : x),
    default: () => false
  }),
  initialGraphCreated: Annotation({
    reducer: (x, y) => (y !== undefined ? y : x),
    default: () => false
  }),

  // Fresh Hotel Search & Selection State
  hotels: Annotation({
    reducer: (x, y) => (Array.isArray(y) ? y : x),
    default: () => []
  }),
  selectedHotel: Annotation({
    reducer: (x, y) => (y !== undefined ? y : x),
    default: () => null
  }),
  hotelCoordinates: Annotation({
    reducer: (x, y) => (y !== undefined ? y : x),
    default: () => null
  }),

  // Temporary Hotel Graph + OSRM + TSP State
  tempGraphCreated: Annotation({
    reducer: (x, y) => (y !== undefined ? y : x),
    default: () => false
  }),
  tempGraphCleanedUp: Annotation({
    reducer: (x, y) => (y !== undefined ? y : x),
    default: () => false
  }),
  distanceMatrix: Annotation({
    reducer: (x, y) => (y !== undefined ? y : x),
    default: () => []
  }),
  durationMatrix: Annotation({
    reducer: (x, y) => (y !== undefined ? y : x),
    default: () => []
  }),
  completedGraph: Annotation({
    reducer: (x, y) => (y !== undefined ? y : x),
    default: () => false
  }),
  optimizedRoute: Annotation({
    reducer: (x, y) => (y !== undefined ? y : x),
    default: () => null
  }),
  totalDistance: Annotation({
    reducer: (x, y) => (y !== undefined ? y : x),
    default: () => 0
  }),
  totalDuration: Annotation({
    reducer: (x, y) => (y !== undefined ? y : x),
    default: () => 0
  }),
  assistantSummary: Annotation({
    reducer: (x, y) => (y !== undefined ? y : x),
    default: () => ""
  }),
  stage: Annotation({
    reducer: (x, y) => y ?? x,
    default: () => "INIT"
  }),
  errors: Annotation({
    reducer: (x, y) => x.concat(Array.isArray(y) ? y : y ? [y] : []),
    default: () => []
  })
});
