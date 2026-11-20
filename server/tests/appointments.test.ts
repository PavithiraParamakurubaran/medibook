
import "dotenv/config";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import request from "supertest";
import {
  vi,
  beforeAll,
  afterAll,
  beforeEach,
  describe,
  it,
  expect,
} from "vitest";

// Mock Socket.IO because these tests focus on HTTP API behaviour.
vi.mock("../src/socket", () => ({
  getIO: vi.fn(() => ({
    to: vi.fn(() => ({
      emit: vi.fn(),
    })),
  })),
}));

let app: (typeof import("../src/app"))["default"];
let User: (typeof import("../src/models/User"))["default"];
let Doctor: (typeof import("../src/models/Doctor"))["default"];
let Appointment: (typeof import("../src/models/Appointment"))["default"];

const PATIENT_EMAIL = "appointment.patient@example.com";
const OTHER_PATIENT_EMAIL = "appointment.other@example.com";
const DOCTOR_EMAIL = "appointment.doctor@example.com";
const SECOND_DOCTOR_EMAIL = "appointment.seconddoctor@example.com";
const STAFF_EMAIL = "appointment.staff@example.com";
const SECOND_STAFF_EMAIL = "appointment.secondstaff@example.com";

const PASSWORD = "TestPass123!";

let patientToken = "";
let otherPatientToken = "";
let staffToken = "";
let secondStaffToken = "";

let doctorId = "";
let secondDoctorId = "";
let appointmentDate = "";

const getTomorrowDateKey = () => {
  const tomorrow = new Date(Date.now() + 48 * 60 * 60 * 1000);

  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kuala_Lumpur",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(tomorrow);

  const values = Object.fromEntries(
    parts.map((part) => [part.type, part.value])
  );

  return `${values.year}-${values.month}-${values.day}`;
};

const registerAndLogin = async (email: string, fullName: string) => {
  await request(app)
    .post("/api/auth/register")
    .send({
      fullName,
      email,
      password: PASSWORD,
    })
    .expect(201);

  const loginResponse = await request(app)
    .post("/api/auth/login")
    .send({
      email,
      password: PASSWORD,
    });

  return loginResponse.body.token as string;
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

  const loginResponse = await request(app)
    .post("/api/auth/login")
    .send({
      email,
      password: PASSWORD,
    });

  return loginResponse.body.token as string;
};

const bookAppointment = (token: string, date = appointmentDate) =>
  request(app)
    .post("/api/appointments")
    .set("Authorization", `Bearer ${token}`)
    .send({
      doctorId,
      appointmentDate: date,
      reason: "General consultation",
    });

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

const createAppointmentForDoctor = async (
  linkedDoctorId: string,
  patientEmail: string
) => {
  const patient = await User.findOne({ email: patientEmail });

  if (!patient) {
    throw new Error("Test patient was not found.");
  }

  return Appointment.create({
    patient: patient._id,
    doctor: new mongoose.Types.ObjectId(linkedDoctorId),
    appointmentDate: new Date(appointmentDate),
    durationMinutes: 60,
    reason: "General consultation",
    status: "pending",
  });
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
  Appointment = (await import("../src/models/Appointment")).default;

  await Appointment.init();
});

beforeEach(async () => {
  await Appointment.deleteMany({});

  await User.deleteMany({
    email: {
      $in: [
        PATIENT_EMAIL,
        OTHER_PATIENT_EMAIL,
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

  patientToken = await registerAndLogin(
    PATIENT_EMAIL,
    "Appointment Test Patient"
  );

  otherPatientToken = await registerAndLogin(
    OTHER_PATIENT_EMAIL,
    "Other Test Patient"
  );

  doctorId = await createDoctor(
    DOCTOR_EMAIL,
    "Appointment Test Doctor"
  );

  secondDoctorId = await createDoctor(
    SECOND_DOCTOR_EMAIL,
    "Second Test Doctor"
  );

  staffToken = await createStaffAccount(
    STAFF_EMAIL,
    "Appointment Test Doctor",
    doctorId
  );

  secondStaffToken = await createStaffAccount(
    SECOND_STAFF_EMAIL,
    "Second Test Doctor",
    secondDoctorId
  );

  const dateKey = getTomorrowDateKey();

  appointmentDate = new Date(
    `${dateKey}T10:00:00+08:00`
  ).toISOString();
});

afterAll(async () => {
  if (mongoose.connection.readyState === 1) {
    await Appointment.deleteMany({});

    await User.deleteMany({
      email: {
        $in: [
          PATIENT_EMAIL,
          OTHER_PATIENT_EMAIL,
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

describe("MediBook Appointment API", () => {
  it("should allow a patient to book an available appointment", async () => {
    const response = await bookAppointment(patientToken);

    expect(response.status).toBe(201);
    expect(response.body.message).toBe(
      "Appointment booked successfully."
    );
    expect(response.body.appointment.status).toBe("pending");
    expect(response.body.appointment.reason).toBe(
      "General consultation"
    );
  });

  it("should allow a patient to view their own appointments", async () => {
    await bookAppointment(patientToken);

    const response = await request(app)
      .get("/api/appointments/my")
      .set("Authorization", `Bearer ${patientToken}`);

    expect(response.status).toBe(200);
    expect(response.body).toHaveLength(1);
    expect(response.body[0].reason).toBe("General consultation");
  });

  it("should allow a patient to cancel their own appointment", async () => {
    const booking = await bookAppointment(patientToken);
    const appointmentId = booking.body.appointment._id;

    const response = await request(app)
      .patch(`/api/appointments/${appointmentId}/cancel`)
      .set("Authorization", `Bearer ${patientToken}`);

    expect(response.status).toBe(200);
    expect(response.body.appointment.status).toBe("cancelled");
  });

  it("should prevent a patient from cancelling another patient's appointment", async () => {
    const booking = await bookAppointment(patientToken);
    const appointmentId = booking.body.appointment._id;

    const response = await request(app)
      .patch(`/api/appointments/${appointmentId}/cancel`)
      .set("Authorization", `Bearer ${otherPatientToken}`);

    expect(response.status).toBe(404);
  });

  it("should reject an appointment booked in the past", async () => {
    const pastDate = new Date(
      Date.now() - 24 * 60 * 60 * 1000
    ).toISOString();

    const response = await bookAppointment(patientToken, pastDate);

    expect(response.status).toBe(400);
  });

  it("should reject a duplicate appointment at an occupied time", async () => {
    const firstBooking = await bookAppointment(patientToken);

    expect(firstBooking.status).toBe(201);

    const secondBooking = await bookAppointment(otherPatientToken);

    expect(secondBooking.status).toBe(409);
  });

  it("should reject booking without authentication", async () => {
    const response = await request(app)
      .post("/api/appointments")
      .send({
        doctorId,
        appointmentDate,
        reason: "General consultation",
      });

    expect(response.status).toBe(401);
  });

  // Staff authorization tests

  it("should allow a doctor to view only their own appointments", async () => {
    await createAppointmentForDoctor(doctorId, PATIENT_EMAIL);
    await createAppointmentForDoctor(
      secondDoctorId,
      OTHER_PATIENT_EMAIL
    );

    const response = await request(app)
      .get("/api/appointments")
      .set("Authorization", `Bearer ${staffToken}`);

    expect(response.status).toBe(200);
    expect(response.body).toHaveLength(1);

    expect(
      response.body.every(
        (appointment: any) =>
          appointment.doctor._id === doctorId
      )
    ).toBe(true);
  });

  it("should prevent a doctor from updating another doctor's appointment", async () => {
    const appointment = await createAppointmentForDoctor(
      secondDoctorId,
      OTHER_PATIENT_EMAIL
    );

    const response = await request(app)
      .patch(`/api/appointments/${appointment._id}/status`)
      .set("Authorization", `Bearer ${staffToken}`)
      .send({
        status: "confirmed",
      });

    expect(response.status).toBe(404);

    const unchangedAppointment = await Appointment.findById(
      appointment._id
    );

    expect(unchangedAppointment?.status).toBe("pending");
  });

  it("should reject unauthenticated access to the staff appointment list", async () => {
    const response = await request(app)
      .get("/api/appointments");

    expect(response.status).toBe(401);
  });

  it("should prevent a patient from accessing the staff appointment list", async () => {
    const response = await request(app)
      .get("/api/appointments")
      .set("Authorization", `Bearer ${patientToken}`);

    expect(response.status).toBe(403);
  });


  it("should reject booking when the doctor is unavailable", async () => {
    await Doctor.findByIdAndUpdate(doctorId, {
      availabilityStatus: "unavailable",
    });

    const response = await bookAppointment(patientToken);

    expect(response.status).toBe(400);
    expect(response.body.message).toBe(
      "This doctor is currently unavailable."
    );
  });

  it("should reject booking outside the doctor's working hours", async () => {
    const dateKey = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kuala_Lumpur",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(appointmentDate));

    const outsideWorkingHours = new Date(
      `${dateKey}T18:00:00+08:00`
    ).toISOString();

    const response = await bookAppointment(
      patientToken,
      outsideWorkingHours
    );

    expect(response.status).toBe(409);
    expect(response.body.message).toContain(
      "outside the doctor's working hours"
    );
  });

  it("should reject booking on the doctor's unavailable date", async () => {
    const dateKey = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kuala_Lumpur",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(appointmentDate));

    await Doctor.findByIdAndUpdate(doctorId, {
      unavailableDates: [dateKey],
    });

    const response = await bookAppointment(patientToken);

    expect(response.status).toBe(409);
    expect(response.body.message).toContain(
      "unavailable or outside"
    );
  });

  it("should reject booking with an invalid doctor ID", async () => {
    const response = await request(app)
      .post("/api/appointments")
      .set("Authorization", `Bearer ${patientToken}`)
      .send({
        doctorId: "invalid-doctor-id",
        appointmentDate,
        reason: "General consultation",
      });

    expect(response.status).toBe(400);
  });

  it("should allow another patient to book a slot after the previous appointment is cancelled", async () => {
    const firstBooking = await bookAppointment(patientToken);

    expect(firstBooking.status).toBe(201);

    const appointmentId = firstBooking.body.appointment._id;

    const cancellation = await request(app)
      .patch(`/api/appointments/${appointmentId}/cancel`)
      .set("Authorization", `Bearer ${patientToken}`);

    expect(cancellation.status).toBe(200);
    expect(cancellation.body.appointment.status).toBe("cancelled");

    const secondBooking = await bookAppointment(otherPatientToken);

    expect(secondBooking.status).toBe(201);
    expect(secondBooking.body.appointment.status).toBe("pending");
  });


  it("should return available appointment slots for a selected date", async () => {
    const dateKey = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kuala_Lumpur",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(appointmentDate));

    const response = await request(app)
      .get(`/api/appointments/availability/${doctorId}/slots`)
      .query({ date: dateKey });

    expect(response.status).toBe(200);
    expect(response.body.doctorId).toBe(doctorId);
    expect(response.body.durationMinutes).toBe(60);
    expect(response.body.slots).toHaveLength(8);
    expect(response.body.slots.every((slot: any) => slot.available)).toBe(true);
  });

  it("should mark a booked appointment slot as unavailable", async () => {
    await bookAppointment(patientToken);

    const dateKey = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kuala_Lumpur",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(appointmentDate));

    const response = await request(app)
      .get(`/api/appointments/availability/${doctorId}/slots`)
      .query({ date: dateKey });

    expect(response.status).toBe(200);

    const bookedSlot = response.body.slots.find(
      (slot: any) => slot.time === "10:00"
    );

    const availableSlot = response.body.slots.find(
      (slot: any) => slot.time === "09:00"
    );

    expect(bookedSlot).toBeDefined();
    expect(bookedSlot.available).toBe(false);
    expect(availableSlot.available).toBe(true);
  });

  it("should return the correct appointment count and colour in the monthly calendar", async () => {
    await bookAppointment(patientToken);

    const dateKey = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kuala_Lumpur",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(appointmentDate));

    const month = dateKey.slice(0, 7);

    const response = await request(app)
      .get(`/api/appointments/availability/${doctorId}`)
      .query({ month });

    expect(response.status).toBe(200);
    expect(response.body.month).toBe(month);

    const selectedDay = response.body.days.find(
      (day: any) => day.date === dateKey
    );

    expect(selectedDay).toBeDefined();
    expect(selectedDay.appointmentCount).toBe(1);
    expect(selectedDay.colour).toBe("blue");
    expect(selectedDay.isWorkingDay).toBe(true);
  });

  it("should mark a doctor's unavailable date in the monthly calendar", async () => {
    const dateKey = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kuala_Lumpur",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(appointmentDate));

    await Doctor.findByIdAndUpdate(doctorId, {
      unavailableDates: [dateKey],
    });

    const month = dateKey.slice(0, 7);

    const response = await request(app)
      .get(`/api/appointments/availability/${doctorId}`)
      .query({ month });

    expect(response.status).toBe(200);

    const selectedDay = response.body.days.find(
      (day: any) => day.date === dateKey
    );

    expect(selectedDay).toBeDefined();
    expect(selectedDay.colour).toBe("unavailable");
    expect(selectedDay.isWorkingDay).toBe(false);
  });

});
