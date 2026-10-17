
import "dotenv/config";
import express from "express";
import cors from "cors";
import mongoose from "mongoose";
import { createServer } from "node:http";
import { Server } from "socket.io";

import authRoutes from "./routes/authRoutes";
import doctorRoutes from "./routes/doctorRoutes";
import appointmentRoutes from "./routes/appointmentRoutes";

import {
  authenticateToken,
  requireStaff,
  AuthenticatedRequest,
} from "./middleware/authMiddleware";

const app = express();
const httpServer = createServer(app);

const PORT = Number(process.env.PORT) || 5000;
const MONGODB_URI = process.env.MONGODB_URI;

const io = new Server(httpServer, {
  cors: {
    origin: "http://localhost:5173",
    methods: ["GET", "POST"],
  },
});

app.use(cors());
app.use(express.json());

// API routes
app.use("/api/auth", authRoutes);
app.use("/api/doctors", doctorRoutes);
app.use("/api/appointments", appointmentRoutes);

// API health check
app.get("/api/health", (_req, res) => {
  res.status(200).json({
    status: "ok",
    message: "MediBook API is running",
    database:
      mongoose.connection.readyState === 1 ? "connected" : "disconnected",
    connectedClients: io.engine.clientsCount,
  });
});

// Protected endpoint: any authenticated user
app.get(
  "/api/protected",
  authenticateToken,
  (req: AuthenticatedRequest, res) => {
    res.status(200).json({
      message: "You accessed a protected endpoint successfully.",
      user: req.user,
    });
  }
);

// Protected endpoint: staff only
app.get(
  "/api/staff/test",
  authenticateToken,
  requireStaff,
  (_req, res) => {
    res.status(200).json({
      message: "Staff access verified successfully.",
    });
  }
);

// Socket.IO connection handling
io.on("connection", (socket) => {
  console.log(`Socket client connected: ${socket.id}`);

  socket.emit("connection:ready", {
    message: "Connected to MediBook real-time service.",
  });

  socket.on("disconnect", () => {
    console.log(`Socket client disconnected: ${socket.id}`);
  });
});

// Export io for use by other backend modules
export { io };

// Connect to MongoDB before accepting requests
async function startServer(): Promise<void> {
  if (!MONGODB_URI) {
    console.error("MONGODB_URI is missing. Check your server/.env file.");
    process.exit(1);
  }

  try {
    await mongoose.connect(MONGODB_URI);
    console.log("Connected to MongoDB: medibook");

    httpServer.listen(PORT, () => {
      console.log(`MediBook API running at http://localhost:${PORT}`);
      console.log("Socket.IO real-time service is ready.");
    });
  } catch (error) {
    console.error("Failed to connect to MongoDB:", error);
    process.exit(1);
  }
}

startServer();
