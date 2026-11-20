
import "dotenv/config";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import request from "supertest";
import {
  beforeAll,
  afterAll,
  beforeEach,
  describe,
  it,
  expect,
} from "vitest";

let app: (typeof import("../src/app"))["default"];
let User: (typeof import("../src/models/User"))["default"];

const PATIENT_EMAIL = "profile.patient@example.com";
const STAFF_EMAIL = "profile.staff@example.com";
const PASSWORD = "TestPass123!";

let patientToken = "";
let staffToken = "";

const registerAndLogin = async (
  email: string,
  fullName: string
) => {
  await request(app)
    .post("/api/auth/register")
    .send({
      fullName,
      email,
      password: PASSWORD,
    })
    .expect(201);

  const response = await request(app)
    .post("/api/auth/login")
    .send({
      email,
      password: PASSWORD,
    });

  return response.body.token as string;
};

beforeAll(async () => {
  const testUri = process.env.MONGODB_TEST_URI;

  if (!testUri || !/\/medibook_test(?:\?|$)/.test(testUri)) {
    throw new Error(
      "MONGODB_TEST_URI must point to the separate medibook_test database."
    );
  }

  process.env.JWT_SECRET ||= "medibook-test-secret-only";

  await mongoose.connect(testUri);

  app = (await import("../src/app")).default;
  User = (await import("../src/models/User")).default;
});

beforeEach(async () => {
  await User.deleteMany({
    email: {
      $in: [PATIENT_EMAIL, STAFF_EMAIL],
    },
  });

  patientToken = await registerAndLogin(
    PATIENT_EMAIL,
    "Profile Test Patient"
  );

  const hashedPassword = await bcrypt.hash(PASSWORD, 12);

  await User.create({
    fullName: "Profile Test Staff",
    email: STAFF_EMAIL,
    password: hashedPassword,
    role: "staff",
    doctorProfile: null,
  });

  const staffLogin = await request(app)
    .post("/api/auth/login")
    .send({
      email: STAFF_EMAIL,
      password: PASSWORD,
    });

  staffToken = staffLogin.body.token as string;
});

afterAll(async () => {
  if (mongoose.connection.readyState === 1) {
    await User.deleteMany({
      email: {
        $in: [PATIENT_EMAIL, STAFF_EMAIL],
      },
    });
  }

  await mongoose.disconnect();
});

describe("MediBook Patient Profile API", () => {
  it("should allow a patient to retrieve their own profile", async () => {
    const response = await request(app)
      .get("/api/users/me")
      .set("Authorization", `Bearer ${patientToken}`);

    expect(response.status).toBe(200);
    expect(response.body.fullName).toBe("Profile Test Patient");
    expect(response.body.email).toBe(PATIENT_EMAIL);
    expect(response.body.role).toBe("patient");
    expect(response.body.password).toBeUndefined();
  });

  it("should allow a patient to update their profile", async () => {
    const response = await request(app)
      .put("/api/users/me")
      .set("Authorization", `Bearer ${patientToken}`)
      .send({
        fullName: "Updated Patient Name",
        phoneNumber: "0123456789",
        dateOfBirth: "2000-08-26",
        gender: "Female",
        address: "Semenyih, Selangor",
      });

    expect(response.status).toBe(200);
    expect(response.body.message).toBe(
      "Profile updated successfully."
    );

    expect(response.body.user.fullName).toBe(
      "Updated Patient Name"
    );
    expect(response.body.user.phoneNumber).toBe("0123456789");
    expect(response.body.user.dateOfBirth).toBe("2000-08-26");
    expect(response.body.user.gender).toBe("Female");
    expect(response.body.user.address).toBe(
      "Semenyih, Selangor"
    );
  });

  it("should prevent a patient from changing their email through profile updates", async () => {
    const response = await request(app)
      .put("/api/users/me")
      .set("Authorization", `Bearer ${patientToken}`)
      .send({
        fullName: "Profile Test Patient",
        email: "changed.email@example.com",
        role: "staff",
      });

    expect(response.status).toBe(200);
    expect(response.body.user.email).toBe(PATIENT_EMAIL);
    expect(response.body.user.role).toBe("patient");

    const storedUser = await User.findOne({
      email: PATIENT_EMAIL,
    });

    expect(storedUser).not.toBeNull();
    expect(storedUser?.email).toBe(PATIENT_EMAIL);
    expect(storedUser?.role).toBe("patient");
  });

  it("should reject a profile update with an empty full name", async () => {
    const response = await request(app)
      .put("/api/users/me")
      .set("Authorization", `Bearer ${patientToken}`)
      .send({
        fullName: "   ",
      });

    expect(response.status).toBe(400);
    expect(response.body.message).toBe(
      "Full name is required."
    );
  });

  it("should reject an invalid gender selection", async () => {
    const response = await request(app)
      .put("/api/users/me")
      .set("Authorization", `Bearer ${patientToken}`)
      .send({
        fullName: "Profile Test Patient",
        gender: "Unknown",
      });

    expect(response.status).toBe(400);
    expect(response.body.message).toBe(
      "Invalid gender selection."
    );
  });

  it("should reject unauthenticated profile retrieval", async () => {
    const response = await request(app)
      .get("/api/users/me");

    expect(response.status).toBe(401);
  });

  it("should reject unauthenticated profile updates", async () => {
    const response = await request(app)
      .put("/api/users/me")
      .send({
        fullName: "Updated Patient",
      });

    expect(response.status).toBe(401);
  });

  it("should prevent staff from accessing patient profile endpoints", async () => {
    const getResponse = await request(app)
      .get("/api/users/me")
      .set("Authorization", `Bearer ${staffToken}`);

    expect(getResponse.status).toBe(403);

    const updateResponse = await request(app)
      .put("/api/users/me")
      .set("Authorization", `Bearer ${staffToken}`)
      .send({
        fullName: "Updated Staff",
      });

    expect(updateResponse.status).toBe(403);
  });
});
