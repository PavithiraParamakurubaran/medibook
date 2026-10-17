
import { Router, Request, Response } from "express";
import Doctor from "../models/Doctor";
import {
  authenticateToken,
  requireStaff,
  AuthenticatedRequest,
} from "../middleware/authMiddleware";

const router = Router();

// GET: View all doctor profiles
router.get("/", async (_req: Request, res: Response) => {
  try {
    const doctors = await Doctor.find().sort({ fullName: 1 });
    res.status(200).json(doctors);
  } catch (error) {
    console.error("Fetch doctors error:", error);
    res.status(500).json({ message: "Unable to fetch doctors." });
  }
});

// GET: View one doctor profile
router.get("/:id", async (req: Request, res: Response) => {
  try {
    const doctor = await Doctor.findById(req.params.id);

    if (!doctor) {
      res.status(404).json({ message: "Doctor not found." });
      return;
    }

    res.status(200).json(doctor);
  } catch (error) {
    console.error("Fetch doctor error:", error);
    res.status(400).json({ message: "Invalid doctor ID." });
  }
});

// POST: Create a doctor profile (staff only)
router.post(
  "/",
  authenticateToken,
  requireStaff,
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const {
        fullName,
        specialty,
        email,
        consultationFee,
        availabilityStatus,
      } = req.body;

      if (
        typeof fullName !== "string" ||
        !fullName.trim() ||
        typeof specialty !== "string" ||
        !specialty.trim() ||
        typeof email !== "string" ||
        !email.trim() ||
        typeof consultationFee !== "number" ||
        !Number.isFinite(consultationFee) ||
        consultationFee < 0 ||
        (availabilityStatus !== undefined &&
          !["available", "unavailable"].includes(availabilityStatus))
      ) {
        res.status(400).json({
          message: "Please provide valid doctor details.",
        });
        return;
      }

      const doctor = await Doctor.create({
        fullName: fullName.trim(),
        specialty: specialty.trim(),
        email: email.trim().toLowerCase(),
        consultationFee,
        availabilityStatus: availabilityStatus ?? "available",
      });

      res.status(201).json({
        message: "Doctor profile created successfully.",
        doctor,
      });
    } catch (error) {
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === 11000
      ) {
        res.status(409).json({
          message: "A doctor with this email already exists.",
        });
        return;
      }

      console.error("Create doctor error:", error);
      res.status(400).json({
        message: "Unable to create doctor profile.",
      });
    }
  }
);

// PUT: Update a doctor profile (staff only)
router.put(
  "/:id",
  authenticateToken,
  requireStaff,
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const allowedFields = [
        "fullName",
        "specialty",
        "email",
        "consultationFee",
        "availabilityStatus",
      ];

      const updates: Record<string, unknown> = {};

      for (const field of allowedFields) {
        if (req.body[field] !== undefined) {
          updates[field] = req.body[field];
        }
      }

      if (Object.keys(updates).length === 0) {
        res.status(400).json({
          message: "Provide at least one field to update.",
        });
        return;
      }

      if (updates.email !== undefined && typeof updates.email === "string") {
        updates.email = updates.email.trim().toLowerCase();
      }

      const doctor = await Doctor.findByIdAndUpdate(
        req.params.id,
        updates,
        { new: true, runValidators: true }
      );

      if (!doctor) {
        res.status(404).json({ message: "Doctor not found." });
        return;
      }

      res.status(200).json({
        message: "Doctor profile updated successfully.",
        doctor,
      });
    } catch (error) {
      console.error("Update doctor error:", error);
      res.status(400).json({
        message: "Unable to update doctor profile.",
      });
    }
  }
);

// DELETE: Delete a doctor profile (staff only)
router.delete(
  "/:id",
  authenticateToken,
  requireStaff,
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const doctor = await Doctor.findByIdAndDelete(req.params.id);

      if (!doctor) {
        res.status(404).json({ message: "Doctor not found." });
        return;
      }

      res.status(200).json({
        message: "Doctor profile deleted successfully.",
      });
    } catch (error) {
      console.error("Delete doctor error:", error);
      res.status(400).json({
        message: "Unable to delete doctor profile.",
      });
    }
  }
);

export default router;
