
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import StaffDashboard from "../components/StaffDashboard";

vi.mock("../services/socket", () => ({
  socket: {
    auth: {},
    on: vi.fn(),
    off: vi.fn(),
    connect: vi.fn(),
    disconnect: vi.fn(),
  },
}));

const mockFetch = vi.fn();

const staffUser = {
  id: "staff-001",
  fullName: "Dr Test Doctor",
  email: "doctor@example.com",
  role: "staff" as const,
};

const doctorProfile = {
  _id: "doctor-001",
  fullName: "Dr Test Doctor",
  specialty: "General Medicine",
  email: "doctor@example.com",
  consultationFee: 50,
  availabilityStatus: "available" as const,
  weeklySchedule: [
    {
      dayOfWeek: 1,
      startTime: "09:00",
      endTime: "17:00",
    },
  ],
  unavailableDates: [],
  appointmentDurationMinutes: 60,
};

const pendingAppointment = {
  _id: "appointment-001",
  patient: {
    _id: "patient-001",
    fullName: "Test Patient",
    email: "patient@example.com",
  },
  doctor: doctorProfile,
  appointmentDate: new Date(
    Date.now() + 2 * 24 * 60 * 60 * 1000
  ).toISOString(),
  reason: "General health consultation",
  status: "pending" as const,
};

const confirmedAppointment = {
  ...pendingAppointment,
  _id: "appointment-002",
  status: "confirmed" as const,
};

function mockResponse(data: unknown, ok = true) {
  return {
    ok,
    json: async () => data,
  };
}

function renderDashboard(onLogout = vi.fn()) {
  return render(
    <StaffDashboard
      token="test-staff-token"
      user={staffUser}
      onLogout={onLogout}
    />
  );
}

describe("MediBook Staff Dashboard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFetch.mockReset();

    mockFetch.mockResolvedValue(
      mockResponse([pendingAppointment])
    );

    vi.stubGlobal("fetch", mockFetch);
  });

  it("should display the staff dashboard and appointment statistics", async () => {
    renderDashboard();

    expect(
      await screen.findByRole("heading", {
        name: "Welcome, Dr Test Doctor!",
      })
    ).toBeInTheDocument();

    expect(
      screen.getByText("Total Appointments")
    ).toBeInTheDocument();

    expect(
      screen.getByText("Pending Requests")
    ).toBeInTheDocument();

    expect(
      screen.getByText("Confirmed")
    ).toBeInTheDocument();

    expect(
      screen.getByText("Completed")
    ).toBeInTheDocument();

    expect(
      screen.getByText("Test Patient")
    ).toBeInTheDocument();
  });

  it("should display and filter patient appointments", async () => {
    const user = userEvent.setup();

    mockFetch.mockResolvedValue(
      mockResponse([
        pendingAppointment,
        confirmedAppointment,
      ])
    );

    renderDashboard();

    await screen.findByRole("heading", {
      name: "Welcome, Dr Test Doctor!",
    });

    await user.click(
      screen.getByRole("button", {
        name: /Appointments/,
      })
    );

    expect(
      await screen.findByRole("heading", {
        name: "All Patient Appointments",
      })
    ).toBeInTheDocument();

    const filter = screen.getByLabelText("Filter by status");

    await user.selectOptions(filter, "pending");

    expect(
      screen.getByText("Showing 1 of 2 appointments")
    ).toBeInTheDocument();

    expect(
      screen.getByRole("heading", {
        name: "Test Patient",
      })
    ).toBeInTheDocument();
  });

  it("should confirm a pending appointment", async () => {
    const user = userEvent.setup();
    let appointmentConfirmed = false;

    mockFetch.mockImplementation(
      async (url: string, options?: RequestInit) => {
        const requestUrl = String(url);

        if (
          requestUrl.endsWith(
            "/appointments/appointment-001/status"
          ) &&
          options?.method === "PATCH"
        ) {
          appointmentConfirmed = true;

          return mockResponse({
            message: "Appointment updated successfully.",
          });
        }

        if (
          requestUrl.endsWith("/appointments") &&
          options?.method !== "PATCH"
        ) {
          return mockResponse([
            appointmentConfirmed
              ? confirmedAppointment
              : pendingAppointment,
          ]);
        }

        return mockResponse({});
      }
    );

    renderDashboard();

    await screen.findByRole("heading", {
      name: "Welcome, Dr Test Doctor!",
    });

    await user.click(
      screen.getByRole("button", {
        name: /Appointments/,
      })
    );

    // Check that the appointment is initially pending.
    expect(
      await screen.findByRole("button", {
        name: "Confirm",
      })
    ).toBeInTheDocument();

    // Confirm the appointment.
    await user.click(
      screen.getByRole("button", {
        name: "Confirm",
      })
    );

    // Verify that the correct API request was made.
    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith(
        "http://localhost:5000/api/appointments/appointment-001/status",
        expect.objectContaining({
          method: "PATCH",
          body: JSON.stringify({
            status: "confirmed",
          }),
        })
      );
    });

    // Verify that the appointment is now confirmed.
    await waitFor(() => {
      expect(
        screen.queryByRole("button", {
          name: "Confirm",
        })
      ).not.toBeInTheDocument();

      expect(
        screen.getByRole("button", {
          name: "Mark Completed",
        })
      ).toBeInTheDocument();
    });
  });

  it("should load and save doctor availability", async () => {
    const user = userEvent.setup();

    mockFetch.mockImplementation(
      async (url: string, options?: RequestInit) => {
        if (url.endsWith("/doctors/me/profile")) {
          return mockResponse(doctorProfile);
        }

        if (
          url.endsWith("/doctors/me/schedule") &&
          options?.method === "PUT"
        ) {
          return mockResponse({
            message:
              "Your availability has been updated successfully.",
          });
        }

        if (url.endsWith("/doctors/me/schedule")) {
          return mockResponse({
            weeklySchedule: doctorProfile.weeklySchedule,
            unavailableDates: [],
            availabilityStatus: "available",
          });
        }

        return mockResponse([pendingAppointment]);
      }
    );

    renderDashboard();

    await screen.findByRole("heading", {
      name: "Welcome, Dr Test Doctor!",
    });

    await user.click(
      screen.getByRole("button", {
        name: /My Availability/,
      })
    );

    expect(
      await screen.findByRole("heading", {
        name: "Manage My Availability",
      })
    ).toBeInTheDocument();

    expect(
      await screen.findByText("Weekly working hours")
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", {
        name: "Save Availability",
      })
    );

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith(
        "http://localhost:5000/api/doctors/me/schedule",
        expect.objectContaining({
          method: "PUT",
        })
      );
    });

    expect(
      await screen.findByText(
        "Your availability has been updated successfully."
      )
    ).toBeInTheDocument();
  });

  it("should update the doctor's profile", async () => {
    const user = userEvent.setup();

    mockFetch.mockImplementation(
      async (url: string, options?: RequestInit) => {
        if (
          url.endsWith("/doctors/me/profile") &&
          options?.method === "PUT"
        ) {
          return mockResponse({
            message:
              "Your profile has been updated successfully.",
            doctor: {
              ...doctorProfile,
              fullName: "Dr Updated Doctor",
              specialty: "Cardiology",
              consultationFee: 80,
            },
          });
        }

        if (url.endsWith("/doctors/me/profile")) {
          return mockResponse(doctorProfile);
        }

        if (url.endsWith("/doctors/me/schedule")) {
          return mockResponse({
            weeklySchedule: doctorProfile.weeklySchedule,
            unavailableDates: [],
            availabilityStatus: "available",
          });
        }

        return mockResponse([pendingAppointment]);
      }
    );

    renderDashboard();

    await screen.findByRole("heading", {
      name: "Welcome, Dr Test Doctor!",
    });

    await user.click(
      screen.getByRole("button", {
        name: /My Profile/,
      })
    );

    expect(
      await screen.findByRole("heading", {
        name: "My Doctor Profile",
      })
    ).toBeInTheDocument();

    await user.click(
      await screen.findByRole("button", {
        name: "Edit Profile",
      })
    );

    const nameInput = screen.getByLabelText("Full Name");
    const specialtyInput = screen.getByLabelText(
      "Medical Specialty"
    );
    const feeInput = screen.getByLabelText(
      "Consultation Fee (RM)"
    );

    await user.clear(nameInput);
    await user.type(nameInput, "Dr Updated Doctor");

    await user.clear(specialtyInput);
    await user.type(specialtyInput, "Cardiology");

    await user.clear(feeInput);
    await user.type(feeInput, "80");

    await user.click(
      screen.getByRole("button", {
        name: "Save Changes",
      })
    );

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith(
        "http://localhost:5000/api/doctors/me/profile",
        expect.objectContaining({
          method: "PUT",
          body: JSON.stringify({
            fullName: "Dr Updated Doctor",
            specialty: "Cardiology",
            consultationFee: 80,
          }),
        })
      );
    });

    expect(
      await screen.findByText("Dr Updated Doctor")
    ).toBeInTheDocument();
  });

  it("should call the logout function when Log Out is clicked", async () => {
    const user = userEvent.setup();
    const onLogout = vi.fn();

    renderDashboard(onLogout);

    await screen.findByRole("heading", {
      name: "Welcome, Dr Test Doctor!",
    });

    await user.click(
      screen.getByRole("button", {
        name: /Log Out/,
      })
    );

    expect(onLogout).toHaveBeenCalledTimes(1);
  });
});
