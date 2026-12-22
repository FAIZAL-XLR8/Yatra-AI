import dotenv from "dotenv";

dotenv.config();

const nodeEnv = process.env.NODE_ENV || "development";
const isProduction = nodeEnv === "production";

function parseOrigins(rawOrigins) {
  return String(rawOrigins || "")
    .split(",")
    .map((o) => o.trim().replace(/\/+$/, ""))
    .filter(Boolean);
}

const rawClientOrigin =
  process.env.CLIENT_ORIGIN ||
  process.env.FRONTEND_URL ||
  (isProduction ? "" : "http://localhost:5173");

const clientOrigins = parseOrigins(rawClientOrigin);

if (isProduction && clientOrigins.length === 0) {
  console.warn("[Config] CLIENT_ORIGIN is not set in production; cross-origin browser requests may be blocked.");
}
if (isProduction && !process.env.JWT_SECRET) {
  console.error("[Config] JWT_SECRET is not set in production! Authentication will fail until configured.");
}

export const config = {
  port: Number(process.env.PORT || 5000),
  nodeEnv,
  isProduction,
  clientOrigin: clientOrigins[0] || "",
  clientOrigins,
  corsOrigin: (origin, callback) => {
    // Allow non-browser / same-origin requests without an Origin header
    if (!origin) return callback(null, true);
    const normalized = origin.trim().replace(/\/+$/, "");
    if (clientOrigins.includes("*") || clientOrigins.includes(normalized)) {
      return callback(null, true);
    }
    return callback(new Error(`CORS origin "${origin}" is not allowed by CLIENT_ORIGIN.`));
  },
  cookieSecure: process.env.COOKIE_SECURE
    ? process.env.COOKIE_SECURE === "true"
    : isProduction,
  cookieSameSite: process.env.COOKIE_SAME_SITE || (isProduction ? "none" : "lax"),
  jwtSecret: process.env.JWT_SECRET || (isProduction ? "" : "dev_jwt_secret_key_123"),
  mongodbUri: process.env.MONGODB_URI || (isProduction ? "" : "mongodb://127.0.0.1:27017/yatra_ai"),
  rapidApiKey: process.env.RAPID_API_KEY || process.env.RAPIDAPI_KEY || "",
  neo4jUri: process.env.NEO4J_URI || (isProduction ? "" : "bolt://localhost:7687"),
  neo4jUser: process.env.NEO4J_USER || process.env.NEO4J_USERNAME || "neo4j",
  neo4jPassword: process.env.NEO4J_PASSWORD || "",
  razorpayKeyId: process.env.RAZORPAY_KEY_ID || "",
  razorpayKeySecret: process.env.RAZORPAY_KEY_SECRET || "",
  groqApiKey: process.env.GROQ_API_KEY || "",
  liteApiKey: process.env.LITEAPI_KEY || "",
  openTripMapApiKey: process.env.OPENTRIPMAP_API_KEY || process.env.OPENSTREETMAP_API_KEY || "",
  langsmithTracing: process.env.LANGSMITH_TRACING === "true",
  langsmithApiKey: process.env.LANGSMITH_API_KEY || "",
  langsmithEndpoint: process.env.LANGSMITH_ENDPOINT || "https://api.smith.langchain.com",
  langsmithProject: process.env.LANGSMITH_PROJECT || "yatra-ai"
};
