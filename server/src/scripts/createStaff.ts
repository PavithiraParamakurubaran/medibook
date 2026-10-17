
import "dotenv/config";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import User from "../models/User";

async function createStaffAccount(): Promise<void> {
  const mongoUri = process.env.MONGODB_URI;

  if (!mongoUri) {
    throw new Error("MONGODB_URI is missing from server/.env");
  }

  const email = process.env.STAFF_EMAIL?.trim().toLowerCase();
  const password = process.env.STAFF_PASSWORD;

  if (!email || !password || password.length < 12) {
    throw new Error(
      "Set STAFF_EMAIL and a STAFF_PASSWORD of at least 12 characters in server/.env"
    );
  }

  await mongoose.connect(mongoUri);

  try {
    const existingUser = await User.findOne({ email });

    if (existingUser) {
      if (existingUser.role !== "staff") {
        throw new Error(
          "This email already belongs to a patient. Use a different staff email."
        );
      }

      console.log("A staff account with this email already exists.");
      return;
    }

    const hashedPassword = await bcrypt.hash(password, 12);

    await User.create({
      fullName: "MediBook Staff",
      email,
      password: hashedPassword,
      role: "staff",
    });

    console.log("Staff account created successfully.");
    console.log(`Staff email: ${email}`);
    console.log("Password stored as a hash.");
  } finally {
    await mongoose.disconnect();
  }
}

createStaffAccount().catch((error: unknown) => {
  console.error("Could not create staff account:", error);
  process.exitCode = 1;
});
