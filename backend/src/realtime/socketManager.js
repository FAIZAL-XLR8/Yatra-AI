import crypto from "crypto";
import { Server } from "socket.io";
import { HumanMessage } from "@langchain/core/messages";
import { Command } from "@langchain/langgraph";
import { config } from "../config/env.js";
import { getTravelAgentApp } from "../agent/graph.js";
import {
  getDestinationPlanningApp,
  validatePlanningInputs
} from "../agent/destinationPlanningGraph.js";
import { deleteTemporaryHotelGraphInNeo4j } from "../services/cityGraphNeo4jService.js";
import Trip from "../models/Trip.js";

const NODE_STAGE_MAP = {
  flight_search: { stage: "SEARCHING_TRANSPORT", label: "Searching flights and trains" },
  train_search: { stage: "SEARCHING_TRANSPORT", label: "Searching flights and trains" },
  summarize_transport: { stage: "SUMMARIZING_TRANSPORT", label: "Preparing transport summary" },
  transport_selection_interrupt: { stage: "AWAITING_TRANSPORT_SELECTION", label: "Waiting for transport selection" },
  check_existing_city_graph: { stage: "CHECKING_CITY_GRAPH", label: "Checking city highlights" },
  fetch_top_destinations: { stage: "DISCOVERING_DESTINATIONS", label: "Discovering top attractions" },
  build_initial_city_graph: { stage: "BUILDING_CITY_GRAPH", label: "Curating local landmarks" },
  hotel_search: { stage: "SEARCHING_HOTELS", label: "Searching fresh stays" },
  summarize_hotels: { stage: "SUMMARIZING_HOTELS", label: "Preparing stay options" },
  hotel_selection_interrupt: { stage: "AWAITING_HOTEL_SELECTION", label: "Waiting for hotel selection" },
  create_temporary_graph: { stage: "CREATING_TEMP_GRAPH", label: "Preparing route around your stay" },
  complete_temporary_graph_osrm: { stage: "CALCULATING_OSRM_ROUTES", label: "Calculating driving routes" },
  optimize_destination_order: { stage: "OPTIMIZING_ITINERARY", label: "Optimizing itinerary" },
  return_itinerary: { stage: "GENERATING_ITINERARY", label: "Generating final itinerary" },
  delete_temporary_graph: { stage: "CLEANING_UP_TEMP_GRAPH", label: "Finalizing trip plan" }
};

let ioInstance = null;
// Deduplication guard so duplicate socket events or reconnects never double-run a thread
const activeExecutions = new Set();

function extractChunkText(chunk) {
  if (!chunk) return "";
  if (typeof chunk.content === "string") return chunk.content;
  if (Array.isArray(chunk.content)) {
    return chunk.content
      .map((part) => (typeof part === "string" ? part : part?.text || ""))
      .join("");
  }
  if (typeof chunk.text === "string") return chunk.text;
  return "";
}

function getPendingInterrupt(snapshot) {
  const tasks = snapshot?.tasks;
  if (!Array.isArray(tasks)) return null;
  for (const t of tasks) {
    if (Array.isArray(t.interrupts) && t.interrupts.length > 0) {
      return t.interrupts[0]?.value || null;
    }
  }
  return null;
}

async function syncTripToMongo(tripId, values) {
  if (!tripId || !values) return;
  try {
    const trip = await Trip.findById(tripId);
    if (!trip) return;

    if (values.selectedTransport) {
      const tr = values.selectedTransport;
      trip.selectedTransport = {
        type: tr.type,
        providerReference: tr.providerReference || (tr.type === "TRAIN" ? "IRCTC" : "LITEAPI"),
        operatorName: tr.operatorName || tr.airline || tr.name || "",
        identifier: tr.identifier || tr.flightNo || tr.trainNo || "SELECTED",
        departureTime: tr.departureTime || tr.departure || null,
        arrivalTime: tr.arrivalTime || tr.arrival || null,
        duration: tr.duration || null,
        priceInr: Number(tr.priceInr || tr.price || 0),
        fareClass: tr.fareClass || tr.travelClass || null,
        isLiveFare: Boolean(tr.isLiveFare),
        fareBreakdown: tr.fareBreakdown || [],
        selectedAt: new Date()
      };
    }

    if (values.selectedHotel?.name) {
      const h = values.selectedHotel;
      trip.selectedHotel = {
        hotelId: String(h.hotelId || h.id || h.name),
        name: h.name,
        location: h.location || h.area || values.selectedCity,
        starRating: h.starRating || h.rating || null,
        pricePerNightInr: Number(h.pricePerNightInr || h.pricePerNight || 0),
        totalPriceInr: Number(h.totalPriceInr || (h.pricePerNightInr || h.pricePerNight || 0) * (values.nights || 3)),
        nights: Number(values.nights || 3),
        geoCode: values.hotelCoordinates || h.geoCode
      };
    }

    if (values.optimizedRoute) {
      trip.itinerary = values.optimizedRoute;
      trip.workflowStatus = "ITINERARY_FINALIZED";
    }

    await trip.save();
  } catch (err) {
    console.warn("[SocketManager] Failed to sync Trip document:", err.message);
  }
}

/**
 * Executes or resumes the unified LangGraph planning workflow using `streamEvents`
 * and streams real-time stage updates, genuine LLM tokens, interrupts, and completions
 * over Socket.IO.
 */
async function executePlanningStream({
  io,
  app,
  input,
  threadId,
  planningSessionId,
  tripId = null,
  isResume = false
}) {
  if (activeExecutions.has(threadId)) {
    io.to(`thread:${threadId}`).emit("plan:error", {
      threadId,
      planningSessionId,
      code: "ALREADY_RUNNING",
      message: "A planning step is already running for this session. Please wait for it to finish."
    });
    return;
  }

  activeExecutions.add(threadId);
  const configObj = {
    configurable: { thread_id: threadId },
    version: "v2"
  };

  let activeStreamId = null;
  let activeStreamNode = null;
  let activeStreamBuffer = "";
  let currentStage = isResume ? "RESUMING" : "STARTING";
  let isPausedAtInterrupt = false;

  try {
    let lastStageEmitted = null;

    for await (const ev of app.streamEvents(input, configObj)) {
      const nodeName = ev.metadata?.langgraph_node || "";

      // 1. Node stage progress updates (distinct from LLM token events)
      if (ev.event === "on_chain_start" && NODE_STAGE_MAP[nodeName]) {
        const meta = NODE_STAGE_MAP[nodeName];
        if (lastStageEmitted !== meta.stage) {
          lastStageEmitted = meta.stage;
          currentStage = meta.stage;
          io.to(`thread:${threadId}`).emit("plan:stage", {
            threadId,
            planningSessionId,
            node: nodeName,
            stage: meta.stage,
            label: meta.label
          });
        }
      }

      // 2. Real LLM token-by-token streaming
      if (ev.event === "on_chat_model_start") {
        activeStreamId = `stream_${crypto.randomUUID()}`;
        activeStreamNode = nodeName || "llm";
        activeStreamBuffer = "";
        io.to(`thread:${threadId}`).emit("agent:stream_start", {
          threadId,
          planningSessionId,
          streamId: activeStreamId,
          node: activeStreamNode,
          stage: currentStage
        });
      } else if (ev.event === "on_chat_model_stream") {
        const token = extractChunkText(ev.data?.chunk);
        if (token) {
          if (!activeStreamId) {
            activeStreamId = `stream_${crypto.randomUUID()}`;
            activeStreamNode = nodeName || "llm";
            activeStreamBuffer = "";
            io.to(`thread:${threadId}`).emit("agent:stream_start", {
              threadId,
              planningSessionId,
              streamId: activeStreamId,
              node: activeStreamNode,
              stage: currentStage
            });
          }
          activeStreamBuffer += token;
          io.to(`thread:${threadId}`).emit("agent:token", {
            threadId,
            planningSessionId,
            streamId: activeStreamId,
            token,
            node: activeStreamNode
          });
        }
      } else if (ev.event === "on_chat_model_end") {
        if (activeStreamId) {
          io.to(`thread:${threadId}`).emit("agent:stream_end", {
            threadId,
            planningSessionId,
            streamId: activeStreamId,
            content: activeStreamBuffer,
            node: activeStreamNode
          });
          activeStreamId = null;
          activeStreamNode = null;
          activeStreamBuffer = "";
        }
      }
    }

    // Close any dangling stream if ended abnormally
    if (activeStreamId) {
      io.to(`thread:${threadId}`).emit("agent:stream_end", {
        threadId,
        planningSessionId,
        streamId: activeStreamId,
        content: activeStreamBuffer,
        node: activeStreamNode
      });
      activeStreamId = null;
    }

    // Inspect final checkpoint state after stream ends
    const snapshot = await app.getState({ configurable: { thread_id: threadId } });
    const values = snapshot?.values || {};
    const interruptPayload = getPendingInterrupt(snapshot);

    if (interruptPayload) {
      isPausedAtInterrupt = true;
      io.to(`thread:${threadId}`).emit("plan:interrupt", {
        threadId,
        planningSessionId: values.planningSessionId || planningSessionId,
        tripId: values.tripId || tripId,
        interrupt: interruptPayload,
        assistantSummary: values.assistantSummary || interruptPayload.message,
        existingGraph: values.existingGraph,
        initialGraphCreated: values.initialGraphCreated,
        destinations:
          interruptPayload.destinations ||
          (Math.min(2, Math.max(1, Number(values.nights) || 1)) === 1
            ? (values.destinations || []).slice(0, 5)
            : (values.destinations || []).slice(0, 8)),
        flightResults: values.flightResults || [],
        trainResults: values.trainResults || [],
        flightError: values.flightError || null,
        trainError: values.trainError || null,
        hotels: values.hotels || [],
        errors: values.errors || []
      });
      return;
    }

    // Completed full planning workflow
    const effectiveTripId = tripId || values.tripId || null;
    await syncTripToMongo(effectiveTripId, values);

    io.to(`thread:${threadId}`).emit("plan:complete", {
      status: "COMPLETED",
      threadId,
      planningSessionId: values.planningSessionId || planningSessionId,
      tripId: effectiveTripId,
      origin: values.origin,
      selectedCity: values.selectedCity,
      selectedTransport: values.selectedTransport,
      existingGraph: values.existingGraph,
      completedGraph: values.completedGraph,
      tempGraphCleanedUp: values.tempGraphCleanedUp,
      selectedHotel: values.selectedHotel,
      hotelCoordinates: values.hotelCoordinates,
      destinations:
        Math.min(2, Math.max(1, Number(values.nights) || 1)) === 1
          ? (values.destinations || []).slice(0, 5)
          : (values.destinations || []).slice(0, 8),
      itinerary: values.optimizedRoute,
      totalDistance: values.totalDistance,
      totalDuration: values.totalDuration,
      assistantSummary: values.assistantSummary || "",
      errors: values.errors || []
    });
  } catch (err) {
    console.error(`[SocketManager] Planning stream error (${threadId}):`, err);
    if (activeStreamId) {
      io.to(`thread:${threadId}`).emit("agent:stream_end", {
        threadId,
        planningSessionId,
        streamId: activeStreamId,
        content: activeStreamBuffer,
        node: activeStreamNode
      });
    }
    io.to(`thread:${threadId}`).emit("plan:error", {
      threadId,
      planningSessionId,
      message: err.message || "Planning workflow failed."
    });
  } finally {
    activeExecutions.delete(threadId);
    // Extra safety net: if workflow errored or completed without cleaning up temp graph (and isn't paused at an interrupt)
    if (!isPausedAtInterrupt && planningSessionId) {
      try {
        const snap = await app.getState({ configurable: { thread_id: threadId } });
        if (snap?.values?.tempGraphCreated && !snap?.values?.tempGraphCleanedUp) {
          await deleteTemporaryHotelGraphInNeo4j(planningSessionId);
        }
      } catch {
        // Ignore fallback cleanup check errors
      }
    }
  }
}

/**
 * Streams the conversational ReAct agent (`/api/agent/chat` equivalent) via Socket.IO.
 */
async function executeChatStream({ io, message, tripId = null, threadId }) {
  if (activeExecutions.has(threadId)) {
    io.to(`thread:${threadId}`).emit("agent:error", {
      threadId,
      message: "Agent is already generating a response for this conversation."
    });
    return;
  }

  activeExecutions.add(threadId);
  let activeStreamId = null;
  let activeStreamBuffer = "";

  try {
    const app = await getTravelAgentApp();
    const configObj = {
      configurable: { thread_id: threadId },
      version: "v2"
    };

    io.to(`thread:${threadId}`).emit("plan:stage", {
      threadId,
      stage: "AGENT_THINKING",
      label: "Thinking and running travel tools"
    });

    for await (const ev of app.streamEvents(
      { messages: [new HumanMessage(message)], tripId: tripId || null },
      configObj
    )) {
      if (ev.event === "on_tool_start") {
        io.to(`thread:${threadId}`).emit("plan:stage", {
          threadId,
          stage: "TOOL_EXECUTION",
          label: `Running ${ev.name || "travel tool"}`
        });
      } else if (ev.event === "on_chat_model_start") {
        activeStreamId = `chat_${crypto.randomUUID()}`;
        activeStreamBuffer = "";
        io.to(`thread:${threadId}`).emit("agent:stream_start", {
          threadId,
          streamId: activeStreamId,
          node: "agent"
        });
      } else if (ev.event === "on_chat_model_stream") {
        const token = extractChunkText(ev.data?.chunk);
        if (token) {
          if (!activeStreamId) {
            activeStreamId = `chat_${crypto.randomUUID()}`;
            activeStreamBuffer = "";
            io.to(`thread:${threadId}`).emit("agent:stream_start", {
              threadId,
              streamId: activeStreamId,
              node: "agent"
            });
          }
          activeStreamBuffer += token;
          io.to(`thread:${threadId}`).emit("agent:token", {
            threadId,
            streamId: activeStreamId,
            token,
            node: "agent"
          });
        }
      } else if (ev.event === "on_chat_model_end" && activeStreamId) {
        io.to(`thread:${threadId}`).emit("agent:stream_end", {
          threadId,
          streamId: activeStreamId,
          content: activeStreamBuffer,
          node: "agent"
        });
        activeStreamId = null;
      }
    }

    const snapshot = await app.getState({ configurable: { thread_id: threadId } });
    const allMessages = snapshot?.values?.messages || [];
    const lastMessage = allMessages[allMessages.length - 1];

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
          toolOutputs.push({ name: msg.name, output: parsed });
        } catch {
          // ignore non-JSON tool messages
        }
      }
    }

    io.to(`thread:${threadId}`).emit("agent:chat_complete", {
      threadId,
      tripId: snapshot?.values?.tripId || tripId,
      reply: lastMessage?.content || activeStreamBuffer || "",
      toolsUsed: [...new Set(toolExecutions)],
      toolOutputs
    });
  } catch (err) {
    console.error(`[SocketManager] Chat stream error (${threadId}):`, err);
    io.to(`thread:${threadId}`).emit("agent:error", {
      threadId,
      message: err.message || "Failed to stream agent response."
    });
  } finally {
    activeExecutions.delete(threadId);
  }
}

/**
 * Initializes Socket.IO on the HTTP server and attaches event handlers.
 */
export function initSocketIO(httpServer, { appOverride = null } = {}) {
  const io = new Server(httpServer, {
    cors: {
      origin: config.clientOrigin,
      credentials: true
    }
  });

  ioInstance = io;

  io.on("connection", (socket) => {
    console.log(`[SocketIO] Client connected: ${socket.id}`);

    // Rejoin/sync an existing threadId after reconnect
    socket.on("plan:join", async ({ threadId } = {}, ack) => {
      if (!threadId) {
        ack?.({ ok: false, message: "threadId is required to join session." });
        return;
      }
      socket.join(`thread:${threadId}`);
      try {
        const app = appOverride || getDestinationPlanningApp();
        const snapshot = await app.getState({ configurable: { thread_id: threadId } });
        const values = snapshot?.values || null;
        const interruptPayload = getPendingInterrupt(snapshot);

        const syncPayload = {
          ok: true,
          threadId,
          exists: Boolean(values && values.selectedCity),
          isRunning: activeExecutions.has(threadId),
          planningSessionId: values?.planningSessionId || null,
          stage: values?.stage || null,
          next: snapshot?.next || [],
          interrupt: interruptPayload,
          values: values
            ? {
                origin: values.origin,
                selectedCity: values.selectedCity,
                departureDate: values.departureDate,
                flightResults: values.flightResults || [],
                trainResults: values.trainResults || [],
                flightError: values.flightError || null,
                trainError: values.trainError || null,
                selectedTransport: values.selectedTransport || null,
                existingGraph: values.existingGraph,
                destinations:
                  interruptPayload?.destinations ||
                  (Math.min(2, Math.max(1, Number(values.nights) || 1)) === 1
                    ? (values.destinations || []).slice(0, 5)
                    : (values.destinations || []).slice(0, 8)),
                hotels: values.hotels || [],
                selectedHotel: values.selectedHotel || null,
                optimizedRoute: values.optimizedRoute || null,
                errors: values.errors || []
              }
            : null
        };

        socket.emit("plan:state_sync", syncPayload);
        ack?.(syncPayload);
      } catch (err) {
        ack?.({ ok: false, message: err.message });
      }
    });

    // Start unified LangGraph planning workflow with real-time token & stage streaming
    socket.on("plan:start", async (payload = {}, ack) => {
      try {
        const validated = validatePlanningInputs({
          origin: payload.origin,
          destination: payload.destination,
          selectedCity: payload.selectedCity,
          departureDate: payload.departureDate,
          passengers: payload.passengers
        });

        const threadId = payload.threadId || payload.tripId || `plan_${crypto.randomUUID()}`;
        const planningSessionId = payload.planningSessionId || `session_${crypto.randomUUID()}`;

        socket.join(`thread:${threadId}`);
        socket.join(`session:${planningSessionId}`);

        ack?.({ ok: true, threadId, planningSessionId });

        const app = appOverride || getDestinationPlanningApp();
        await executePlanningStream({
          io,
          app,
          threadId,
          planningSessionId,
          tripId: payload.tripId || null,
          isResume: false,
          input: {
            threadId,
            planningSessionId,
            tripId: payload.tripId || null,
            origin: validated.origin,
            selectedCity: validated.selectedCity,
            departureDate: validated.departureDate,
            returnDate: payload.returnDate || null,
            passengers: validated.passengers,
            nights: Math.min(2, Math.max(1, Number(payload.nights || payload.durationDays || 1) || 1)),
            travelPreferences: {
              numberOfDestinations: Math.min(8, Math.max(5, Number(payload.travelPreferences?.numberOfDestinations || payload.numberOfDestinations || 8) || 8)),
              travelTheme: payload.travelPreferences?.travelTheme || payload.travelPreferences?.travelStyle || payload.travelTheme || "Heritage and Forts",
              budgetTier: payload.travelPreferences?.budgetTier || "mid-range"
            }
          }
        });
      } catch (err) {
        const errPayload = {
          threadId: payload.threadId || null,
          message: err.message || "Invalid planning inputs."
        };
        socket.emit("plan:error", errPayload);
        ack?.({ ok: false, message: errPayload.message });
      }
    });

    // Resume interrupted LangGraph session (Transport or Hotel selection) via Command({ resume })
    socket.on("plan:resume", async (payload = {}, ack) => {
      const { threadId, resumeValue, selectedTransport, selectedHotel, tripId = null } = payload;
      const resumePayload = resumeValue ?? selectedTransport ?? selectedHotel;

      if (!threadId) {
        const msg = "threadId is required to resume planning session.";
        socket.emit("plan:error", { message: msg });
        ack?.({ ok: false, message: msg });
        return;
      }
      if (!resumePayload || typeof resumePayload !== "object") {
        const msg = "A valid selection payload is required to resume planning session.";
        socket.emit("plan:error", { threadId, message: msg });
        ack?.({ ok: false, message: msg });
        return;
      }

      socket.join(`thread:${threadId}`);

      try {
        const app = appOverride || getDestinationPlanningApp();
        const snapshot = await app.getState({ configurable: { thread_id: threadId } });
        if (!snapshot || !snapshot.values || !snapshot.values.selectedCity) {
          const msg = `Your planning session expired or was not found. Please start a new plan.`;
          socket.emit("plan:error", { threadId, message: msg });
          ack?.({ ok: false, message: msg });
          return;
        }

        const planningSessionId = snapshot.values.planningSessionId || `session_${threadId}`;
        socket.join(`session:${planningSessionId}`);
        ack?.({ ok: true, threadId, planningSessionId });

        await executePlanningStream({
          io,
          app,
          threadId,
          planningSessionId,
          tripId: tripId || snapshot.values.tripId || null,
          isResume: true,
          input: new Command({ resume: resumePayload })
        });
      } catch (err) {
        socket.emit("plan:error", { threadId, message: err.message });
        ack?.({ ok: false, message: err.message });
      }
    });

    // Conversational ReAct agent streaming over Socket.IO
    socket.on("agent:chat", async (payload = {}, ack) => {
      const { message, tripId = null, threadId } = payload;
      if (!message || typeof message !== "string") {
        ack?.({ ok: false, message: "message is required." });
        return;
      }
      const activeThreadId = threadId || tripId || `chat_${crypto.randomUUID()}`;
      socket.join(`thread:${activeThreadId}`);
      ack?.({ ok: true, threadId: activeThreadId });

      await executeChatStream({
        io,
        message,
        tripId,
        threadId: activeThreadId
      });
    });

    socket.on("disconnect", (reason) => {
      console.log(`[SocketIO] Client disconnected (${socket.id}): ${reason}`);
    });
  });

  return io;
}

export function getSocketIO() {
  return ioInstance;
}
