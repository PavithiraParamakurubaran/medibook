
import "dotenv/config";
import express from "express";
import cors from "cors";
import mongoose from "mongoose";

import authRoutes from "./routes/authRoutes";
import doctorRoutes from "./routes/doctorRoutes";
import appointmentRoutes from "./routes/appointmentRoutes";
import userRoutes from "./routes/userRoutes";

import {
  authenticateToken,
  requireStaff,
  AuthenticatedRequest,
} from "./middleware/authMiddleware";

const app = express();

app.use(cors());
app.use(express.json());

// API routes
app.use("/api/auth", authRoutes);
app.use("/api/doctors", doctorRoutes);
app.use("/api/appointments", appointmentRoutes);
app.use("/api/users", userRoutes);

// API health check
app.get("/api/health", (_req, res) => {
  res.status(200).json({
    status: "ok",
    message: "MediBook API is running",
    database:
      mongoose.connection.readyState === 1
        ? "connected"
        : "disconnected",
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

export default app;
