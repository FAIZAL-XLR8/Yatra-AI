import http from "http";
import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import { config } from "./src/config/env.js";
import { connectDB } from "./src/config/db.js";
import authRoutes from "./src/routes/authRoutes.js";
import tripRoutes from "./src/routes/tripRoutes.js";
import agentRoutes from "./src/routes/agentRoutes.js";
import { initSocketIO } from "./src/realtime/socketManager.js";

const app = express();
const httpServer = http.createServer(app);

if (config.isProduction) {
  app.set("trust proxy", 1);
}

// Core Middleware
app.use(cors({
  origin: config.corsOrigin,
  credentials: true // Allows cookies to travel between frontend & backend
}));
app.use(express.json()); // Parses incoming JSON in req.body
app.use(cookieParser()); // Parses incoming cookies in req.cookies

// Mount API Routes
app.use("/api/auth", authRoutes);
app.use("/api/trips", tripRoutes);
app.use("/api/trip", tripRoutes);
app.use("/api/agent", agentRoutes);

// Health check endpoint
app.get("/api/health", (req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

// Initialize Socket.IO real-time streaming server
initSocketIO(httpServer);

// Connect to Database
connectDB();

httpServer.listen(config.port, () => {
  console.log(`[Server] Running in ${config.nodeEnv} mode on port ${config.port} (HTTP + Socket.IO)`);
});
