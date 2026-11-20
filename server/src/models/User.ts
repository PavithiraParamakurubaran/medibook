import mongoose, { Document, Schema } from "mongoose";

export type UserRole = "patient" | "staff";

export interface IUser extends Document {
  fullName: string;
  email: string;
  password: string;
  role: UserRole;
  doctorProfile?: mongoose.Types.ObjectId | null;

  phoneNumber?: string;
  dateOfBirth?: string;
  gender?: "Male" | "Female" | "Other" | "";
  address?: string;

  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<IUser>(
  {
    fullName: {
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

    password: {
      type: String,
      required: true,
      select: false,
    },

    role: {
      type: String,
      enum: ["patient", "staff"],
      default: "patient",
      required: true,
    },

    doctorProfile: {
      type: Schema.Types.ObjectId,
      ref: "Doctor",
      default: null,
    },

    phoneNumber: {
      type: String,
      trim: true,
      default: "",
    },

    dateOfBirth: {
      type: String,
      default: "",
    },

    gender: {
      type: String,
      enum: ["Male", "Female", "Other", ""],
      default: "",
    },

    address: {
      type: String,
      trim: true,
      default: "",
    },
  },
  {
    timestamps: true,
  }
);

const User = mongoose.model<IUser>("User", userSchema);

export default User;