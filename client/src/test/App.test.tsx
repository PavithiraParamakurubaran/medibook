
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "../App";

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

function mockResponse(data: unknown, ok = true) {
  return {
    ok,
    json: async () => data,
  };
}

describe("MediBook Patient Application", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    vi.stubGlobal("fetch", mockFetch);
    mockFetch.mockReset();
  });

  it("should display the MediBook sign-in page", () => {
    render(<App />);

    expect(
      screen.getByRole("heading", {
        name: "Sign in to MediBook",
      })
    ).toBeInTheDocument();

    expect(
      screen.getByLabelText("Email Address")
    ).toBeInTheDocument();

    expect(
      screen.getByLabelText("Password")
    ).toBeInTheDocument();

    expect(
  screen.getAllByRole("button", {
    name: "Sign In",
  })
).toHaveLength(2);
  });

  it("should switch to the patient registration form", async () => {
    const user = userEvent.setup();

    render(<App />);

    await user.click(
      screen.getByRole("button", { name: "Register" })
    );

    expect(
      screen.getByRole("heading", {
        name: "Create your account",
      })
    ).toBeInTheDocument();

    expect(
      screen.getByLabelText("Full Name")
    ).toBeInTheDocument();

    expect(
      screen.getByLabelText("Register As")
    ).toHaveValue("patient");

    expect(
      screen.getByRole("button", {
        name: "Create Account",
      })
    ).toBeInTheDocument();
  });

  it("should display doctor registration fields when doctor is selected", async () => {
    const user = userEvent.setup();

    render(<App />);

    await user.click(
      screen.getByRole("button", { name: "Register" })
    );

    await user.selectOptions(
      screen.getByLabelText("Register As"),
      "doctor"
    );

    expect(
      screen.getByLabelText("Medical Specialty")
    ).toBeInTheDocument();

    expect(
      screen.getByLabelText("Consultation Fee (RM)")
    ).toBeInTheDocument();

    expect(
      screen.getByLabelText("Doctor Registration Code")
    ).toBeInTheDocument();
  });

  it("should display an error when login credentials are rejected", async () => {
    const user = userEvent.setup();

   mockFetch.mockResolvedValue(
  mockResponse(
    { message: "Invalid email or password." },
    false
  )
);

    render(<App />);

    await user.type(
      screen.getByLabelText("Email Address"),
      "patient@example.com"
    );

    await user.type(
      screen.getByLabelText("Password"),
      "wrongpassword123"
    );

    const signInButtons = screen.getAllByRole("button", {
  name: "Sign In",
});

await user.click(signInButtons[1]);

    await user.click(signInButtons[1]);

    expect(
      await screen.findByText("Invalid email or password.")
    ).toBeInTheDocument();
  });

  it("should log in successfully and display the patient dashboard", async () => {
    const user = userEvent.setup();

    mockFetch
      .mockResolvedValueOnce(
        mockResponse({
          message: "Login successful.",
          token: "test-patient-token",
          user: {
            id: "patient-001",
            fullName: "Test Patient",
            email: "patient@example.com",
            role: "patient",
          },
        })
      )
      .mockResolvedValueOnce(mockResponse([]))
      .mockResolvedValueOnce(mockResponse([]));

    render(<App />);

    await user.type(
      screen.getByLabelText("Email Address"),
      "patient@example.com"
    );

    await user.type(
      screen.getByLabelText("Password"),
      "password123"
    );

    const signInButtons = screen.getAllByRole("button", {
  name: "Sign In",
});

await user.click(signInButtons[1]);

    await user.click(signInButtons[1]);

    expect(
      await screen.findByRole("heading", {
        name: "Hello, Test Patient!",
      })
    ).toBeInTheDocument();

    expect(
      sessionStorage.getItem("medibook_token")
    ).toBe("test-patient-token");

    expect(
      sessionStorage.getItem("medibook_user")
    ).toContain("Test Patient");
  });
});
