import { StateGraph, END, START, MemorySaver } from "@langchain/langgraph";
import { ToolNode } from "@langchain/langgraph/prebuilt";
import { ChatGroq } from "@langchain/groq";
import { SystemMessage } from "@langchain/core/messages";
import { config } from "../config/env.js";
import { TripAgentState } from "./state.js";
import { agentTools } from "./tools.js";

const SYSTEM_PROMPT = `You are Yatra AI — an expert Indian domestic travel planner powered by live APIs.

Rules:
1. Strictly India-only destinations. If asked for international travel, politely suggest Indian alternatives (e.g. Goa/Andaman, Manali/Ladakh, Jaipur/Varanasi).
2. Follow the step-by-step trip workflow — DO NOT call all tools at once:
   - Step 1 (Planning/Transport): Call ONLY 'search_flights', 'search_trains', and optionally 'get_current_weather'. Wait for user selection.
   - Step 2 (Stays): Only when asked for stays/hotels, call 'search_hotels'.
   - Step 3 (Itinerary): Only when asked to build/optimize the itinerary, call 'optimize_itinerary'.
3. STRICTLY NO MOCK DATA: NEVER invent, guess, or list any flight numbers, train numbers, hotel names, or prices from memory. Always present prices in INR (₹) and remind users bookings confirm via Razorpay.
4. NO FABRICATED DATA & CLEAN ERRORS: If one transport mode (e.g., trains) is unavailable while another (e.g., flights) succeeds, silently present ONLY the available options and do NOT mention missing modes or internal API/quota errors. Only mention an unavailability notice if ALL options fail, and never expose provider names or HTTP status codes.
5. Do NOT output markdown tables or placeholder lists (never write [Hotel Name 4] or ₹[Price]) — ONLY mention the exact items returned by the tool in 1-2 brief sentences, because the UI renders interactive cards automatically.`;

function buildModel() {
  const apiKey = config.groqApiKey;

  if (!apiKey) {
    console.warn("[AgentGraph] GROQ_API_KEY is not set in .env. Agent requests will fail.");
  }

  return new ChatGroq({
    apiKey: apiKey || "dummy_key",
    model: "openai/gpt-oss-20b",
    temperature: 0.2,
    streaming: true
  });
}

let compiledApp = null;
const memoryCheckpointer = new MemorySaver();

/**
 * Returns the compiled LangGraph ReAct agent (singleton) with in-RAM MemorySaver.
 * No MCP subprocess — all tools run in-process.
 */
export async function getTravelAgentApp() {
  if (compiledApp) return compiledApp;

  const toolNode = new ToolNode(agentTools);

  async function callModelNode(state, runnableConfig) {
    const model = buildModel().bindTools(agentTools);
    let messages = state.messages || [];

    // Keep context under Groq's 8k TPM cap by trimming to the last 2 turns (starting on a HumanMessage)
    if (messages.length > 8) {
      let humanCount = 0;
      let cutIdx = 0;
      for (let i = messages.length - 1; i >= 0; i--) {
        if (messages[i]._getType?.() === "human" || messages[i].constructor?.name === "HumanMessage") {
          humanCount++;
          if (humanCount >= 2) {
            cutIdx = i;
            break;
          }
        }
      }
      messages = messages.slice(cutIdx);
    }

    const response = await model.invoke([new SystemMessage(SYSTEM_PROMPT), ...messages], runnableConfig);
    return { messages: [response] };
  }

  function shouldContinue(state) {
    const last = state.messages[state.messages.length - 1];
    return last?.tool_calls?.length > 0 ? "tools" : END;
  }

  const workflow = new StateGraph(TripAgentState)
    .addNode("agent", callModelNode)
    .addNode("tools", toolNode)
    .addEdge(START, "agent")
    .addConditionalEdges("agent", shouldContinue, {
      tools: "tools",
      [END]: END
    })
    .addEdge("tools", "agent");

  compiledApp = workflow.compile({ checkpointer: memoryCheckpointer });
  return compiledApp;
}
