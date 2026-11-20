
import "dotenv/config";
import mongoose from "mongoose";
import { createServer } from "node:http";

import app from "./app";
import { initializeSocket } from "./socket";

const PORT = Number(process.env.PORT) || 5000;
const MONGODB_URI = process.env.MONGODB_URI;

const httpServer = createServer(app);

// Initialise authenticated Socket.IO service
initializeSocket(httpServer);

async function startServer(): Promise<void> {
  if (!MONGODB_URI) {
    console.error("MONGODB_URI is missing. Check server/.env.");
    process.exit(1);
  }

  try {
    await mongoose.connect(MONGODB_URI);

    console.log("Connected to MongoDB: medibook");

    httpServer.listen(PORT, () => {
      console.log(`MediBook API running at http://localhost:${PORT}`);
      console.log("Authenticated Socket.IO service is ready.");
    });
  } catch (error) {
    console.error("Failed to connect to MongoDB:", error);
    process.exit(1);
  }
}

void startServer();
