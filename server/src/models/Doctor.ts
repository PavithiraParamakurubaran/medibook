
import mongoose, { Document, Schema } from "mongoose";

export interface IWorkingDay {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
}

export interface IDoctor extends Document {
  fullName: string;
  specialty: string;
  email: string;
  consultationFee: number;
  availabilityStatus: "available" | "unavailable";
  weeklySchedule: IWorkingDay[];
  unavailableDates: string[];
  appointmentDurationMinutes: number;
  createdAt: Date;
  updatedAt: Date;
}

const workingDaySchema = new Schema<IWorkingDay>(
  {
    dayOfWeek: {
      type: Number,
      required: true,
      min: 0,
      max: 6,
    },
    startTime: {
      type: String,
      required: true,
      match: /^([01]\d|2[0-3]):[0-5]\d$/,
    },
    endTime: {
      type: String,
      required: true,
      match: /^([01]\d|2[0-3]):[0-5]\d$/,
    },
  },
  { _id: false }
);

const doctorSchema = new Schema<IDoctor>(
  {
    fullName: {
      type: String,
      required: true,
      trim: true,
    },
    specialty: {
      type: String,
      required: true,
      trim: true,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    consultationFee: {
      type: Number,
      required: true,
      min: 0,
    },
    availabilityStatus: {
      type: String,
      enum: ["available", "unavailable"],
      default: "available",
      required: true,
    },
    weeklySchedule: {
      type: [workingDaySchema],
      default: [],
      validate: {
        validator: (days: IWorkingDay[]) => {
          const dayNumbers = days.map((day) => day.dayOfWeek);
          return new Set(dayNumbers).size === dayNumbers.length;
        },
        message: "A working day can only be configured once.",
      },
    },
    unavailableDates: {
      type: [String],
      default: [],
    },
    appointmentDurationMinutes: {
      type: Number,
      default: 60,
      enum: [60],
    },
  },
  {
    timestamps: true,
  }
);

const Doctor = mongoose.model<IDoctor>("Doctor", doctorSchema);

export default Doctor;
