
import { Router, Request, Response } from "express";
import mongoose from "mongoose";
import Doctor from "../models/Doctor";
import User from "../models/User";
import {
  authenticateToken,
  requireStaff,
  AuthenticatedRequest,
} from "../middleware/authMiddleware";

const router = Router();

const isValidTime = (value: unknown): value is string =>
  typeof value === "string" &&
  /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);

const isValidDateKey = (value: unknown): value is string => {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value)
  ) {
    return false;
  }

  const date = new Date(`${value}T12:00:00+08:00`);

  return (
    !Number.isNaN(date.getTime()) &&
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kuala_Lumpur",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(date) === value
  );
};

const isValidSchedule = (schedule: unknown): boolean => {
  if (!Array.isArray(schedule)) return false;

  const seenDays = new Set<number>();

  return schedule.every((item) => {
    if (!item || typeof item !== "object") return false;

    const day = item.dayOfWeek;

    const valid =
      Number.isInteger(day) &&
      day >= 0 &&
      day <= 6 &&
      isValidTime(item.startTime) &&
      isValidTime(item.endTime) &&
      item.startTime < item.endTime &&
      !seenDays.has(day);

    if (valid) seenDays.add(day);

    return valid;
  });
};

// Resolve the Doctor profile linked to the authenticated Staff account.
const getOwnDoctorProfile = async (userId: string) => {
  const user = await User.findById(userId).select("doctorProfile role");

  if (!user || user.role !== "staff" || !user.doctorProfile) {
    return null;
  }

  return Doctor.findById(user.doctorProfile);
};

// GET: View all doctor profiles (public)
router.get("/", async (_req: Request, res: Response) => {
  try {
    const doctors = await Doctor.find().sort({ fullName: 1 });

    res.status(200).json(doctors);
  } catch (error) {
    console.error("Fetch doctors error:", error);

    res.status(500).json({
      message: "Unable to fetch doctors.",
    });
  }
});

// GET: View one doctor profile (public)
router.get("/:id", async (req: Request, res: Response) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      res.status(400).json({ message: "Invalid doctor ID." });
      return;
    }

    const doctor = await Doctor.findById(req.params.id);

    if (!doctor) {
      res.status(404).json({ message: "Doctor not found." });
      return;
    }

    res.status(200).json(doctor);
  } catch (error) {
    console.error("Fetch doctor error:", error);

    res.status(500).json({
      message: "Unable to fetch doctor.",
    });
  }
});

// GET: View the authenticated doctor's own profile
router.get(
  "/me/profile",
  authenticateToken,
  requireStaff,
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const doctor = await getOwnDoctorProfile(req.user!.userId);

      if (!doctor) {
        res.status(404).json({
          message: "No doctor profile is linked to this account.",
        });
        return;
      }

      res.status(200).json(doctor);
    } catch (error) {
      console.error("Fetch own doctor profile error:", error);

      res.status(500).json({
        message: "Unable to fetch your doctor profile.",
      });
    }
  }
);

// PUT: Update the authenticated doctor's own profile
router.put(
  "/me/profile",
  authenticateToken,
  requireStaff,
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const doctor = await getOwnDoctorProfile(req.user!.userId);

      if (!doctor) {
        res.status(404).json({
          message: "No doctor profile is linked to this account.",
        });
        return;
      }

      const { fullName, specialty, consultationFee } = req.body;

      if (
        typeof fullName !== "string" ||
        !fullName.trim() ||
        fullName.trim().length > 100
      ) {
        res.status(400).json({
          message: "Please enter a valid full name (maximum 100 characters).",
        });
        return;
      }

      if (
        typeof specialty !== "string" ||
        !specialty.trim() ||
        specialty.trim().length > 100
      ) {
        res.status(400).json({
          message: "Please enter a valid medical specialty.",
        });
        return;
      }

      const fee = Number(consultationFee);

      if (
        consultationFee === "" ||
        consultationFee === null ||
        consultationFee === undefined ||
        !Number.isFinite(fee) ||
        fee < 0 ||
        fee > 100000
      ) {
        res.status(400).json({
          message: "Please enter a valid consultation fee.",
        });
        return;
      }

      const user = await User.findById(req.user!.userId);

      if (!user || user.role !== "staff") {
        res.status(404).json({
          message: "Staff account not found.",
        });
        return;
      }

      // Keep the account name and doctor profile name consistent.
      doctor.fullName = fullName.trim();
      doctor.specialty = specialty.trim();
      doctor.consultationFee = fee;

      user.fullName = fullName.trim();

      await doctor.save();
      await user.save();

      res.status(200).json({
        message: "Your doctor profile has been updated successfully.",
        doctor,
      });
    } catch (error) {
      console.error("Update own doctor profile error:", error);

      res.status(500).json({
        message: "Unable to update your doctor profile.",
      });
    }
  }
);

// GET: View the authenticated doctor's own schedule
router.get(
  "/me/schedule",
  authenticateToken,
  requireStaff,
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const doctor = await getOwnDoctorProfile(req.user!.userId);

      if (!doctor) {
        res.status(404).json({
          message: "No doctor profile is linked to this account.",
        });
        return;
      }

      res.status(200).json({
        weeklySchedule: doctor.weeklySchedule,
        unavailableDates: doctor.unavailableDates,
        availabilityStatus: doctor.availabilityStatus,
        appointmentDurationMinutes: doctor.appointmentDurationMinutes,
      });
    } catch (error) {
      console.error("Fetch own schedule error:", error);

      res.status(500).json({
        message: "Unable to fetch your schedule.",
      });
    }
  }
);

// PUT: Update only the authenticated doctor's own schedule
router.put(
  "/me/schedule",
  authenticateToken,
  requireStaff,
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const doctor = await getOwnDoctorProfile(req.user!.userId);

      if (!doctor) {
        res.status(404).json({
          message: "No doctor profile is linked to this account.",
        });
        return;
      }

      const {
        weeklySchedule,
        unavailableDates,
        availabilityStatus,
      } = req.body;

      if (!isValidSchedule(weeklySchedule)) {
        res.status(400).json({
          message:
            "Please provide valid working days and hours. Each day must be unique and have valid start and end times.",
        });
        return;
      }

      if (
        !Array.isArray(unavailableDates) ||
        !unavailableDates.every(isValidDateKey)
      ) {
        res.status(400).json({
          message:
            "Unavailable dates must be valid dates in YYYY-MM-DD format.",
        });
        return;
      }

      if (
        availabilityStatus !== "available" &&
        availabilityStatus !== "unavailable"
      ) {
        res.status(400).json({
          message: "Please provide a valid availability status.",
        });
        return;
      }

      doctor.weeklySchedule = weeklySchedule;
      doctor.unavailableDates = [...new Set(unavailableDates)];
      doctor.availabilityStatus = availabilityStatus;
      doctor.appointmentDurationMinutes = 60;

      await doctor.save();

      res.status(200).json({
        message: "Your availability has been updated successfully.",
        schedule: {
          weeklySchedule: doctor.weeklySchedule,
          unavailableDates: doctor.unavailableDates,
          availabilityStatus: doctor.availabilityStatus,
          appointmentDurationMinutes:
            doctor.appointmentDurationMinutes,
        },
      });
    } catch (error) {
      console.error("Update own schedule error:", error);

      res.status(500).json({
        message: "Unable to update your availability.",
      });
    }
  }
);

export default router;
