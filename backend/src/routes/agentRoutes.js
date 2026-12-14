import express from "express";
import {
  chatWithAgent,
  getAgentStatus,
  startDestinationPlan,
  resumeDestinationPlan,
  getDestinationPlanState
} from "../controllers/agentController.js";

const router = express.Router();

// GET /api/agent/status
router.get("/status", getAgentStatus);

// POST /api/agent/chat (existing conversational ReAct planner)
router.post("/chat", chatWithAgent);

// LangGraph HITL + Neo4j + OSRM Destination Planning Workflow
router.post("/plan/start", startDestinationPlan);
router.post("/plan/resume", resumeDestinationPlan);
router.get("/plan/:threadId", getDestinationPlanState);

export default router;
