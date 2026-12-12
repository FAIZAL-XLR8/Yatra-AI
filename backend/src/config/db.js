import mongoose from "mongoose";
import { config } from "./env.js";

export async function connectDB() {
  try {
    const conn = await mongoose.connect(config.mongodbUri, {
      serverSelectionTimeoutMS: 4000,
    });
    console.log(`[MongoDB] Connected successfully: ${conn.connection.host}`);
  } catch (error) {
    console.error(`\n[MongoDB Warning] Could not connect to MongoDB at ${config.mongodbUri}: ${error.message}`);
    console.error(`[MongoDB Tip] To connect:`);
    console.error(`  1. For MongoDB Atlas (Free Cloud): Set MONGODB_URI=mongodb+srv://... in backend/.env`);
    console.error(`  2. For Local MongoDB: Start the service with 'net start MongoDB' or MongoDB Compass.`);
    console.error(`  The server will stay running, but database operations will wait for a connection.\n`);
    
    if (config.nodeEnv === "production") {
      process.exit(1);
    }
  }
}
