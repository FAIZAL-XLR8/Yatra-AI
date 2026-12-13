import { create } from "zustand";
import { api } from "../lib/api";

export const useChatStore = create((set, get) => ({
  messages: [], // [{ id, role: "user" | "agent", content, toolsUsed: [] }]
  isTyping: false,
  tripId: null,
  error: null,
  agentStatus: "ready", // ready, missing_api_key, checking

  checkStatus: async () => {
    try {
      const res = await api.getAgentStatus();
      set({ agentStatus: res.status });
    } catch {
      set({ agentStatus: "unknown" });
    }
  },

  setTripId: (id) => set({ tripId: id }),

  sendMessage: async (text) => {
    if (!text.trim()) return;

    const { messages, tripId } = get();

    // 1. Optimistically append user message
    const userMsg = { id: `user_${Date.now()}`, role: "user", content: text.trim() };
    set({
      messages: [...messages, userMsg],
      isTyping: true,
      error: null,
    });

    try {
      // 2. Call backend LangGraph ReAct agent with history and linked tripId
      const data = await api.chatWithAgent(text.trim(), messages, tripId);

      // 3. Append agent response with invoked tool executions
      const agentMsg = {
        id: `agent_${Date.now()}`,
        role: "agent",
        content: data.reply || "I have analyzed your request.",
        toolsUsed: Array.isArray(data.toolsUsed) ? data.toolsUsed : [],
      };

      set((state) => ({
        messages: [...state.messages, agentMsg],
        isTyping: false,
        tripId: data.tripId || state.tripId,
      }));
    } catch (err) {
      const errMsg = {
        id: `agent_err_${Date.now()}`,
        role: "agent",
        content: `Error communicating with AI agent: ${err.message || "Please check your network and backend GROQ_API_KEY."}`,
        toolsUsed: [],
      };
      set((state) => ({
        messages: [...state.messages, errMsg],
        isTyping: false,
        error: err.message,
      }));
    }
  },

  clearChat: () => set({ messages: [], tripId: null, error: null }),
}));
