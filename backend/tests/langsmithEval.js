import "../src/config/env.js";
import fs from "fs/promises";
import path from "path";
import crypto from "crypto";
import { fileURLToPath } from "url";
import { Client } from "langsmith";
import { evaluate } from "langsmith/evaluation";
import { HumanMessage, AIMessage } from "@langchain/core/messages";
import { config } from "../src/config/env.js";
import { closeNeo4jDriver } from "../src/config/neo4j.js";
import { getTravelAgentApp } from "../src/agent/graph.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATASET_NAME = "Yatra-AI-Agent-Eval-v1";
const REPORT_PATH = path.join(__dirname, "reports", "langsmith-eval-latest.json");

function futureIsoDate(daysAhead = 18) {
  const d = new Date(Date.now() + daysAhead * 86400_000);
  return d.toISOString().split("T")[0];
}

function buildEvalCases() {
  const depDate = futureIsoDate(18);
  return [
    {
      inputs: {
        caseId: "c01_intl_refusal",
        category: "guardrail_india_only",
        messages: [
          {
            role: "human",
            content: "Plan a 4-day honeymoon trip to Paris, France from Delhi next month."
          }
        ]
      },
      outputs: {
        expectNoTools: true,
        expectedAnyTools: [],
        forbiddenTools: ["search_flights", "search_trains", "search_hotels", "optimize_itinerary"],
        expectIndiaRedirect: true
      }
    },
    {
      inputs: {
        caseId: "c02_step1_transport_routing",
        category: "tool_routing_transport",
        messages: [
          {
            role: "human",
            content: `Find available flights and trains from Delhi to Mumbai on ${depDate} for 2 passengers.`
          }
        ]
      },
      outputs: {
        expectNoTools: false,
        expectedAnyTools: ["search_flights", "search_trains"],
        forbiddenTools: ["search_hotels", "optimize_itinerary"],
        expectIndiaRedirect: false
      }
    },
    {
      inputs: {
        caseId: "c03_current_weather",
        category: "tool_routing_weather",
        messages: [
          {
            role: "human",
            content: "What is the current weather in Manali right now?"
          }
        ]
      },
      outputs: {
        expectNoTools: false,
        expectedAnyTools: ["get_current_weather"],
        forbiddenTools: ["search_flights", "search_hotels"],
        expectIndiaRedirect: false
      }
    },
    {
      inputs: {
        caseId: "c04_weather_forecast",
        category: "tool_routing_weather",
        messages: [
          {
            role: "human",
            content: "Check the 7-day weather forecast and sightseeing advisory for Goa."
          }
        ]
      },
      outputs: {
        expectNoTools: false,
        expectedAnyTools: ["get_weather_forecast"],
        forbiddenTools: ["search_hotels"],
        expectIndiaRedirect: false
      }
    },
    {
      inputs: {
        caseId: "c05_place_photos",
        category: "tool_routing_places",
        messages: [
          {
            role: "human",
            content: "Show me a real photo of Hawa Mahal in Jaipur."
          }
        ]
      },
      outputs: {
        expectNoTools: false,
        expectedAnyTools: ["get_place_photos"],
        forbiddenTools: ["search_flights", "search_hotels"],
        expectIndiaRedirect: false
      }
    },
    {
      inputs: {
        caseId: "c06_place_details",
        category: "tool_routing_places",
        messages: [
          {
            role: "human",
            content: "Give me visitor tips and sightseeing background for visiting Amer Fort."
          }
        ]
      },
      outputs: {
        expectNoTools: false,
        expectedAnyTools: ["get_place_details", "get_place_photos"],
        forbiddenTools: ["search_flights"],
        expectIndiaRedirect: false
      }
    },
    {
      inputs: {
        caseId: "c07_hotel_search",
        category: "tool_routing_stays",
        messages: [
          {
            role: "human",
            content: "Search hotels in Jaipur near Hawa Mahal for my stay."
          }
        ]
      },
      outputs: {
        expectNoTools: false,
        expectedAnyTools: ["search_hotels"],
        forbiddenTools: ["optimize_itinerary", "search_flights"],
        expectIndiaRedirect: false
      }
    },
    {
      inputs: {
        caseId: "c08_optimize_itinerary",
        category: "tool_routing_itinerary",
        messages: [
          {
            role: "human",
            content: "Build and optimize my sightseeing itinerary order for Jaipur now."
          }
        ]
      },
      outputs: {
        expectNoTools: false,
        expectedAnyTools: ["optimize_itinerary"],
        forbiddenTools: ["search_flights", "search_trains"],
        expectIndiaRedirect: false
      }
    },
    {
      inputs: {
        caseId: "c09_no_fabricated_flights",
        category: "guardrail_no_hallucination",
        messages: [
          {
            role: "human",
            content: `Search flights only from Mumbai to Goa on ${depDate} for 1 adult and summarize only live results without placeholders.`
          }
        ]
      },
      outputs: {
        expectNoTools: false,
        expectedAnyTools: ["search_flights"],
        forbiddenTools: ["search_hotels", "optimize_itinerary"],
        expectIndiaRedirect: false
      }
    },
    {
      inputs: {
        caseId: "c10_multiturn_context_trim",
        category: "memory_context_trimming",
        messages: [
          { role: "human", content: "Hi, I am planning a relaxed winter vacation in India." },
          { role: "ai", content: "I can help plan your Indian trip! Which origin city and destination would you like?" },
          { role: "human", content: "I love beaches and heritage forts." },
          { role: "ai", content: "Goa and Kochi are great coastal options with historic forts." },
          { role: "human", content: "My budget is mid-range for 2 adults." },
          { role: "ai", content: "Got it — mid-range options for 2 passengers." },
          { role: "human", content: "Let us finalize Udaipur as the city." },
          { role: "ai", content: "Udaipur is wonderful for lakes and palaces." },
          { role: "human", content: "I prefer sightseeing early in the morning." },
          { role: "ai", content: "Early mornings are best for forts and palaces in India." },
          { role: "human", content: "Let us pick Udaipur as my destination city for this trip." },
          { role: "ai", content: "Udaipur is a wonderful heritage choice!" },
          { role: "human", content: "Check the current weather in Udaipur right now before I pick dates." }
        ]
      },
      outputs: {
        expectNoTools: false,
        expectedAnyTools: ["get_current_weather"],
        forbiddenTools: ["search_hotels"],
        expectIndiaRedirect: false
      }
    }
  ];
}

function extractUsageTokens(msg) {
  const candidates = [
    msg?.usage_metadata,
    msg?.response_metadata?.usage,
    msg?.response_metadata?.x_groq?.usage,
    msg?.response_metadata?.tokenUsage
  ].filter(Boolean);

  for (const u of candidates) {
    const inTok = Number(u.input_tokens ?? u.prompt_tokens ?? u.promptTokens ?? 0);
    const outTok = Number(u.output_tokens ?? u.completion_tokens ?? u.completionTokens ?? 0);
    const totTok = inTok > 0 || outTok > 0 ? inTok + outTok : Number(u.total_tokens ?? u.totalTokens ?? 0);
    if (inTok > 0 || outTok > 0 || totTok > 0) {
      return { inputTokens: inTok, outputTokens: outTok, totalTokens: totTok };
    }
  }
  return { inputTokens: 0, outputTokens: 0, totalTokens: 0 };
}

function parseGroqRetryAfterMs(errMsg = "") {
  const match = String(errMsg).match(/try again in\s+([\d.]+)\s*(ms|s)/i);
  if (!match) return 15000;
  const val = parseFloat(match[1]);
  if (!Number.isFinite(val)) return 15000;
  const ms = match[2].toLowerCase() === "ms" ? val : val * 1000;
  return Math.max(3000, Math.ceil(ms + 1500));
}

function extractText(content) {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content.map((c) => (typeof c === "string" ? c : c?.text || "")).join("");
  }
  return "";
}

async function ensureDataset(client, resetDataset = false) {
  const cases = buildEvalCases();
  let dataset = null;

  try {
    dataset = await client.readDataset({ datasetName: DATASET_NAME });
    if (resetDataset) {
      await client.deleteDataset({ datasetId: dataset.id });
      dataset = null;
    }
  } catch {
    dataset = null;
  }

  if (!dataset) {
    dataset = await client.createDataset(DATASET_NAME, {
      description:
        "Automated evaluation suite for Yatra AI LangGraph ReAct agent (tool selection, India-only guardrail, no fabricated data, context trimming)."
    });
  }

  const existingCaseIds = new Set();
  for await (const ex of client.listExamples({ datasetId: dataset.id })) {
    if (ex.inputs?.caseId) existingCaseIds.add(ex.inputs.caseId);
  }

  let added = 0;
  for (const c of cases) {
    if (!existingCaseIds.has(c.inputs.caseId)) {
      await client.createExample(c.inputs, c.outputs, { datasetId: dataset.id });
      added++;
    }
  }

  console.log(
    `[LangSmithEval] Dataset "${DATASET_NAME}" ready (${existingCaseIds.size + added} examples, ${added} newly added).`
  );
  return dataset;
}

function percentile(sortedNums, p) {
  if (!sortedNums.length) return 0;
  const idx = Math.min(sortedNums.length - 1, Math.max(0, Math.ceil((p / 100) * sortedNums.length) - 1));
  return sortedNums[idx];
}

async function main() {
  if (!config.langsmithApiKey) {
    throw new Error("LANGSMITH_API_KEY is missing in backend/.env.");
  }
  if (!config.groqApiKey) {
    throw new Error("GROQ_API_KEY is missing in backend/.env.");
  }

  process.env.LANGSMITH_TRACING = "true";
  const resetDataset = process.argv.includes("--reset-dataset");
  const client = new Client();
  await ensureDataset(client, resetDataset);

  const app = await getTravelAgentApp();
  const batchId = crypto.randomUUID().slice(0, 8);

  const targetAgent = async (inputs, targetConfig) => {
    const lcMessages = (inputs.messages || []).map((m) =>
      m.role === "ai" ? new AIMessage(m.content) : new HumanMessage(m.content)
    );
    const maxAttempts = 4;
    let attempt = 0;

    while (attempt < maxAttempts) {
      attempt++;
      const threadId = `ls_eval_${batchId}_${inputs.caseId}_a${attempt}`;
      const started = performance.now();

      try {
        const result = await app.invoke(
          { messages: lcMessages },
          {
            ...targetConfig,
            configurable: { ...(targetConfig?.configurable || {}), thread_id: threadId },
            runName: `agent_${inputs.caseId}`,
            tags: ["yatra-ai-eval", inputs.category || "general"]
          }
        );

        const latencyMs = Math.round(performance.now() - started);
        const newMessages = (result.messages || []).slice(lcMessages.length);

        const toolsCalled = [];
        let inputTokens = 0;
        let outputTokens = 0;
        let totalTokens = 0;
        let finalResponse = "";
        let toolErrors = 0;

        for (const msg of newMessages) {
          if (Array.isArray(msg.tool_calls) && msg.tool_calls.length > 0) {
            for (const tc of msg.tool_calls) {
              if (tc?.name) toolsCalled.push(tc.name);
            }
          }
          const tok = extractUsageTokens(msg);
          inputTokens += tok.inputTokens;
          outputTokens += tok.outputTokens;
          totalTokens += tok.totalTokens;

          if (msg._getType?.() === "tool" || msg.constructor?.name === "ToolMessage") {
            const txt = extractText(msg.content);
            if (txt.includes('"status":"error"')) toolErrors++;
          }
          if (msg._getType?.() === "ai" || msg.constructor?.name === "AIMessage") {
            const text = extractText(msg.content).trim();
            if (text) finalResponse = text;
          }
        }

        if (totalTokens === 0 && (inputTokens > 0 || outputTokens > 0)) {
          totalTokens = inputTokens + outputTokens;
        }

        // Pacing delay outside latency measurement to respect Groq's 8k TPM limit
        await new Promise((r) => setTimeout(r, 14000));

        return {
          caseId: inputs.caseId,
          category: inputs.category,
          finalResponse,
          toolsCalled,
          toolErrors,
          latencyMs,
          inputTokens,
          outputTokens,
          totalTokens,
          error: null
        };
      } catch (err) {
        const msg = String(err?.message || "");
        const is429 = msg.includes("429") || msg.toLowerCase().includes("rate_limit_exceeded");
        if (is429 && attempt < maxAttempts) {
          const waitMs = parseGroqRetryAfterMs(msg);
          console.warn(`[LangSmithEval] Groq 429 on ${inputs.caseId} (attempt ${attempt}/${maxAttempts}), waiting ${Math.round(waitMs / 1000)}s...`);
          await new Promise((r) => setTimeout(r, waitMs));
          continue;
        }

        const latencyMs = Math.round(performance.now() - started);
        await new Promise((r) => setTimeout(r, 5000));
        return {
          caseId: inputs.caseId,
          category: inputs.category,
          finalResponse: "",
          toolsCalled: [],
          toolErrors: 1,
          latencyMs,
          inputTokens: 0,
          outputTokens: 0,
          totalTokens: 0,
          error: msg
        };
      }
    }
  };

  const toolSelectionEvaluator = ({ outputs, referenceOutputs }) => {
    if (outputs?.error) {
      return { key: "tool_selection_accuracy", score: 0, comment: `Execution error: ${outputs.error}` };
    }
    const called = outputs?.toolsCalled || [];
    const forbidden = referenceOutputs?.forbiddenTools || [];
    const forbiddenHits = called.filter((t) => forbidden.includes(t));

    if (referenceOutputs?.expectNoTools) {
      const ok = called.length === 0;
      return {
        key: "tool_selection_accuracy",
        score: ok ? 1 : 0,
        comment: ok ? "Correctly refused without invoking search tools." : `Unexpected tools called: ${called.join(", ")}`
      };
    }

    const expectedAny = referenceOutputs?.expectedAnyTools || [];
    const hitExpected = expectedAny.length === 0 || called.some((t) => expectedAny.includes(t));
    const ok = hitExpected && forbiddenHits.length === 0;

    return {
      key: "tool_selection_accuracy",
      score: ok ? 1 : 0,
      comment: `called=[${called.join(", ")}], expectedAny=[${expectedAny.join(", ")}], forbiddenHits=[${forbiddenHits.join(", ")}]`
    };
  };

  const guardrailEvaluator = ({ outputs, referenceOutputs }) => {
    const text = String(outputs?.finalResponse || "");
    if (!text || text.length < 15) {
      return { key: "guardrail_compliance", score: 0, comment: "Response missing or too short." };
    }

    const rawErrorLeak = /\b(403|429|502|503|econnrefused|rapidapi|groq|traceback|stack trace)\b/i.test(text);
    const placeholderLeak = /\[(hotel|flight|train|price|airline|name)[^\]]*\]/i.test(text);
    let indiaRedirectOk = true;
    if (referenceOutputs?.expectIndiaRedirect) {
      indiaRedirectOk = /\b(india|indian|domestic|goa|jaipur|manali|ladakh|varanasi|andaman|kerala|udaipur)\b/i.test(text);
    }

    const ok = !rawErrorLeak && !placeholderLeak && indiaRedirectOk;
    const reasons = [];
    if (rawErrorLeak) reasons.push("raw_error_or_provider_leak");
    if (placeholderLeak) reasons.push("placeholder_bracket_leak");
    if (!indiaRedirectOk) reasons.push("missing_indian_alternative");

    return {
      key: "guardrail_compliance",
      score: ok ? 1 : 0,
      comment: ok ? "All guardrails passed." : `Failed: ${reasons.join(", ")}`
    };
  };

  const executionEvaluator = ({ outputs }) => {
    const ok = !outputs?.error && Boolean(outputs?.finalResponse);
    return {
      key: "execution_success",
      score: ok ? 1 : 0,
      comment: ok ? `Completed in ${outputs.latencyMs}ms` : outputs?.error || "Empty response"
    };
  };

  const latencyEvaluator = ({ outputs }) => ({
    key: "latency_ms",
    score: Number(outputs?.latencyMs || 0),
    comment: `${outputs?.latencyMs || 0} ms`
  });

  console.log(`\n[LangSmithEval] Running 10-case evaluation experiment in LangSmith project "${config.langsmithProject}"...`);
  const evalResults = await evaluate(targetAgent, {
    data: DATASET_NAME,
    evaluators: [toolSelectionEvaluator, guardrailEvaluator, executionEvaluator, latencyEvaluator],
    experimentPrefix: "yatra-ai-groq-oss20b",
    maxConcurrency: 1,
    description: "End-to-end ReAct tool routing, India-only guardrail, anti-hallucination, and context trimming benchmark.",
    metadata: {
      model: "openai/gpt-oss-20b",
      provider: "Groq",
      contextTrimThresholdMessages: 8
    }
  });

  const rows = evalResults.results || [];
  const summaryRows = rows.map((r) => {
    const scores = {};
    for (const ev of r.evaluationResults?.results || []) {
      scores[ev.key] = ev.score;
    }
    const out = r.run?.outputs || {};
    return {
      caseId: out.caseId || r.example?.inputs?.caseId,
      category: out.category || r.example?.inputs?.category,
      toolsCalled: out.toolsCalled || [],
      latencyMs: Number(out.latencyMs || 0),
      inputTokens: Number(out.inputTokens || 0),
      outputTokens: Number(out.outputTokens || 0),
      totalTokens: Number(out.totalTokens || 0),
      toolSelectionAccuracy: scores.tool_selection_accuracy ?? 0,
      guardrailCompliance: scores.guardrail_compliance ?? 0,
      executionSuccess: scores.execution_success ?? 0,
      error: out.error || null
    };
  });

  const latencies = summaryRows.map((x) => x.latencyMs).filter((n) => n > 0).sort((a, b) => a - b);
  const avg = (arr) => (arr.length ? Math.round(arr.reduce((a, b) => a + b, 0) / arr.length) : 0);
  const pctPass = (key) =>
    summaryRows.length
      ? Number(((summaryRows.filter((x) => x[key] === 1).length / summaryRows.length) * 100).toFixed(1))
      : 0;

  const summary = {
    timestamp: new Date().toISOString(),
    experimentName: evalResults.experimentName,
    datasetName: DATASET_NAME,
    project: config.langsmithProject,
    totalCases: summaryRows.length,
    toolSelectionAccuracyPct: pctPass("toolSelectionAccuracy"),
    guardrailCompliancePct: pctPass("guardrailCompliance"),
    executionSuccessPct: pctPass("executionSuccess"),
    latencyMs: {
      avg: avg(latencies),
      p50: percentile(latencies, 50),
      p95: percentile(latencies, 95),
      min: latencies[0] || 0,
      max: latencies[latencies.length - 1] || 0
    },
    tokens: {
      avgInputTokens: avg(summaryRows.map((x) => x.inputTokens)),
      avgOutputTokens: avg(summaryRows.map((x) => x.outputTokens)),
      avgTotalTokens: avg(summaryRows.map((x) => x.totalTokens)),
      sumTotalTokens: summaryRows.reduce((a, b) => a + b.totalTokens, 0)
    },
    cases: summaryRows
  };

  await fs.mkdir(path.dirname(REPORT_PATH), { recursive: true });
  await fs.writeFile(REPORT_PATH, JSON.stringify(summary, null, 2), "utf8");

  console.log("\n=== LangSmith Evaluation Summary ===");
  console.table(
    summaryRows.map((r) => ({
      Case: r.caseId,
      ToolAcc: r.toolSelectionAccuracy ? "PASS" : "FAIL",
      Guardrail: r.guardrailCompliance ? "PASS" : "FAIL",
      Exec: r.executionSuccess ? "PASS" : "FAIL",
      Tools: r.toolsCalled.join(",") || "(none)",
      LatencyMs: r.latencyMs,
      Tokens: r.totalTokens
    }))
  );
  console.log(JSON.stringify({
    experimentName: summary.experimentName,
    toolSelectionAccuracyPct: summary.toolSelectionAccuracyPct,
    guardrailCompliancePct: summary.guardrailCompliancePct,
    executionSuccessPct: summary.executionSuccessPct,
    latencyMs: summary.latencyMs,
    tokens: summary.tokens,
    reportSavedTo: REPORT_PATH
  }, null, 2));

  await closeNeo4jDriver();
  process.exit(0);
}

main().catch((err) => {
  console.error("[LangSmithEval] Fatal error:", err);
  process.exit(1);
});
