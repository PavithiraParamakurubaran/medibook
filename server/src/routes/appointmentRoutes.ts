
import { Router, Response } from "express";
import mongoose from "mongoose";
import Appointment from "../models/Appointment";
import Doctor from "../models/Doctor";
import User from "../models/User";
import {
  authenticateToken,
  requireStaff,
  AuthenticatedRequest,
} from "../middleware/authMiddleware";
import { getIO } from "../socket";

const router = Router();

const APPOINTMENT_DURATION = 60;
const ACTIVE_STATUSES = ["pending", "confirmed"];

interface AvailabilityAppointment {
  appointmentDate: Date;
  durationMinutes?: number;
}

interface AppointmentSlot {
  time: string;
  dateTime: string;
  available: boolean;
}

// Convert a date into a Malaysia-local YYYY-MM-DD string.
const getMalaysiaDateKey = (date: Date): string => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kuala_Lumpur",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  const values = Object.fromEntries(
    parts.map((part) => [part.type, part.value])
  );

  return `${values.year}-${values.month}-${values.day}`;
};

// Normalize unavailable dates regardless of whether older records contain
// YYYY-MM-DD strings, ISO strings, or JavaScript Date values.
const normalizeUnavailableDate = (value: unknown): string | null => {
  if (typeof value === "string") {
    const trimmed = value.trim();
    const match = trimmed.match(/^\d{4}-\d{2}-\d{2}/);
    return match ? match[0] : null;
  }

  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return getMalaysiaDateKey(value);
  }

  return null;
};

const isUnavailableDate = (doctor: any, dateKey: string): boolean => {
  const dates: unknown[] = Array.isArray(doctor?.unavailableDates)
    ? doctor.unavailableDates
    : [];

  return dates.some((value) => normalizeUnavailableDate(value) === dateKey);
};

// Convert Malaysia-local date and time into a UTC Date.
const malaysiaDateTimeToUTC = (
  dateKey: string,
  time: string
): Date => new Date(`${dateKey}T${time}:00+08:00`);

// Get the weekday using Malaysia-local date.
const getMalaysiaDayOfWeek = (dateKey: string): number =>
  new Date(`${dateKey}T12:00:00+08:00`).getDay();

// Get the UTC boundaries of a Malaysia-local calendar day.
const getDayBoundsUTC = (dateKey: string) => {
  const start = malaysiaDateTimeToUTC(dateKey, "00:00");
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);

  return { start, end };
};

// Retrieve availability appointments using MongoDB's native collection API.
// This avoids the Mongoose query-chain TypeScript overload issue.
const fetchAvailabilityAppointments = async (
  doctorId: string,
  start: Date,
  end: Date
): Promise<AvailabilityAppointment[]> => {
  const records = await Appointment.collection
    .find({
      doctor: new mongoose.Types.ObjectId(doctorId),
      status: { $in: ACTIVE_STATUSES },
      appointmentDate: {
        $gte: start,
        $lt: end,
      },
    })
    .project({
      appointmentDate: 1,
      durationMinutes: 1,
    })
    .toArray();

  return records.map((record) => ({
    appointmentDate: new Date(record.appointmentDate as Date),
    durationMinutes: Number(record.durationMinutes) || APPOINTMENT_DURATION,
  }));
};

// Generate the doctor's available 60-minute appointment slots.
const getSlotsForDate = (
  doctor: any,
  dateKey: string,
  appointments: AvailabilityAppointment[]
): AppointmentSlot[] => {
  const dayOfWeek = getMalaysiaDayOfWeek(dateKey);

  if (
    doctor.availabilityStatus !== "available" ||
    isUnavailableDate(doctor, dateKey)
  ) {
    return [];
  }

  const schedule = doctor.weeklySchedule?.find(
    (item: any) => item.dayOfWeek === dayOfWeek
  );

  if (!schedule) return [];

  const slots: AppointmentSlot[] = [];

  const [startHour, startMinute] = schedule.startTime
    .split(":")
    .map(Number);

  const [endHour, endMinute] = schedule.endTime
    .split(":")
    .map(Number);

  let currentMinutes = startHour * 60 + startMinute;
  const endMinutes = endHour * 60 + endMinute;

  while (currentMinutes + APPOINTMENT_DURATION <= endMinutes) {
    const hour = Math.floor(currentMinutes / 60);
    const minute = currentMinutes % 60;

    const time = `${String(hour).padStart(2, "0")}:${String(
      minute
    ).padStart(2, "0")}`;

    const slotStart = malaysiaDateTimeToUTC(dateKey, time);

    const slotEnd = new Date(
      slotStart.getTime() + APPOINTMENT_DURATION * 60 * 1000
    );

    // Check for overlapping pending or confirmed appointments.
    const booked = appointments.some((appointment) => {
      const existingStart = new Date(appointment.appointmentDate);

      const existingDuration =
        appointment.durationMinutes || APPOINTMENT_DURATION;

      const existingEnd = new Date(
        existingStart.getTime() + existingDuration * 60 * 1000
      );

      return existingStart < slotEnd && existingEnd > slotStart;
    });

    slots.push({
      time,
      dateTime: slotStart.toISOString(),
      available: !booked,
    });

    currentMinutes += APPOINTMENT_DURATION;
  }

  return slots;
};

// Notify staff when appointment availability changes.
const emitAvailabilityUpdate = (
  doctorId: string,
  dateKey: string,
  appointmentId: string
) => {
  const io = getIO();

  io.to("staff").emit("appointment:availabilityUpdated", {
    doctorId,
    date: dateKey,
    appointmentId,
  });
};

// GET: Available slots for a doctor on a selected date
router.get(
  "/availability/:doctorId/slots",
  async (req, res: Response) => {
    try {
      const { doctorId } = req.params;
      const dateKey = req.query.date;

      if (
        !mongoose.isValidObjectId(doctorId) ||
        typeof dateKey !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)
      ) {
        res.status(400).json({
          message: "Provide a valid doctor ID and date (YYYY-MM-DD).",
        });
        return;
      }

      // Reject impossible calendar dates.
      const parsedDate = new Date(`${dateKey}T12:00:00+08:00`);

      if (getMalaysiaDateKey(parsedDate) !== dateKey) {
        res.status(400).json({ message: "Invalid calendar date." });
        return;
      }

      const doctor = await Doctor.findById(doctorId);

      if (!doctor) {
        res.status(404).json({ message: "Doctor not found." });
        return;
      }

      const { start, end } = getDayBoundsUTC(dateKey);

      const appointments = await fetchAvailabilityAppointments(
        doctorId,
        start,
        end
      );

      const slots = getSlotsForDate(doctor, dateKey, appointments);

      res.status(200).json({
        doctorId,
        date: dateKey,
        durationMinutes: APPOINTMENT_DURATION,
        slots,
      });
    } catch (error) {
      console.error("Fetch available slots error:", error);

      res.status(500).json({
        message: "Unable to fetch available appointment slots.",
      });
    }
  }
);

// GET: Monthly appointment occupancy for a doctor
router.get(
  "/availability/:doctorId",
  async (req, res: Response) => {
    try {
      const { doctorId } = req.params;
      const month = req.query.month;

      if (
        !mongoose.isValidObjectId(doctorId) ||
        typeof month !== "string" ||
        !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)
      ) {
        res.status(400).json({
          message: "Provide a valid doctor ID and month (YYYY-MM).",
        });
        return;
      }

      const doctor = await Doctor.findById(doctorId);

      if (!doctor) {
        res.status(404).json({ message: "Doctor not found." });
        return;
      }

      const [year, monthNumber] = month.split("-").map(Number);

      const daysInMonth = new Date(
        Date.UTC(year, monthNumber, 0)
      ).getUTCDate();

      const monthStart = malaysiaDateTimeToUTC(
        `${month}-01`,
        "00:00"
      );

      const nextMonth =
        monthNumber === 12
          ? `${year + 1}-01-01`
          : `${year}-${String(monthNumber + 1).padStart(2, "0")}-01`;

      const monthEnd = malaysiaDateTimeToUTC(nextMonth, "00:00");

      const appointments = await fetchAvailabilityAppointments(
        doctorId,
        monthStart,
        monthEnd
      );

      const days = [];

      for (let day = 1; day <= daysInMonth; day++) {
        const dateKey = `${month}-${String(day).padStart(2, "0")}`;

        const dailyAppointments = appointments.filter(
          (appointment) =>
            getMalaysiaDateKey(
              new Date(appointment.appointmentDate)
            ) === dateKey
        );

        const count = dailyAppointments.length;

        const scheduleExists = doctor.weeklySchedule?.some(
          (item: any) =>
            item.dayOfWeek === getMalaysiaDayOfWeek(dateKey)
        );

        const isUnavailable =
          doctor.availabilityStatus !== "available" ||
          isUnavailableDate(doctor, dateKey) ||
          !scheduleExists;

        let colour = "green";

        if (count >= 7) colour = "red";
        else if (count >= 5) colour = "orange";
        else if (count >= 3) colour = "yellow";
        else if (count >= 1) colour = "blue";

        days.push({
          date: dateKey,
          appointmentCount: count,
          colour: isUnavailable ? "unavailable" : colour,
          isWorkingDay: Boolean(scheduleExists) && !isUnavailable,
        });
      }

      res.status(200).json({
        doctorId,
        month,
        durationMinutes: APPOINTMENT_DURATION,
        days,
        colourGuide: {
          green: "0 appointments",
          blue: "1–2 appointments",
          yellow: "3–4 appointments",
          orange: "5–6 appointments",
          red: "7 or more appointments",
          unavailable: "Doctor is not working or unavailable",
        },
      });
    } catch (error) {
      console.error("Fetch monthly availability error:", error);

      res.status(500).json({
        message: "Unable to fetch monthly availability.",
      });
    }
  }
);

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
          message:
            "Please provide a valid doctor, appointment date, and reason.",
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

      const dateKey = getMalaysiaDateKey(date);

      const time = new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Kuala_Lumpur",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      }).format(date);

      const { start, end } = getDayBoundsUTC(dateKey);

      const appointments = await fetchAvailabilityAppointments(
        doctorId,
        start,
        end
      );

      const slots = getSlotsForDate(doctor, dateKey, appointments);

      const selectedSlot = slots.find(
        (slot) => slot.time === time && slot.available
      );

      if (!selectedSlot || selectedSlot.dateTime !== date.toISOString()) {
        res.status(409).json({
          message:
            "This appointment time is unavailable or outside the doctor's working hours. Please select another slot.",
        });
        return;
      }

      const appointment = await Appointment.create({
        patient: req.user.userId,
        doctor: doctor._id,
        appointmentDate: date,
        durationMinutes: APPOINTMENT_DURATION,
        reason: reason.trim(),
        status: "pending",
      });

      const populatedAppointment = await Appointment.findById(
        appointment._id
      ).populate("doctor", "fullName specialty consultationFee");

      emitAvailabilityUpdate(
        doctor._id.toString(),
        dateKey,
        appointment._id.toString()
      );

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

// GET: Staff views appointments belonging only to their linked doctor profile
router.get(
  "/",
  authenticateToken,
  requireStaff,
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const staffUser = await User.findById(req.user?.userId).select(
        "role doctorProfile"
      );

      if (!staffUser || staffUser.role !== "staff" || !staffUser.doctorProfile) {
        res.status(403).json({
          message: "Your staff account is not linked to a doctor profile.",
        });
        return;
      }

      const appointments = await Appointment.find({
        doctor: staffUser.doctorProfile,
      })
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

// PATCH: Staff updates appointment status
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

      const allowedStatuses = [
        "confirmed",
        "cancelled",
        "completed",
      ] as const;

      if (
        typeof status !== "string" ||
        !(allowedStatuses as readonly string[]).includes(status)
      ) {
        res.status(400).json({
          message: "Provide a valid appointment status.",
        });
        return;
      }

      const staffUser = await User.findById(req.user?.userId).select(
        "role doctorProfile"
      );

      if (!staffUser || staffUser.role !== "staff" || !staffUser.doctorProfile) {
        res.status(403).json({
          message: "Your staff account is not linked to a doctor profile.",
        });
        return;
      }

      // The appointment must belong to the doctor linked to this staff account.
      const appointment = await Appointment.findOne({
        _id: req.params.id,
        doctor: staffUser.doctorProfile,
      });

      if (!appointment) {
        res.status(404).json({
          message: "Appointment not found for your doctor profile.",
        });
        return;
      }

      // Narrow the validated request value to the AppointmentStatus union.
      const nextStatus = status as (typeof allowedStatuses)[number];
      appointment.status = nextStatus;
      await appointment.save();

      const io = getIO();

      const update = {
        appointmentId: appointment._id.toString(),
        status: appointment.status,
        appointmentDate: appointment.appointmentDate,
        message: `Appointment status updated to ${appointment.status}.`,
      };

      io.to(`patient:${appointment.patient.toString()}`).emit(
        "appointment:statusUpdated",
        update
      );

      io.to("staff").emit("appointment:statusUpdated", update);

      if (nextStatus === "cancelled") {
        emitAvailabilityUpdate(
          appointment.doctor.toString(),
          getMalaysiaDateKey(new Date(appointment.appointmentDate)),
          appointment._id.toString()
        );
      }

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
          message:
            "Only patients can cancel appointments through this endpoint.",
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

      const update = {
        appointmentId: appointment._id.toString(),
        status: appointment.status,
        appointmentDate: appointment.appointmentDate,
        message: "Appointment cancelled.",
      };

      const io = getIO();

      io.to(`patient:${appointment.patient.toString()}`).emit(
        "appointment:statusUpdated",
        update
      );

      io.to("staff").emit("appointment:statusUpdated", update);

      emitAvailabilityUpdate(
        appointment.doctor.toString(),
        getMalaysiaDateKey(new Date(appointment.appointmentDate)),
        appointment._id.toString()
      );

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
