import crypto from "crypto";
import { HumanMessage } from "@langchain/core/messages";
import { Command } from "@langchain/langgraph";
import { getTravelAgentApp } from "../agent/graph.js";
import {
  getDestinationPlanningApp,
  validatePlanningInputs
} from "../agent/destinationPlanningGraph.js";
import { config } from "../config/env.js";
import Trip from "../models/Trip.js";

/**
 * Controller for conversational AI travel planning (with in-RAM MemorySaver per thread).
 * @route POST /api/agent/chat
 */
export async function chatWithAgent(req, res) {
  try {
    const { message, tripId = null, threadId = null } = req.body;

    if (!message || typeof message !== "string") {
      return res.status(400).json({ message: "Message text is required." });
    }

    if (!config.groqApiKey) {
      return res.status(503).json({
        message: "GROQ_API_KEY is missing in backend .env. Please configure it to enable the AI agent."
      });
    }

    const activeThreadId = threadId || tripId || crypto.randomUUID();

    // Execute compiled LangGraph agent workflow with thread_id for MemorySaver
    const app = await getTravelAgentApp();
    const result = await app.invoke(
      {
        messages: [new HumanMessage(message)],
        tripId: tripId || null
      },
      {
        configurable: { thread_id: activeThreadId }
      }
    );

    const allMessages = result.messages || [];
    const lastMessage = allMessages[allMessages.length - 1];

    // Slice from the last HumanMessage so toolOutputs only includes tools from THIS turn
    let lastHumanIdx = 0;
    for (let i = allMessages.length - 1; i >= 0; i--) {
      if (allMessages[i]._getType?.() === "human" || allMessages[i].constructor?.name === "HumanMessage") {
        lastHumanIdx = i;
        break;
      }
    }
    const turnMessages = allMessages.slice(lastHumanIdx + 1);

    const toolExecutions = [];
    const toolOutputs = [];

    for (const msg of turnMessages) {
      if (msg.tool_calls && msg.tool_calls.length > 0) {
        toolExecutions.push(...msg.tool_calls.map((t) => t.name));
      }
      if (msg.constructor?.name === "ToolMessage" || msg._getType?.() === "tool" || (msg.name && msg.content)) {
        try {
          const parsed = typeof msg.content === "string" ? JSON.parse(msg.content) : msg.content;
          toolOutputs.push({
            name: msg.name,
            output: parsed
          });
        } catch {
          // non-JSON message, skip
        }
      }
    }

    res.status(200).json({
      reply: lastMessage?.content || "I have processed your request.",
      tripId: result.tripId || tripId,
      threadId: activeThreadId,
      toolsUsed: [...new Set(toolExecutions)],
      toolOutputs
    });
  } catch (error) {
    console.error("[AgentController] Error during agent execution:", error);
    res.status(500).json({
      message: error.message || "Failed to process message with AI travel agent."
    });
  }
}

/**
 * Start Unified LangGraph Trip Planning Workflow
 * (Parallel Flight+Train Search -> Transport Selection Interrupt).
 * @route POST /api/agent/plan/start
 */
export async function startDestinationPlan(req, res) {
  try {
    const {
      origin,
      destination,
      selectedCity,
      city,
      departureDate,
      returnDate = null,
      passengers = 1,
      nights = 1,
      durationDays = 1,
      travelPreferences = {},
      numberOfDestinations = 8,
      travelTheme = "Heritage and Forts",
      tripId = null,
      threadId = null,
      planningSessionId = null
    } = req.body;

    const validated = validatePlanningInputs({
      origin,
      destination: destination || selectedCity || city,
      selectedCity: selectedCity || city || destination,
      departureDate,
      passengers
    });

    const activeThreadId = threadId || tripId || `plan_${crypto.randomUUID()}`;
    const activeSessionId = planningSessionId || `session_${crypto.randomUUID()}`;
    const app = getDestinationPlanningApp();

    const result = await app.invoke(
      {
        threadId: activeThreadId,
        planningSessionId: activeSessionId,
        tripId: tripId || null,
        origin: validated.origin,
        selectedCity: validated.selectedCity,
        departureDate: validated.departureDate,
        returnDate,
        passengers: validated.passengers,
        nights: Math.min(2, Math.max(1, Number(nights || durationDays || 1) || 1)),
        travelPreferences: {
          numberOfDestinations: Math.min(8, Math.max(5, Number(travelPreferences.numberOfDestinations || numberOfDestinations) || 8)),
          travelTheme: travelPreferences.travelTheme || travelPreferences.travelStyle || travelTheme,
          budgetTier: travelPreferences.budgetTier || "mid-range"
        }
      },
      { configurable: { thread_id: activeThreadId } }
    );

    const interruptPayload = result.__interrupt__?.[0]?.value || null;
    const status =
      interruptPayload?.type === "TRANSPORT_SELECTION"
        ? "AWAITING_TRANSPORT_SELECTION"
        : interruptPayload?.type === "HOTEL_SELECTION"
        ? "AWAITING_HOTEL_SELECTION"
        : "COMPLETED";

    res.status(200).json({
      status,
      interrupted: Boolean(interruptPayload),
      threadId: activeThreadId,
      planningSessionId: result.planningSessionId || activeSessionId,
      tripId: tripId || null,
      origin: result.origin,
      selectedCity: result.selectedCity,
      departureDate: result.departureDate,
      flightResults: interruptPayload?.flightResults || result.flightResults || [],
      trainResults: interruptPayload?.trainResults || result.trainResults || [],
      flightError: interruptPayload?.flightError ?? result.flightError ?? null,
      trainError: interruptPayload?.trainError ?? result.trainError ?? null,
      existingGraph: result.existingGraph,
      initialGraphCreated: result.initialGraphCreated,
      destinations: interruptPayload?.destinations || result.destinations || [],
      hotels: interruptPayload?.hotels || result.hotels || [],
      assistantSummary: result.assistantSummary || interruptPayload?.message || "",
      interrupt: interruptPayload,
      errors: result.errors || []
    });
  } catch (error) {
    console.error("[AgentController] startDestinationPlan error:", error);
    const statusCode = /required|cannot be the same|valid departureDate/i.test(error.message) ? 400 : 500;
    res.status(statusCode).json({ message: error.message || "Failed to start destination planning graph." });
  }
}

/**
 * Resume paused LangGraph Trip Planning Workflow via Command({ resume }).
 * Supports both HITL Gate #1 (Transport Selection) and HITL Gate #2 (Hotel Selection).
 * @route POST /api/agent/plan/resume
 */
export async function resumeDestinationPlan(req, res) {
  try {
    const { threadId, resumeValue, selectedTransport, selectedHotel, tripId = null } = req.body;
    const resumePayload = resumeValue ?? selectedTransport ?? selectedHotel;

    if (!threadId) {
      return res.status(400).json({ message: "threadId is required to resume checkpoint." });
    }
    if (!resumePayload || typeof resumePayload !== "object") {
      return res.status(400).json({ message: "A valid selection payload (selectedTransport or selectedHotel) is required." });
    }

    const app = getDestinationPlanningApp();
    const configObj = { configurable: { thread_id: threadId } };

    // Verify an existing checkpoint exists for this threadId
    const snapshot = await app.getState(configObj);
    if (!snapshot || !snapshot.values || !snapshot.values.selectedCity) {
      return res.status(404).json({
        message: `Your planning session expired or was not found. Please start a new plan.`
      });
    }

    const result = await app.invoke(new Command({ resume: resumePayload }), configObj);
    const interruptPayload = result.__interrupt__?.[0]?.value || null;

    if (interruptPayload) {
      return res.status(200).json({
        status:
          interruptPayload.type === "HOTEL_SELECTION"
            ? "AWAITING_HOTEL_SELECTION"
            : "INTERRUPTED",
        interrupted: true,
        threadId,
        planningSessionId: result.planningSessionId,
        tripId: tripId || result.tripId,
        origin: result.origin,
        selectedCity: result.selectedCity,
        selectedTransport: result.selectedTransport,
        existingGraph: result.existingGraph,
        initialGraphCreated: result.initialGraphCreated,
        destinations: interruptPayload.destinations || result.destinations || [],
        hotels: interruptPayload.hotels || result.hotels || [],
        assistantSummary: result.assistantSummary || interruptPayload.message || "",
        interrupt: interruptPayload,
        errors: result.errors || []
      });
    }

    // Sync finalized hotel & optimized itinerary back to MongoDB Trip if tripId exists
    const effectiveTripId = tripId || result.tripId;
    if (effectiveTripId && result.selectedHotel?.name) {
      try {
        const trip = await Trip.findById(effectiveTripId);
        if (trip) {
          trip.selectedHotel = {
            hotelId: String(result.selectedHotel.hotelId || result.selectedHotel.id || result.selectedHotel.name),
            name: result.selectedHotel.name,
            location: result.selectedHotel.location || result.selectedHotel.area || result.selectedCity,
            starRating: result.selectedHotel.starRating || result.selectedHotel.rating || null,
            pricePerNightInr: Number(result.selectedHotel.pricePerNightInr || result.selectedHotel.pricePerNight || 0),
            geoCode: result.hotelCoordinates
          };
          trip.itinerary = result.optimizedRoute;
          trip.workflowStatus = "ITINERARY_FINALIZED";
          await trip.save();
        }
      } catch (dbErr) {
        console.warn("[AgentController] Failed to sync optimized itinerary to Trip doc:", dbErr.message);
      }
    }

    res.status(200).json({
      status: "COMPLETED",
      interrupted: false,
      threadId,
      planningSessionId: result.planningSessionId,
      tripId: effectiveTripId,
      origin: result.origin,
      selectedCity: result.selectedCity,
      selectedTransport: result.selectedTransport,
      existingGraph: result.existingGraph,
      completedGraph: result.completedGraph,
      tempGraphCleanedUp: result.tempGraphCleanedUp,
      selectedHotel: result.selectedHotel,
      hotelCoordinates: result.hotelCoordinates,
      destinations: result.destinations,
      itinerary: result.optimizedRoute,
      totalDistance: result.totalDistance,
      totalDuration: result.totalDuration,
      assistantSummary: result.assistantSummary || "",
      errors: result.errors || []
    });
  } catch (error) {
    console.error("[AgentController] resumeDestinationPlan error:", error);
    res.status(500).json({ message: error.message || "Failed to resume destination planning graph." });
  }
}

/**
 * Inspect current LangGraph InMemorySaver checkpoint state for a threadId.
 * @route GET /api/agent/plan/:threadId
 */
export async function getDestinationPlanState(req, res) {
  try {
    const { threadId } = req.params;
    const app = getDestinationPlanningApp();
    const snapshot = await app.getState({ configurable: { thread_id: threadId } });

    if (!snapshot || !snapshot.values || !snapshot.values.selectedCity) {
      return res.status(404).json({ message: "Checkpoint not found for this threadId." });
    }

    res.status(200).json({
      threadId,
      next: snapshot.next || [],
      values: snapshot.values
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
}

/**
 * Health & Config check for the AI agent service.
 * @route GET /api/agent/status
 */
export async function getAgentStatus(req, res) {
  const isConfigured = Boolean(config.groqApiKey);
  res.status(200).json({
    status: isConfigured ? "ready" : "missing_api_key",
    model: "openai/gpt-oss-20b (via Groq)",
    framework: "LangGraph.js",
    realtime: "Socket.IO",
    hasGroqKey: isConfigured
  });
}
