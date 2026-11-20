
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

const TEST_EMAIL = "medibook.test.patient@example.com";
const TEST_PASSWORD = "TestPass123!";

let app: (typeof import("../src/app"))["default"];
let User: (typeof import("../src/models/User"))["default"];

beforeAll(async () => {
  const testUri = process.env.MONGODB_TEST_URI;

  // Prevent accidentally connecting to the real database.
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
  await User.deleteMany({ email: TEST_EMAIL });
});

afterAll(async () => {
  if (mongoose.connection.readyState === 1) {
    await User.deleteMany({ email: TEST_EMAIL });
  }

  await mongoose.disconnect();
});

describe("MediBook Authentication API", () => {
  it("should successfully register a patient", async () => {
    const response = await request(app)
      .post("/api/auth/register")
      .send({
        fullName: "Test Patient",
        email: TEST_EMAIL,
        password: TEST_PASSWORD,
      });

    expect(response.status).toBe(201);
    expect(response.body.message).toBe(
      "Patient account created successfully."
    );
    expect(response.body.user.role).toBe("patient");
    expect(response.body.user.email).toBe(TEST_EMAIL);
  });

  it("should reject duplicate email registration", async () => {
    await request(app)
      .post("/api/auth/register")
      .send({
        fullName: "Test Patient",
        email: TEST_EMAIL,
        password: TEST_PASSWORD,
      });

    const response = await request(app)
      .post("/api/auth/register")
      .send({
        fullName: "Another Patient",
        email: TEST_EMAIL,
        password: TEST_PASSWORD,
      });

    expect(response.status).toBe(409);
  });

  it("should successfully log in with correct credentials", async () => {
    await request(app)
      .post("/api/auth/register")
      .send({
        fullName: "Test Patient",
        email: TEST_EMAIL,
        password: TEST_PASSWORD,
      });

    const response = await request(app)
      .post("/api/auth/login")
      .send({
        email: TEST_EMAIL,
        password: TEST_PASSWORD,
      });

    expect(response.status).toBe(200);
    expect(response.body.token).toBeTruthy();
    expect(response.body.user.role).toBe("patient");
  });

  it("should reject an incorrect password", async () => {
    await request(app)
      .post("/api/auth/register")
      .send({
        fullName: "Test Patient",
        email: TEST_EMAIL,
        password: TEST_PASSWORD,
      });

    const response = await request(app)
      .post("/api/auth/login")
      .send({
        email: TEST_EMAIL,
        password: "WrongPassword123!",
      });

    expect(response.status).toBe(401);
  });

  it("should reject registration with invalid details", async () => {
    const response = await request(app)
      .post("/api/auth/register")
      .send({
        fullName: "",
        email: TEST_EMAIL,
        password: "123",
      });

    expect(response.status).toBe(400);
  });

  // SECURITY TEST 1: Password hashing
  it("should store the password as a hash, not plain text", async () => {
    await request(app)
      .post("/api/auth/register")
      .send({
        fullName: "Test Patient",
        email: TEST_EMAIL,
        password: TEST_PASSWORD,
      });

    const savedUser = await User.findOne({
      email: TEST_EMAIL,
    }).select("+password");

    expect(savedUser).not.toBeNull();
    expect(savedUser!.password).not.toBe(TEST_PASSWORD);

    const passwordMatches = await bcrypt.compare(
      TEST_PASSWORD,
      savedUser!.password
    );

    expect(passwordMatches).toBe(true);
  });

  // SECURITY TEST 2: JWT protected route
  it("should allow an authenticated patient to access a protected route", async () => {
    await request(app)
      .post("/api/auth/register")
      .send({
        fullName: "Test Patient",
        email: TEST_EMAIL,
        password: TEST_PASSWORD,
      });

    const loginResponse = await request(app)
      .post("/api/auth/login")
      .send({
        email: TEST_EMAIL,
        password: TEST_PASSWORD,
      });

    const token = loginResponse.body.token;

    const response = await request(app)
      .get("/api/protected")
      .set("Authorization", `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response.body.user.role).toBe("patient");
  });

  // SECURITY TEST 3: Role-based authorization
  it("should prevent a patient from accessing staff-only routes", async () => {
    await request(app)
      .post("/api/auth/register")
      .send({
        fullName: "Test Patient",
        email: TEST_EMAIL,
        password: TEST_PASSWORD,
      });

    const loginResponse = await request(app)
      .post("/api/auth/login")
      .send({
        email: TEST_EMAIL,
        password: TEST_PASSWORD,
      });

    const token = loginResponse.body.token;

    const response = await request(app)
      .get("/api/staff/test")
      .set("Authorization", `Bearer ${token}`);

    expect(response.status).toBe(403);
  });
});
