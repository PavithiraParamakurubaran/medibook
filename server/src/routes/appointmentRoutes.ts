
import { Router, Response } from "express";
import mongoose from "mongoose";
import Appointment from "../models/Appointment";
import Doctor from "../models/Doctor";
import {
  authenticateToken,
  requireStaff,
  AuthenticatedRequest,
} from "../middleware/authMiddleware";
import { io } from "../index";

const router = Router();

// POST: Patient books an appointment
router.post(
  "/",
  authenticateToken,
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (req.user?.role !== "patient") {
        res.status(403).json({
          message: "Only patients can book appointments.",
        });
        return;
      }

      const { doctorId, appointmentDate, reason } = req.body;

      if (
        typeof doctorId !== "string" ||
        !mongoose.isValidObjectId(doctorId) ||
        typeof appointmentDate !== "string" ||
        typeof reason !== "string" ||
        !reason.trim() ||
        reason.trim().length > 500
      ) {
        res.status(400).json({
          message: "Please provide a valid doctor, appointment date, and reason.",
        });
        return;
      }

      const date = new Date(appointmentDate);

      if (Number.isNaN(date.getTime()) || date <= new Date()) {
        res.status(400).json({
          message: "Appointment date must be a valid future date and time.",
        });
        return;
      }

      const doctor = await Doctor.findById(doctorId);

      if (!doctor) {
        res.status(404).json({ message: "Doctor not found." });
        return;
      }

      if (doctor.availabilityStatus !== "available") {
        res.status(400).json({
          message: "This doctor is currently unavailable.",
        });
        return;
      }

      const appointment = await Appointment.create({
        patient: req.user.userId,
        doctor: doctor._id,
        appointmentDate: date,
        reason: reason.trim(),
        status: "pending",
      });

      const populatedAppointment = await Appointment.findById(
        appointment._id
      ).populate("doctor", "fullName specialty consultationFee");

      res.status(201).json({
        message: "Appointment booked successfully.",
        appointment: populatedAppointment,
      });
    } catch (error) {
      if (
        error instanceof mongoose.mongo.MongoServerError &&
        error.code === 11000
      ) {
        res.status(409).json({
          message:
            "This doctor already has an active appointment at that time.",
        });
        return;
      }

      console.error("Book appointment error:", error);
      res.status(500).json({
        message: "Unable to book appointment.",
      });
    }
  }
);

// GET: Patient views their own appointments
router.get(
  "/my",
  authenticateToken,
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (req.user?.role !== "patient") {
        res.status(403).json({
          message: "This endpoint is for patients only.",
        });
        return;
      }

      const appointments = await Appointment.find({
        patient: req.user.userId,
      })
        .populate("doctor", "fullName specialty consultationFee")
        .sort({ appointmentDate: 1 });

      res.status(200).json(appointments);
    } catch (error) {
      console.error("Fetch patient appointments error:", error);
      res.status(500).json({
        message: "Unable to fetch appointments.",
      });
    }
  }
);

// GET: Staff views all appointments
router.get(
  "/",
  authenticateToken,
  requireStaff,
  async (_req: AuthenticatedRequest, res: Response) => {
    try {
      const appointments = await Appointment.find()
        .populate("patient", "fullName email")
        .populate("doctor", "fullName specialty consultationFee")
        .sort({ appointmentDate: 1 });

      res.status(200).json(appointments);
    } catch (error) {
      console.error("Fetch all appointments error:", error);
      res.status(500).json({
        message: "Unable to fetch appointments.",
      });
    }
  }
);

// PATCH: Staff updates appointment status and broadcasts a real-time event
router.patch(
  "/:id/status",
  authenticateToken,
  requireStaff,
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (!mongoose.isValidObjectId(req.params.id)) {
        res.status(400).json({ message: "Invalid appointment ID." });
        return;
      }

      const { status } = req.body;
      const allowedStatuses = ["confirmed", "cancelled", "completed"];

      if (
        typeof status !== "string" ||
        !allowedStatuses.includes(status)
      ) {
        res.status(400).json({
          message: "Provide a valid appointment status.",
        });
        return;
      }

      const appointment = await Appointment.findByIdAndUpdate(
        req.params.id,
        { status },
        { new: true, runValidators: true }
      );

      if (!appointment) {
        res.status(404).json({ message: "Appointment not found." });
        return;
      }

      // Broadcast the status change to connected Socket.IO clients.
      // We will add authorized, user-specific delivery before production use.
      io.emit("appointment:statusUpdated", {
        appointmentId: appointment._id.toString(),
        status: appointment.status,
        appointmentDate: appointment.appointmentDate,
        message: `Appointment status changed to ${appointment.status}.`,
      });

      res.status(200).json({
        message: "Appointment status updated successfully.",
        appointment,
      });
    } catch (error) {
      console.error("Update appointment status error:", error);
      res.status(500).json({
        message: "Unable to update appointment status.",
      });
    }
  }
);

// PATCH: Patient cancels their own appointment
router.patch(
  "/:id/cancel",
  authenticateToken,
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (req.user?.role !== "patient") {
        res.status(403).json({
          message: "Only patients can cancel appointments through this endpoint.",
        });
        return;
      }

      if (!mongoose.isValidObjectId(req.params.id)) {
        res.status(400).json({ message: "Invalid appointment ID." });
        return;
      }

      const appointment = await Appointment.findOne({
        _id: req.params.id,
        patient: req.user.userId,
      });

      if (!appointment) {
        res.status(404).json({
          message: "Appointment not found for this patient.",
        });
        return;
      }

      if (
        appointment.status === "cancelled" ||
        appointment.status === "completed"
      ) {
        res.status(400).json({
          message: "This appointment can no longer be cancelled.",
        });
        return;
      }

      appointment.status = "cancelled";
      await appointment.save();

      // Broadcast cancellation to connected Socket.IO clients.
      // User-specific delivery will be added before production use.
      io.emit("appointment:statusUpdated", {
        appointmentId: appointment._id.toString(),
        status: appointment.status,
        appointmentDate: appointment.appointmentDate,
        message: "Appointment cancelled.",
      });

      res.status(200).json({
        message: "Appointment cancelled successfully.",
        appointment,
      });
    } catch (error) {
      console.error("Cancel appointment error:", error);
      res.status(500).json({
        message: "Unable to cancel appointment.",
      });
    }
  }
);

export default router;
