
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
let Doctor: (typeof import("../src/models/Doctor"))["default"];

const PATIENT_EMAIL = "doctor.test.patient@example.com";
const STAFF_EMAIL = "doctor.test.staff@example.com";
const SECOND_STAFF_EMAIL = "doctor.test.secondstaff@example.com";
const DOCTOR_EMAIL = "doctor.test@example.com";
const SECOND_DOCTOR_EMAIL = "doctor.test.second@example.com";

const PASSWORD = "TestPass123!";

let patientToken = "";
let staffToken = "";
let secondStaffToken = "";

let doctorId = "";
let secondDoctorId = "";

const createDoctor = async (email: string, fullName: string) => {
  const doctor = await Doctor.create({
    fullName,
    specialty: "General Medicine",
    email,
    consultationFee: 80,
    availabilityStatus: "available",
    weeklySchedule: Array.from({ length: 7 }, (_, dayOfWeek) => ({
      dayOfWeek,
      startTime: "09:00",
      endTime: "17:00",
    })),
    unavailableDates: [],
    appointmentDurationMinutes: 60,
  });

  return doctor._id.toString();
};

const createStaffAccount = async (
  email: string,
  fullName: string,
  linkedDoctorId: string
) => {
  const hashedPassword = await bcrypt.hash(PASSWORD, 12);

  await User.create({
    fullName,
    email,
    password: hashedPassword,
    role: "staff",
    doctorProfile: linkedDoctorId,
  });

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
  Doctor = (await import("../src/models/Doctor")).default;
});

beforeEach(async () => {
  await User.deleteMany({
    email: {
      $in: [
        PATIENT_EMAIL,
        STAFF_EMAIL,
        SECOND_STAFF_EMAIL,
      ],
    },
  });

  await Doctor.deleteMany({
    email: {
      $in: [DOCTOR_EMAIL, SECOND_DOCTOR_EMAIL],
    },
  });

  await request(app)
    .post("/api/auth/register")
    .send({
      fullName: "Doctor Test Patient",
      email: PATIENT_EMAIL,
      password: PASSWORD,
    })
    .expect(201);

  const patientLogin = await request(app)
    .post("/api/auth/login")
    .send({
      email: PATIENT_EMAIL,
      password: PASSWORD,
    });

  patientToken = patientLogin.body.token as string;

  doctorId = await createDoctor(
    DOCTOR_EMAIL,
    "Doctor Test Profile"
  );

  secondDoctorId = await createDoctor(
    SECOND_DOCTOR_EMAIL,
    "Second Doctor Profile"
  );

  staffToken = await createStaffAccount(
    STAFF_EMAIL,
    "Doctor Test Profile",
    doctorId
  );

  secondStaffToken = await createStaffAccount(
    SECOND_STAFF_EMAIL,
    "Second Doctor Profile",
    secondDoctorId
  );
});

afterAll(async () => {
  if (mongoose.connection.readyState === 1) {
    await User.deleteMany({
      email: {
        $in: [
          PATIENT_EMAIL,
          STAFF_EMAIL,
          SECOND_STAFF_EMAIL,
        ],
      },
    });

    await Doctor.deleteMany({
      email: {
        $in: [DOCTOR_EMAIL, SECOND_DOCTOR_EMAIL],
      },
    });
  }

  await mongoose.disconnect();
});

describe("MediBook Doctor API", () => {
  it("should allow a doctor to retrieve their own profile", async () => {
    const response = await request(app)
      .get("/api/doctors/me/profile")
      .set("Authorization", `Bearer ${staffToken}`);

    expect(response.status).toBe(200);
    expect(response.body.fullName).toBe("Doctor Test Profile");
    expect(response.body.email).toBe(DOCTOR_EMAIL);
    expect(response.body.specialty).toBe("General Medicine");
  });

  it("should allow a doctor to update their own profile", async () => {
    const response = await request(app)
      .put("/api/doctors/me/profile")
      .set("Authorization", `Bearer ${staffToken}`)
      .send({
        fullName: "Updated Doctor Name",
        specialty: "Cardiology",
        consultationFee: 120,
      });

    expect(response.status).toBe(200);
    expect(response.body.message).toBe(
      "Your doctor profile has been updated successfully."
    );

    expect(response.body.doctor.fullName).toBe(
      "Updated Doctor Name"
    );
    expect(response.body.doctor.specialty).toBe("Cardiology");
    expect(response.body.doctor.consultationFee).toBe(120);

    const updatedUser = await User.findOne({
      email: STAFF_EMAIL,
    });

    expect(updatedUser?.fullName).toBe("Updated Doctor Name");
  });

  it("should reject an invalid doctor profile update", async () => {
    const response = await request(app)
      .put("/api/doctors/me/profile")
      .set("Authorization", `Bearer ${staffToken}`)
      .send({
        fullName: "",
        specialty: "Cardiology",
        consultationFee: 120,
      });

    expect(response.status).toBe(400);
  });

  it("should allow a doctor to retrieve their weekly schedule", async () => {
    const response = await request(app)
      .get("/api/doctors/me/schedule")
      .set("Authorization", `Bearer ${staffToken}`);

    expect(response.status).toBe(200);
    expect(response.body.weeklySchedule).toHaveLength(7);
    expect(response.body.availabilityStatus).toBe("available");
    expect(response.body.appointmentDurationMinutes).toBe(60);
  });

  it("should allow a doctor to update their own schedule", async () => {
    const response = await request(app)
      .put("/api/doctors/me/schedule")
      .set("Authorization", `Bearer ${staffToken}`)
      .send({
        weeklySchedule: [
          {
            dayOfWeek: 1,
            startTime: "09:00",
            endTime: "17:00",
          },
          {
            dayOfWeek: 2,
            startTime: "10:00",
            endTime: "16:00",
          },
        ],
        unavailableDates: [
          "2027-01-01",
          "2027-01-01",
          "2027-01-02",
        ],
        availabilityStatus: "available",
      });

    expect(response.status).toBe(200);
    expect(response.body.message).toBe(
      "Your availability has been updated successfully."
    );

    expect(response.body.schedule.weeklySchedule).toHaveLength(2);
    expect(response.body.schedule.unavailableDates).toEqual([
      "2027-01-01",
      "2027-01-02",
    ]);
    expect(response.body.schedule.appointmentDurationMinutes).toBe(60);
  });

  it("should reject an invalid weekly schedule with duplicate days", async () => {
    const response = await request(app)
      .put("/api/doctors/me/schedule")
      .set("Authorization", `Bearer ${staffToken}`)
      .send({
        weeklySchedule: [
          {
            dayOfWeek: 1,
            startTime: "09:00",
            endTime: "17:00",
          },
          {
            dayOfWeek: 1,
            startTime: "10:00",
            endTime: "18:00",
          },
        ],
        unavailableDates: [],
        availabilityStatus: "available",
      });

    expect(response.status).toBe(400);
    expect(response.body.message).toContain(
      "valid working days and hours"
    );
  });

  it("should reject an invalid availability date", async () => {
    const response = await request(app)
      .put("/api/doctors/me/schedule")
      .set("Authorization", `Bearer ${staffToken}`)
      .send({
        weeklySchedule: [
          {
            dayOfWeek: 1,
            startTime: "09:00",
            endTime: "17:00",
          },
        ],
        unavailableDates: ["2027-02-30"],
        availabilityStatus: "available",
      });

    expect(response.status).toBe(400);
    expect(response.body.message).toContain(
      "Unavailable dates must be valid dates"
    );
  });

  it("should prevent a patient from accessing doctor-only endpoints", async () => {
    const profileResponse = await request(app)
      .get("/api/doctors/me/profile")
      .set("Authorization", `Bearer ${patientToken}`);

    expect(profileResponse.status).toBe(403);

    const scheduleResponse = await request(app)
      .get("/api/doctors/me/schedule")
      .set("Authorization", `Bearer ${patientToken}`);

    expect(scheduleResponse.status).toBe(403);
  });

  it("should reject unauthenticated access to doctor profile endpoints", async () => {
    const profileResponse = await request(app)
      .get("/api/doctors/me/profile");

    expect(profileResponse.status).toBe(401);

    const scheduleResponse = await request(app)
      .get("/api/doctors/me/schedule");

    expect(scheduleResponse.status).toBe(401);
  });

  it("should keep each doctor's profile separate from other doctors", async () => {
    const response = await request(app)
      .put("/api/doctors/me/profile")
      .set("Authorization", `Bearer ${staffToken}`)
      .send({
        fullName: "First Doctor Updated",
        specialty: "Neurology",
        consultationFee: 150,
      });

    expect(response.status).toBe(200);

    const secondDoctor = await Doctor.findById(secondDoctorId);

    expect(secondDoctor?.fullName).toBe("Second Doctor Profile");
    expect(secondDoctor?.specialty).toBe("General Medicine");
    expect(secondDoctor?.consultationFee).toBe(80);
  });

  it("should allow public access to the doctor directory", async () => {
    const response = await request(app)
      .get("/api/doctors");

    expect(response.status).toBe(200);
    expect(response.body.length).toBeGreaterThanOrEqual(2);
  });
});

