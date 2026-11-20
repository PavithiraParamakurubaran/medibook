
import { Router, Request, Response } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import User from "../models/User";
import Doctor from "../models/Doctor";
import { timingSafeEqual } from "crypto";

const router = Router();

const JWT_SECRET = process.env.JWT_SECRET;

router.post("/register", async (req: Request, res: Response) => {
  let createdDoctorId: unknown = null;

  try {
    const {
      fullName,
      email,
      password,
      accountType,
      doctorRegistrationCode,
      specialty,
      consultationFee,
    } = req.body;

    // Validate common registration fields
    if (
      typeof fullName !== "string" ||
      typeof email !== "string" ||
      typeof password !== "string" ||
      !fullName.trim() ||
      !email.trim() ||
      password.length < 8
    ) {
      return res.status(400).json({
        message:
          "Enter your name, a valid email, and a password of at least 8 characters.",
      });
    }

    // Only patient and doctor registration are accepted
    if (accountType !== undefined &&
        accountType !== "patient" &&
        accountType !== "doctor") {
      return res.status(400).json({
        message: "Invalid account type.",
      });
    }

    const normalizedEmail = email.trim().toLowerCase();

    const existingUser = await User.findOne({
      email: normalizedEmail,
    });

    if (existingUser) {
      return res.status(409).json({
        message: "An account with this email already exists.",
      });
    }

    const hashedPassword = await bcrypt.hash(password, 12);

    // PATIENT REGISTRATION
    if (!accountType || accountType === "patient") {
      const user = await User.create({
        fullName: fullName.trim(),
        email: normalizedEmail,
        password: hashedPassword,
        role: "patient",
      });

      return res.status(201).json({
        message: "Patient account created successfully.",
        user: {
          id: user._id,
          fullName: user.fullName,
          email: user.email,
          role: user.role,
        },
      });
    }

    // DOCTOR REGISTRATION
    const configuredCode = process.env.DOCTOR_REGISTRATION_CODE;

    if (!configuredCode) {
      return res.status(500).json({
        message: "Doctor registration is not configured.",
      });
    }

    if (
      typeof doctorRegistrationCode !== "string" ||
      Buffer.byteLength(doctorRegistrationCode) !==
        Buffer.byteLength(configuredCode) ||
      !timingSafeEqual(
        Buffer.from(doctorRegistrationCode),
        Buffer.from(configuredCode)
      )
    ) {
      return res.status(403).json({
        message: "Invalid doctor registration code.",
      });
    }

    // Validate doctor details
    if (
      typeof specialty !== "string" ||
      !specialty.trim() ||
      typeof consultationFee !== "number" ||
      !Number.isFinite(consultationFee) ||
      consultationFee < 0
    ) {
      return res.status(400).json({
        message: "Enter a valid specialty and consultation fee.",
      });
    }

    // Create the doctor's profile
    const doctor = await Doctor.create({
      fullName: fullName.trim(),
      email: normalizedEmail,
      specialty: specialty.trim(),
      consultationFee,
      availabilityStatus: "available",
    });

    createdDoctorId = doctor._id;

    // Create staff account linked to the doctor profile
    const user = await User.create({
      fullName: fullName.trim(),
      email: normalizedEmail,
      password: hashedPassword,
      role: "staff",
      doctorProfile: doctor._id,
    });

    return res.status(201).json({
      message: "Doctor account created successfully.",
      user: {
        id: user._id,
        fullName: user.fullName,
        email: user.email,
        role: user.role,
        doctorProfile: user.doctorProfile,
      },
    });
  } catch (error) {
    // Remove the doctor profile if account creation fails
    if (createdDoctorId) {
      await Doctor.findByIdAndDelete(createdDoctorId).catch(
        (cleanupError) => {
          console.error("Doctor profile cleanup error:", cleanupError);
        }
      );
    }

    console.error("Registration error:", error);

    return res.status(500).json({
      message: "Unable to register account.",
    });
  }
});

router.post("/login", async (req: Request, res: Response) => {
  try {
    const { email, password } = req.body;

    if (
      typeof email !== "string" ||
      typeof password !== "string" ||
      !email.trim() ||
      !password
    ) {
      return res.status(400).json({
        message: "Email and password are required.",
      });
    }

    if (!JWT_SECRET) {
      return res.status(500).json({
        message: "Authentication is not configured.",
      });
    }

    const user = await User.findOne({
      email: email.trim().toLowerCase(),
    }).select("+password");

    if (!user) {
      return res.status(401).json({
        message: "Invalid email or password.",
      });
    }

    const passwordMatches = await bcrypt.compare(
      password,
      user.password
    );

    if (!passwordMatches) {
      return res.status(401).json({
        message: "Invalid email or password.",
      });
    }

    const token = jwt.sign(
      {
        userId: user._id.toString(),
        role: user.role,
      },
      JWT_SECRET,
      { expiresIn: "1h" }
    );

    return res.status(200).json({
      message: "Login successful.",
      token,
      user: {
        id: user._id,
        fullName: user.fullName,
        email: user.email,
        role: user.role,
      },
    });
  } catch (error) {
    console.error("Login error:", error);

    return res.status(500).json({
      message: "Unable to log in.",
    });
  }
});

export default router;
