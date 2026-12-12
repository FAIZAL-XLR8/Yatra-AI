import crypto from "crypto";
import { HumanMessage } from "@langchain/core/messages";
import { getTravelAgentApp } from "../agent/graph.js";
import { config } from "../config/env.js";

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

    // Collect any tool calls and their outputs that were executed in this turn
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
 * Health & Config check for the AI agent service.
 * @route GET /api/agent/status
 */
export async function getAgentStatus(req, res) {
  const isConfigured = Boolean(config.groqApiKey);
  res.status(200).json({
    status: isConfigured ? "ready" : "missing_api_key",
    model: "llama-3.3-70b-versatile (via Groq)",
    framework: "LangGraph.js",
    hasGroqKey: isConfigured
  });
}
