
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { socket } from "./services/socket";
import "./App.css";
import StaffDashboard from "./components/StaffDashboard";

type User = {
  id: string;
  fullName: string;
  email: string;
  role: "patient" | "staff";
};

type Doctor = {
  _id: string;
  fullName: string;
  specialty: string;
  email: string;
  consultationFee: number;
  availabilityStatus: "available" | "unavailable";
  weeklySchedule?: {
    dayOfWeek: number;
    startTime: string;
    endTime: string;
  }[];
  unavailableDates?: string[];
};

type AvailabilityDay = {
  date: string;
  appointmentCount: number;
  colour: "green" | "blue" | "yellow" | "orange" | "red" | "unavailable";
  isWorkingDay: boolean;
};

type AppointmentSlot = {
  time: string;
  dateTime: string;
  available: boolean;
};

type Appointment = {
  _id: string;
  doctor: Doctor | string;
  appointmentDate: string;
  reason: string;
  status: "pending" | "confirmed" | "cancelled" | "completed";
};

type AuthResponse = {
  message: string;
  token?: string;
  user?: User;
};
type PatientProfile = {
  id: string;
  fullName: string;
  email: string;
  role: "patient";
  phoneNumber: string;
  dateOfBirth: string;
  gender: "Male" | "Female" | "Other" | "";
  address: string;
};

const API_URL =
  import.meta.env.VITE_API_URL || "http://localhost:5000/api";

function App() {
  const [isLogin, setIsLogin] = useState(true);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
    const [accountType, setAccountType] = useState<"patient" | "doctor">("patient");
  const [doctorRegistrationCode, setDoctorRegistrationCode] = useState("");
  const [specialty, setSpecialty] = useState("");
  const [consultationFee, setConsultationFee] = useState("");

  const [token, setToken] = useState(
    () => sessionStorage.getItem("medibook_token") || ""
  );

  const [user, setUser] = useState<User | null>(() => {
    const saved = sessionStorage.getItem("medibook_user");
    if (!saved) return null;

    try {
      return JSON.parse(saved) as User;
    } catch {
      sessionStorage.removeItem("medibook_user");
      return null;
    }
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [activePage, setActivePage] = useState("dashboard");
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState("");
  const [socketStatus, setSocketStatus] = useState("Disconnected");
  const [notifications, setNotifications] = useState<string[]>([]);
  const [patientProfile, setPatientProfile] =
  useState<PatientProfile | null>(null);

const [profileForm, setProfileForm] = useState({
  fullName: "",
  phoneNumber: "",
  dateOfBirth: "",
  gender: "",
  address: "",
});

const [profileLoading, setProfileLoading] = useState(false);
const [profileSaving, setProfileSaving] = useState(false);
const [profileError, setProfileError] = useState("");
const [profileMessage, setProfileMessage] = useState("");

  const [selectedDoctor, setSelectedDoctor] = useState("");
  const [appointmentDate, setAppointmentDate] = useState("");
  const [selectedCalendarDate, setSelectedCalendarDate] = useState("");
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  });
  const [availabilityDays, setAvailabilityDays] = useState<AvailabilityDay[]>([]);
  const [availableSlots, setAvailableSlots] = useState<AppointmentSlot[]>([]);
  const [availabilityLoading, setAvailabilityLoading] = useState(false);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [availabilityError, setAvailabilityError] = useState("");
  const [reason, setReason] = useState("");
  const [bookingMessage, setBookingMessage] = useState("");
  const [bookingError, setBookingError] = useState("");
  const [bookingLoading, setBookingLoading] = useState(false);

  const authHeaders = useMemo(
    () => ({
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    }),
    [token]
  );

  const fetchDoctors = useCallback(async () => {
    const response = await fetch(`${API_URL}/doctors`);

    if (!response.ok) {
      throw new Error("Unable to load doctors.");
    }

    const data: Doctor[] = await response.json();
    setDoctors(data);
  }, []);

  const fetchAppointments = useCallback(async () => {
    if (!token) return;

    const response = await fetch(`${API_URL}/appointments/my`, {
      headers: authHeaders,
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || "Unable to load appointments.");
    }

    setAppointments(data);
  }, [authHeaders, token]);

  const refreshDashboard = useCallback(async () => {
    setDataLoading(true);
    setDataError("");

    try {
      await Promise.all([fetchDoctors(), fetchAppointments()]);
    } catch (err) {
      setDataError(
        err instanceof Error ? err.message : "Unable to load dashboard."
      );
    } finally {
      setDataLoading(false);
    }
  }, [fetchDoctors, fetchAppointments]);

  // Fetch dashboard data after login.
  useEffect(() => {
    if (user && token && user.role === "patient") {
      void refreshDashboard();
    }
  }, [user, token, refreshDashboard]);
  const fetchPatientProfile = useCallback(async () => {
  if (!token) return;

  setProfileLoading(true);
  setProfileError("");
  setProfileMessage("");

  try {
    const response = await fetch(`${API_URL}/users/me`, {
      headers: authHeaders,
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || "Unable to load your profile.");
    }

    setPatientProfile(data);

    setProfileForm({
      fullName: data.fullName || "",
      phoneNumber: data.phoneNumber || "",
      dateOfBirth: data.dateOfBirth || "",
      gender: data.gender || "",
      address: data.address || "",
    });
  } catch (err) {
    setProfileError(
      err instanceof Error ? err.message : "Unable to load your profile."
    );
  } finally {
    setProfileLoading(false);
  }
}, [token, authHeaders]);

useEffect(() => {
  if (user?.role === "patient" && activePage === "profile") {
    void fetchPatientProfile();
  }
}, [user, activePage, fetchPatientProfile]);

const handleSaveProfile = async (event: FormEvent<HTMLFormElement>) => {
  event.preventDefault();

  setProfileError("");
  setProfileMessage("");

  if (!profileForm.fullName.trim()) {
    setProfileError("Please enter your full name.");
    return;
  }

  setProfileSaving(true);

  try {
    const response = await fetch(`${API_URL}/users/me`, {
      method: "PUT",
      headers: authHeaders,
      body: JSON.stringify({
        fullName: profileForm.fullName,
        phoneNumber: profileForm.phoneNumber,
        dateOfBirth: profileForm.dateOfBirth,
        gender: profileForm.gender,
        address: profileForm.address,
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || "Unable to update your profile.");
    }

    setPatientProfile(data.user);

    // Update the displayed name throughout the patient dashboard.
    if (user) {
      const updatedUser = {
        ...user,
        fullName: data.user.fullName,
      };

      setUser(updatedUser);
      sessionStorage.setItem(
        "medibook_user",
        JSON.stringify(updatedUser)
      );
    }

    setProfileForm({
      fullName: data.user.fullName || "",
      phoneNumber: data.user.phoneNumber || "",
      dateOfBirth: data.user.dateOfBirth || "",
      gender: data.user.gender || "",
      address: data.user.address || "",
    });

    setProfileMessage("Your profile has been updated successfully.");
  } catch (err) {
    setProfileError(
      err instanceof Error ? err.message : "Unable to update your profile."
    );
  } finally {
    setProfileSaving(false);
  }
};

  // Secure Socket.IO connection and live appointment updates.
  useEffect(() => {
    if (!token || !user) {
      socket.disconnect();
      setSocketStatus("Disconnected");
      return;
    }

    const handleConnect = () => setSocketStatus("Connected");
    const handleDisconnect = () => setSocketStatus("Disconnected");
    const handleConnectionError = () => setSocketStatus("Connection failed");

    const handleAppointmentUpdate = (data: {
  message?: string;
  status?: string;
}) => {
  if (user.role === "patient") {
    setNotifications((previous) => [
      data.message || `Appointment updated: ${data.status || "Updated"}`,
      ...previous,
    ].slice(0, 5));

    void fetchAppointments();
  }
};

    socket.auth = { token };

    socket.on("connect", handleConnect);
    socket.on("disconnect", handleDisconnect);
    socket.on("connect_error", handleConnectionError);
    socket.on("appointment:statusUpdated", handleAppointmentUpdate);

    socket.connect();

    return () => {
      socket.off("connect", handleConnect);
      socket.off("disconnect", handleDisconnect);
      socket.off("connect_error", handleConnectionError);
      socket.off("appointment:statusUpdated", handleAppointmentUpdate);
      socket.disconnect();
    };
  }, [token, user, fetchAppointments]);

  
  // Load monthly appointment occupancy whenever the doctor or month changes.
  useEffect(() => {
    if (!selectedDoctor || activePage !== "book") {
      setAvailabilityDays([]);
      return;
    }

    const controller = new AbortController();

    const loadMonthlyAvailability = async () => {
      setAvailabilityLoading(true);
      setAvailabilityError("");

      try {
        const response = await fetch(
          `${API_URL}/appointments/availability/${selectedDoctor}?month=${calendarMonth}`,
          { signal: controller.signal }
        );
        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.message || "Unable to load calendar availability.");
        }

        setAvailabilityDays(data.days || []);
      } catch (err) {
        if (!controller.signal.aborted) {
          setAvailabilityError(
            err instanceof Error ? err.message : "Unable to load calendar."
          );
        }
      } finally {
        if (!controller.signal.aborted) setAvailabilityLoading(false);
      }
    };

    void loadMonthlyAvailability();
    return () => controller.abort();
  }, [selectedDoctor, calendarMonth, activePage]);

  // Load 60-minute time slots after a patient selects a calendar date.
  useEffect(() => {
    if (!selectedDoctor || !selectedCalendarDate || activePage !== "book") {
      setAvailableSlots([]);
      return;
    }

    const controller = new AbortController();

    const loadDailySlots = async () => {
      setSlotsLoading(true);
      setAvailabilityError("");
      setAppointmentDate("");

      try {
        const response = await fetch(
          `${API_URL}/appointments/availability/${selectedDoctor}/slots?date=${selectedCalendarDate}`,
          { signal: controller.signal }
        );
        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.message || "Unable to load appointment slots.");
        }

        setAvailableSlots(data.slots || []);
      } catch (err) {
        if (!controller.signal.aborted) {
          setAvailabilityError(
            err instanceof Error ? err.message : "Unable to load time slots."
          );
          setAvailableSlots([]);
        }
      } finally {
        if (!controller.signal.aborted) setSlotsLoading(false);
      }
    };

    void loadDailySlots();
    return () => controller.abort();
  }, [selectedDoctor, selectedCalendarDate, activePage]);

  const changeCalendarMonth = (offset: number) => {
    const [year, month] = calendarMonth.split("-").map(Number);
    const next = new Date(year, month - 1 + offset, 1);
    setCalendarMonth(
      `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}`
    );
    setSelectedCalendarDate("");
    setAppointmentDate("");
  };

  const calendarMonthLabel = new Date(
    Number(calendarMonth.slice(0, 4)),
    Number(calendarMonth.slice(5, 7)) - 1,
    1
  ).toLocaleDateString("en-MY", { month: "long", year: "numeric" });

  const calendarCells = (() => {
    const [year, month] = calendarMonth.split("-").map(Number);
    const firstWeekday = new Date(year, month - 1, 1).getDay();
    const mondayFirstOffset = (firstWeekday + 6) % 7;
    const daysInMonth = new Date(year, month, 0).getDate();

    return [
      ...Array.from({ length: mondayFirstOffset }, () => null),
      ...Array.from({ length: daysInMonth }, (_, index) => {
        const day = index + 1;
        return `${calendarMonth}-${String(day).padStart(2, "0")}`;
      }),
    ];
  })();

  const todayDateKey = (() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  })();

  // Refresh the visible calendar and slots when another client books or cancels.
  useEffect(() => {
    if (!token || user?.role !== "patient" || !selectedDoctor || activePage !== "book") {
      return;
    }

    const handleAvailabilityUpdate = async (event: { doctorId?: string }) => {
      if (event.doctorId !== selectedDoctor) return;

      try {
        const monthResponse = await fetch(
          `${API_URL}/appointments/availability/${selectedDoctor}?month=${calendarMonth}`
        );
        if (monthResponse.ok) {
          const monthData = await monthResponse.json();
          setAvailabilityDays(monthData.days || []);
        }

        if (selectedCalendarDate) {
          const slotsResponse = await fetch(
            `${API_URL}/appointments/availability/${selectedDoctor}/slots?date=${selectedCalendarDate}`
          );
          if (slotsResponse.ok) {
            const slotsData = await slotsResponse.json();
            setAvailableSlots(slotsData.slots || []);
            setAppointmentDate("");
          }
        }
      } catch (err) {
        console.error("Refresh availability error:", err);
      }
    };

    socket.on("appointment:availabilityUpdated", handleAvailabilityUpdate);
    return () => {
      socket.off("appointment:availabilityUpdated", handleAvailabilityUpdate);
    };
  }, [token, user, selectedDoctor, selectedCalendarDate, calendarMonth, activePage]);

  const handleAuthSubmit = async (event: FormEvent<HTMLFormElement>) => {
  event.preventDefault();
  setError("");
  setSuccess("");
  setLoading(true);

  try {
    const endpoint = isLogin ? "/auth/login" : "/auth/register";

    const body = isLogin
      ? { email, password }
      : {
          fullName,
          email,
          password,
          accountType,
          ...(accountType === "doctor"
            ? {
                doctorRegistrationCode,
                specialty,
                consultationFee: Number(consultationFee),
              }
            : {}),
        };

    const response = await fetch(`${API_URL}${endpoint}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    const data: AuthResponse = await response.json();

    if (!response.ok) {
      throw new Error(data.message || "Authentication failed.");
    }

    if (isLogin) {
      if (!data.token || !data.user) {
        throw new Error("Invalid login response.");
      }

      sessionStorage.setItem("medibook_token", data.token);
      sessionStorage.setItem("medibook_user", JSON.stringify(data.user));

      setToken(data.token);
      setUser(data.user);
      setPassword("");
      setActivePage("dashboard");
    } else {
      setSuccess(
        accountType === "doctor"
          ? "Doctor account created successfully! Please sign in."
          : "Patient account created successfully! Please sign in."
      );

      setIsLogin(true);
      setFullName("");
      setEmail("");
      setPassword("");
      setAccountType("patient");
      setDoctorRegistrationCode("");
      setSpecialty("");
      setConsultationFee("");
    }
  } catch (err) {
    setError(err instanceof Error ? err.message : "Unable to connect.");
  } finally {
    setLoading(false);
  }
};


  const handleLogout = () => {
    socket.disconnect();
    sessionStorage.removeItem("medibook_token");
    sessionStorage.removeItem("medibook_user");

    setToken("");
    setUser(null);
    setDoctors([]);
    setAppointments([]);
    setNotifications([]);
    setFullName("");
    setEmail("");
    setPassword("");
    setActivePage("dashboard");
    setError("");
    setSuccess("");
  };

  const handleBooking = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBookingError("");
    setBookingMessage("");

    if (!selectedDoctor || !appointmentDate || !reason.trim()) {
      setBookingError("Please select a doctor, an available date and time slot, and enter your reason.");
      return;
    }

    if (new Date(appointmentDate) <= new Date()) {
      setBookingError("Please select a future appointment date and time.");
      return;
    }

    setBookingLoading(true);

    try {
      const response = await fetch(`${API_URL}/appointments`, {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          doctorId: selectedDoctor,
          appointmentDate,
          reason: reason.trim(),
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Unable to book appointment.");
      }

      setBookingMessage("Appointment booked successfully!");
      setSelectedDoctor("");
      setAppointmentDate("");
      setSelectedCalendarDate("");
      setAvailableSlots([]);
      setReason("");

      await fetchAppointments();
      setActivePage("appointments");
    } catch (err) {
      setBookingError(
        err instanceof Error ? err.message : "Unable to book appointment."
      );
    } finally {
      setBookingLoading(false);
    }
  };

  const handleCancel = async (appointmentId: string) => {
    const confirmed = window.confirm(
      "Are you sure you want to cancel this appointment?"
    );

    if (!confirmed) return;

    try {
      const response = await fetch(
        `${API_URL}/appointments/${appointmentId}/cancel`,
        {
          method: "PATCH",
          headers: authHeaders,
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Unable to cancel appointment.");
      }

      await fetchAppointments();
    } catch (err) {
      window.alert(
        err instanceof Error ? err.message : "Unable to cancel appointment."
      );
    }
  };

  const now = new Date();

const upcomingAppointments = appointments
  .filter(
    (appointment) =>
      ["pending", "confirmed"].includes(appointment.status) &&
      new Date(appointment.appointmentDate) >= now
  )
  .sort(
    (a, b) =>
      new Date(a.appointmentDate).getTime() -
      new Date(b.appointmentDate).getTime()
  );

const pendingAppointments = appointments.filter(
  (appointment) => appointment.status === "pending"
);

// Sort all patient appointments:
// Upcoming appointments first (nearest date first),
// followed by past appointments (most recent first).
const sortedAppointments = [...appointments].sort((a, b) => {
  const dateA = new Date(a.appointmentDate).getTime();
  const dateB = new Date(b.appointmentDate).getTime();

  const aIsUpcoming = dateA >= now.getTime();
  const bIsUpcoming = dateB >= now.getTime();

  if (aIsUpcoming && !bIsUpcoming) return -1;
  if (!aIsUpcoming && bIsUpcoming) return 1;

  return aIsUpcoming ? dateA - dateB : dateB - dateA;
});

  const getDoctor = (appointment: Appointment) => {
    return typeof appointment.doctor === "string"
      ? null
      : appointment.doctor;
  };

  const formatDate = (date: string) =>
    new Date(date).toLocaleString("en-MY", {
      dateStyle: "medium",
      timeStyle: "short",
    });

  const statusClass = (status: string) => `status-badge status-${status}`;

  // Login and registration.
  if (!user || !token) {
    return (
      <main className="auth-layout">
        <section className="auth-visual">
          <div className="visual-content">
            <div className="visual-brand">
  <img
    src="/logo.png"
    alt="MediBook Logo"
    className="brand-logo"
  />
</div>

            <div className="visual-message">
              <p className="eyebrow">YOUR HEALTH, OUR PRIORITY</p>
              <h1>
                Healthcare made
                <br />
                simpler for everyone.
              </h1>
              <p>
                Book appointments, connect with healthcare professionals
                and manage your visits with ease.
              </p>

            </div>

            <p className="visual-footer">
              MediBook — Hospital Appointment Booking and Management System
            </p>
          </div>
        </section>

        <section className="auth-panel">
          <div className="auth-card">
            <div className="mobile-brand">
              <div className="brand-icon">M+</div>
              <span>MediBook</span>
            </div>

            <div className="form-heading">
              <p className="eyebrow">
                {isLogin ? "WELCOME BACK" : "GET STARTED"}
              </p>
              <h2>{isLogin ? "Sign in to MediBook" : "Create your account"}</h2>
              <p>
                {isLogin
                  ? "Enter your details to access your account."
                  : "Create a patient or doctor account to use MediBook."}
              </p>
            </div>

            <div className="auth-tabs">
              <button
                type="button"
                className={isLogin ? "active-tab" : ""}
                onClick={() => {
                  setIsLogin(true);
                  setError("");
                  setSuccess("");
                }}
              >
                Sign In
              </button>
              <button
                type="button"
                className={!isLogin ? "active-tab" : ""}
                onClick={() => {
                  setIsLogin(false);
                  setError("");
                  setSuccess("");
                }}
              >
                Register
              </button>
            </div>

            <form onSubmit={handleAuthSubmit}>
              
{!isLogin && (
  <>
    <div className="form-group">
      <label htmlFor="accountType">Register As</label>
      <select
        id="accountType"
        value={accountType}
        onChange={(event) =>
          setAccountType(event.target.value as "patient" | "doctor")
        }
      >
        <option value="patient">Patient</option>
        <option value="doctor">Doctor / Staff</option>
      </select>
    </div>

    <div className="form-group">
      <label htmlFor="fullName">Full Name</label>
      <input
        id="fullName"
        type="text"
        placeholder="Enter your full name"
        value={fullName}
        onChange={(event) => setFullName(event.target.value)}
        autoComplete="name"
        required
      />
    </div>
  </>
)}


              <div className="form-group">
                <label htmlFor="email">Email Address</label>
                <input
                  id="email"
                  type="email"
                  placeholder="Enter your email address"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  autoComplete="email"
                  required
                />
              </div>

              <div className="form-group">
                <label htmlFor="password">Password</label>
                <input
                  id="password"
                  type="password"
                  placeholder="Enter your password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  autoComplete={isLogin ? "current-password" : "new-password"}
                  minLength={8}
                  required
                />
                {!isLogin && (
                  <small>Password must contain at least 8 characters.</small>
                )}
              </div>

              {!isLogin && accountType === "doctor" && (
                <>
                  <div className="form-group">
                    <label htmlFor="specialty">Medical Specialty</label>
                    <input
                      id="specialty"
                      type="text"
                      placeholder="e.g. General Medicine"
                      value={specialty}
                      onChange={(event) => setSpecialty(event.target.value)}
                      required
                    />
                  </div>

                  <div className="form-group">
                    <label htmlFor="consultationFee">Consultation Fee (RM)</label>
                    <input
                      id="consultationFee"
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="e.g. 80"
                      value={consultationFee}
                      onChange={(event) => setConsultationFee(event.target.value)}
                      required
                    />
                  </div>

                  <div className="form-group">
                    <label htmlFor="doctorRegistrationCode">
                      Doctor Registration Code
                    </label>
                    <input
                      id="doctorRegistrationCode"
                      type="password"
                      placeholder="Enter the secret registration code"
                      value={doctorRegistrationCode}
                      onChange={(event) =>
                        setDoctorRegistrationCode(event.target.value)
                      }
                      autoComplete="off"
                      required
                    />
                    <small>
                      Enter the authorised MediBook doctor registration code.
                    </small>
                  </div>
                </>
              )}

              {error && <div className="message error-message">{error}</div>}
              {success && (
                <div className="message success-message">{success}</div>
              )}

              <button className="submit-button" type="submit" disabled={loading}>
                {loading
                  ? "Please wait..."
                  : isLogin
                    ? "Sign In"
                    : "Create Account"}
              </button>
            </form>

            <p className="form-footer">
              {isLogin ? "Don't have an account? " : "Already have an account? "}
              <button
                type="button"
                onClick={() => {
                  setIsLogin(!isLogin);
                  setError("");
                  setSuccess("");
                }}
              >
                {isLogin ? "Register here" : "Sign in"}
              </button>
            </p>

            <p className="privacy-note">
              Your account information is protected by MediBook authentication.
            </p>
          </div>
        </section>
      </main>
    );
  }

  // Staff login is supported by the API, but the staff dashboard is a
  // separate implementation milestone.
  if (user.role === "staff") {
  return (
    <StaffDashboard
      token={token}
      user={user}
      onLogout={handleLogout}
    />
  );
}

  return (
    <div className="dashboard-layout">
      <aside className="sidebar">
        <div className="sidebar-brand">
          <div className="brand-icon">M+</div>
          <span>MediBook</span>
        </div>

        <p className="sidebar-label">PATIENT MENU</p>

        <button
          className={activePage === "dashboard" ? "nav-link active" : "nav-link"}
          onClick={() => setActivePage("dashboard")}
        >
          <span>⌂</span> Dashboard
        </button>

        <button
          className={activePage === "doctors" ? "nav-link active" : "nav-link"}
          onClick={() => setActivePage("doctors")}
        >
          <span>✚</span> Find Doctors
        </button>

        <button
          className={activePage === "book" ? "nav-link active" : "nav-link"}
          onClick={() => setActivePage("book")}
        >
          <span>▣</span> Book Appointment
        </button>

        <button
          className={
            activePage === "appointments" ? "nav-link active" : "nav-link"
          }
          onClick={() => setActivePage("appointments")}
        >
          <span>▤</span> My Appointments
        </button>

        <button
          className={
            activePage === "notifications" ? "nav-link active" : "nav-link"
          }
          onClick={() => setActivePage("notifications")}
        >
          <span>♧</span> Notifications
          {notifications.length > 0 && (
            <span className="notification-count">{notifications.length}</span>
          )}
        </button>

        <button
  className={activePage === "profile" ? "nav-link active" : "nav-link"}
  onClick={() => setActivePage("profile")}
>
  <span>♙</span> My Profile
</button>

        <div className="sidebar-bottom">
          <div className="sidebar-user">
            <div className="avatar">
              {user.fullName.charAt(0).toUpperCase()}
            </div>
            <div>
              <strong>{user.fullName}</strong>
              <span>Patient</span>
            </div>
          </div>
          <button className="nav-link logout-link" onClick={handleLogout}>
            <span>↪</span> Log Out
          </button>
        </div>
      </aside>

      <main className="dashboard-main">
        <header className="dashboard-topbar">
          <div>
            <span className="topbar-label">PATIENT PORTAL</span>
            <h2>
              {activePage === "dashboard"
                ? "Dashboard"
                : activePage === "doctors"
                  ? "Find Doctors"
                  : activePage === "book"
                    ? "Book Appointment"
                    : activePage === "appointments"
                      ? "My Appointments"
                    : activePage === "notifications"
  ? "Notifications"
  : "My Profile"}
            </h2>
          </div>

          <div className="topbar-user">
            <span
              className={`socket-indicator ${
                socketStatus === "Connected" ? "online" : ""
              }`}
            />
            <span className="socket-label">{socketStatus}</span>
            <div className="avatar">{user.fullName.charAt(0).toUpperCase()}</div>
          </div>
        </header>

        <div className="dashboard-content">
          {dataError && (
            <div className="message error-message">
              {dataError}
              <button onClick={refreshDashboard}>Retry</button>
            </div>
          )}

          {dataLoading && (
            <div className="loading-panel">Loading your MediBook data...</div>
          )}

          {!dataLoading && activePage === "dashboard" && (
            <>
              <section className="dashboard-welcome">
                <div>
                  <p className="eyebrow">YOUR HEALTH, OUR PRIORITY</p>
                  <h1>Hello, {user.fullName}!</h1>
                  <p>
                    Welcome to your personal healthcare dashboard. Manage
                    your appointments from one place.
                  </p>
                </div>
                <div className="welcome-decoration">✚</div>
              </section>

              <section className="stats-grid">
                <div className="stat-card">
                  <span className="stat-icon blue">▣</span>
                  <span className="stat-label">Total Appointments</span>
                  <strong>{appointments.length}</strong>
                </div>
                <div className="stat-card">
                  <span className="stat-icon orange">◷</span>
                  <span className="stat-label">Upcoming Appointments</span>
                  <strong>{upcomingAppointments.length}</strong>
                </div>
                <div className="stat-card">
                  <span className="stat-icon purple">◌</span>
                  <span className="stat-label">Pending Requests</span>
                  <strong>{pendingAppointments.length}</strong>
                </div>
              </section>

              <section className="content-card">
                <div className="section-heading">
                  <div>
                    <h3>Quick Actions</h3>
                    <p>What would you like to do today?</p>
                  </div>
                </div>
                <div className="quick-actions">
                  <button onClick={() => setActivePage("doctors")}>
                    <span className="action-icon">✚</span>
                    <strong>Find a Doctor</strong>
                    <small>Explore healthcare professionals</small>
                  </button>
                  <button onClick={() => setActivePage("book")}>
                    <span className="action-icon">▣</span>
                    <strong>Book Appointment</strong>
                    <small>Schedule a consultation</small>
                  </button>
                  <button onClick={() => setActivePage("appointments")}>
                    <span className="action-icon">▤</span>
                    <strong>My Appointments</strong>
                    <small>Manage your bookings</small>
                  </button>
                </div>
              </section>

              <section className="content-card">
                <div className="section-heading">
                  <div>
                    <h3>Upcoming Appointments</h3>
                    <p>Your next scheduled consultations</p>
                  </div>
                  <button
                    className="text-button"
                    onClick={() => setActivePage("appointments")}
                  >
                    View all
                  </button>
                </div>

                {upcomingAppointments.length === 0 ? (
                  <div className="empty-state">
                    <span>▣</span>
                    <strong>No upcoming appointments</strong>
                    <p>Book an appointment with a doctor to get started.</p>
                    <button
                      className="primary-button"
                      onClick={() => setActivePage("doctors")}
                    >
                      Find a Doctor
                    </button>
                  </div>
                ) : (
                  <div className="appointment-list">
                    {upcomingAppointments.slice(0, 3).map((appointment) => {
                      const doctor = getDoctor(appointment);

                      return (
                        <div className="appointment-row" key={appointment._id}>
                          <div className="doctor-avatar">Dr</div>
                          <div className="appointment-info">
                            <strong>
                              {doctor?.fullName || "Doctor details unavailable"}
                            </strong>
                            <span>
                              {doctor?.specialty || "Specialty unavailable"}
                            </span>
                            <small>{formatDate(appointment.appointmentDate)}</small>
                          </div>
                          <span className={statusClass(appointment.status)}>
                            {appointment.status}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </>
          )}

          {!dataLoading && activePage === "doctors" && (
            <section className="content-card">
              <div className="section-heading">
                <div>
                  <h3>Available Doctors</h3>
                  <p>Explore our registered healthcare professionals.</p>
                </div>
                <button
                  className="secondary-button"
                  onClick={refreshDashboard}
                >
                  Refresh
                </button>
              </div>

              {doctors.length === 0 ? (
                <div className="empty-state">
                  <span>✚</span>
                  <strong>No doctors found</strong>
                  <p>There are currently no doctor profiles available.</p>
                </div>
              ) : (
                <div className="doctor-grid">
                  {doctors.map((doctor) => (
                    <article className="doctor-card" key={doctor._id}>
                      <div className="doctor-card-top">
                        <div className="doctor-avatar large">Dr</div>
                        <span
                          className={
                            doctor.availabilityStatus === "available"
                              ? "status-badge status-confirmed"
                              : "status-badge status-cancelled"
                          }
                        >
                          {doctor.availabilityStatus}
                        </span>
                      </div>
                      <h3>{doctor.fullName}</h3>
                      <p>{doctor.specialty}</p>
                      <div className="doctor-fee">
                        RM {doctor.consultationFee.toFixed(2)}
                        <small> Consultation fee</small>
                      </div>
                      <button
                        className="primary-button full-button"
                        disabled={doctor.availabilityStatus !== "available"}
                        onClick={() => {
                          setSelectedDoctor(doctor._id);
                          setSelectedCalendarDate("");
                          setAppointmentDate("");
                          setBookingMessage("");
                          setBookingError("");
                          setActivePage("book");
                        }}
                      >
                        {doctor.availabilityStatus === "available"
                          ? "Book Appointment"
                          : "Currently Unavailable"}
                      </button>
                    </article>
                  ))}
                </div>
              )}
            </section>
          )}

          {!dataLoading && activePage === "book" && (
            <section className="content-card booking-card">
              <div className="section-heading">
                <div>
                  <h3>Book an Appointment</h3>
                  <p>Choose a doctor and your preferred date and time.</p>
                </div>
              </div>

              {bookingMessage && (
                <div className="message success-message">{bookingMessage}</div>
              )}
              {bookingError && (
                <div className="message error-message">{bookingError}</div>
              )}

              <form onSubmit={handleBooking}>
                <div className="form-group">
                  <label htmlFor="doctor">Select Doctor</label>
                  <select
                    id="doctor"
                    value={selectedDoctor}
                    onChange={(event) => {
                      setSelectedDoctor(event.target.value);
                      setSelectedCalendarDate("");
                      setAppointmentDate("");
                      setAvailableSlots([]);
                    }}
                    required
                  >
                    <option value="">Choose a doctor</option>
                    {doctors
                      .filter(
                        (doctor) => doctor.availabilityStatus === "available"
                      )
                      .map((doctor) => (
                        <option key={doctor._id} value={doctor._id}>
                          {doctor.fullName} — {doctor.specialty} (RM
                          {doctor.consultationFee.toFixed(2)})
                        </option>
                      ))}
                  </select>
                </div>

                {selectedDoctor && (
                  <div className="availability-section">
                    <div className="availability-heading">
                      <div>
                        <h4>Choose an Appointment Date</h4>
                        <p>Appointments are scheduled in 60-minute sessions.</p>
                      </div>
                      <div className="calendar-month-controls">
                        <button
                          type="button"
                          className="calendar-nav-button"
                          onClick={() => changeCalendarMonth(-1)}
                          aria-label="Previous month"
                        >
                          ‹
                        </button>
                        <strong>{calendarMonthLabel}</strong>
                        <button
                          type="button"
                          className="calendar-nav-button"
                          onClick={() => changeCalendarMonth(1)}
                          aria-label="Next month"
                        >
                          ›
                        </button>
                      </div>
                    </div>

                    <div className="calendar-legend">
                      <span><i className="legend-dot green" /> 0 booked</span>
                      <span><i className="legend-dot blue" /> 1–2 booked</span>
                      <span><i className="legend-dot yellow" /> 3–4 booked</span>
                      <span><i className="legend-dot orange" /> 5–6 booked</span>
                      <span><i className="legend-dot red" /> 7+ booked</span>
                      <span><i className="legend-dot unavailable" /> Unavailable</span>
                    </div>

                    {availabilityError && (
                      <div className="message error-message">{availabilityError}</div>
                    )}

                    {availabilityLoading ? (
                      <div className="calendar-loading">Loading calendar availability...</div>
                    ) : (
                      <div className="availability-calendar">
                        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day) => (
                          <div className="calendar-weekday" key={day}>{day}</div>
                        ))}
                        {calendarCells.map((dateKey, index) => {
                          if (!dateKey) {
                            return <div className="calendar-empty" key={`empty-${index}`} />;
                          }

                          const dayInfo = availabilityDays.find((day) => day.date === dateKey);
                          const dayNumber = Number(dateKey.slice(-2));
                          const isPast = dateKey < todayDateKey;
                          const isUnavailable =
                            isPast || !dayInfo || !dayInfo.isWorkingDay ||
                            dayInfo.colour === "unavailable";
                          const colour = isUnavailable ? "unavailable" : dayInfo!.colour;
                          const isSelected = selectedCalendarDate === dateKey;

                          return (
                            <button
                              type="button"
                              key={dateKey}
                              className={`calendar-day calendar-${colour}${isSelected ? " selected" : ""}`}
                              disabled={isUnavailable || availabilityLoading}
                              onClick={() => {
                                setSelectedCalendarDate(dateKey);
                                setAppointmentDate("");
                              }}
                              title={
                                isPast
                                  ? "Past date"
                                  : !dayInfo
                                    ? "Availability not loaded"
                                    : `${dayInfo.appointmentCount} active appointment(s)`
                              }
                            >
                              <strong>{dayNumber}</strong>
                              <small>
                                {isUnavailable
                                  ? "Unavailable"
                                  : `${dayInfo?.appointmentCount ?? 0} booked`}
                              </small>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {selectedCalendarDate && (
                      <div className="time-slot-section">
                        <div className="time-slot-heading">
                          <h4>Available Time Slots</h4>
                          <span>
                            {new Date(`${selectedCalendarDate}T12:00:00`).toLocaleDateString(
                              "en-MY",
                              { day: "numeric", month: "long", year: "numeric" }
                            )}
                          </span>
                        </div>

                        {slotsLoading ? (
                          <p className="slot-message">Loading available times...</p>
                        ) : availableSlots.length === 0 ? (
                          <p className="slot-message">No appointment slots are available for this date.</p>
                        ) : (
                          <div className="time-slot-grid">
                            {availableSlots.map((slot) => (
                              <button
                                type="button"
                                key={slot.dateTime}
                                disabled={!slot.available}
                                className={`time-slot-button${appointmentDate === slot.dateTime ? " selected" : ""}`}
                                onClick={() => setAppointmentDate(slot.dateTime)}
                              >
                                {slot.time}
                                {!slot.available && <small>Booked</small>}
                              </button>
                            ))}
                          </div>
                        )}

                        {!slotsLoading && appointmentDate && (
                          <p className="selected-slot-note">
                            Selected appointment: {new Date(appointmentDate).toLocaleString(
                              "en-MY",
                              { dateStyle: "medium", timeStyle: "short" }
                            )}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {!selectedDoctor && (
                  <div className="calendar-instruction">
                    Select a doctor above to view their working days and appointment availability.
                  </div>
                )}

                <div className="form-group">
                  <label htmlFor="reason">Reason for Appointment</label>
                  <textarea
                    id="reason"
                    rows={4}
                    maxLength={500}
                    placeholder="Briefly describe the reason for your visit..."
                    value={reason}
                    onChange={(event) => setReason(event.target.value)}
                    required
                  />
                  <small>{reason.length}/500 characters</small>
                </div>

                <div className="booking-actions">
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => setActivePage("dashboard")}
                  >
                    Back
                  </button>
                  <button
                    type="submit"
                    className="primary-button"
                    disabled={bookingLoading}
                  >
                    {bookingLoading ? "Booking..." : "Confirm Booking"}
                  </button>
                </div>
              </form>
            </section>
          )}

          {!dataLoading && activePage === "appointments" && (
            <section className="content-card">
              <div className="section-heading">
                <div>
                  <h3>My Appointments</h3>
                  <p>View and manage your appointment bookings.</p>
                </div>
                <button
                  className="secondary-button"
                  onClick={refreshDashboard}
                >
                  Refresh
                </button>
              </div>

              {appointments.length === 0 ? (
                <div className="empty-state">
                  <span>▤</span>
                  <strong>No appointments yet</strong>
                  <p>Your booked appointments will appear here.</p>
                  <button
                    className="primary-button"
                    onClick={() => setActivePage("doctors")}
                  >
                    Find a Doctor
                  </button>
                </div>
              ) : (
                <div className="appointment-list">
                  {sortedAppointments.map((appointment) => {
                    const doctor = getDoctor(appointment);

                    return (
                      <div className="appointment-row" key={appointment._id}>
                        <div className="doctor-avatar">Dr</div>
                        <div className="appointment-info">
                          <strong>
                            {doctor?.fullName || "Doctor details unavailable"}
                          </strong>
                          <span>
                            {doctor?.specialty || "Specialty unavailable"}
                          </span>
                          <small>{formatDate(appointment.appointmentDate)}</small>
                          <small>Reason: {appointment.reason}</small>
                        </div>

                        <div className="appointment-actions">
                          <span className={statusClass(appointment.status)}>
                            {appointment.status}
                          </span>
                          {["pending", "confirmed"].includes(
                            appointment.status
                          ) && (
                            <button
                              className="cancel-button"
                              onClick={() => handleCancel(appointment._id)}
                            >
                              Cancel
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {!dataLoading && activePage === "notifications" && (
            <section className="content-card">
              <div className="section-heading">
                <div>
                  <h3>Notifications</h3>
                  <p>Live appointment updates from MediBook.</p>
                </div>
                <span
                  className={`status-badge ${
                    socketStatus === "Connected"
                      ? "status-confirmed"
                      : "status-cancelled"
                  }`}
                >
                  {socketStatus}
                </span>
              </div>

              {notifications.length === 0 ? (
                <div className="empty-state">
                  <span>♧</span>
                  <strong>No new notifications</strong>
                  <p>Appointment status updates will appear here.</p>
                </div>
              ) : (
                <div className="notification-list">
                  {notifications.map((notification, index) => (
                    <div className="notification-item" key={`${notification}-${index}`}>
                      <span className="notification-symbol">●</span>
                      <p>{notification}</p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
          {!dataLoading && activePage === "profile" && (
  <section className="content-card patient-profile-card">
    <div className="section-heading">
      <div>
        <h3>My Profile</h3>
        <p>Manage your personal information and contact details.</p>
      </div>
      <span className="profile-icon">♙</span>
    </div>

    {profileLoading ? (
      <div className="loading-panel">Loading your profile...</div>
    ) : (
      <>
        {profileError && (
          <div className="message error-message">{profileError}</div>
        )}

        {profileMessage && (
          <div className="message success-message">{profileMessage}</div>
        )}

        {patientProfile && (
          <form
            className="patient-profile-form"
            onSubmit={handleSaveProfile}
          >
            <div className="profile-section-heading">
              <h4>Personal Information</h4>
              <p>Keep your information up to date.</p>
            </div>

            <div className="patient-profile-grid">
              <div className="form-group">
                <label htmlFor="patientFullName">Full Name</label>
                <input
                  id="patientFullName"
                  type="text"
                  maxLength={100}
                  value={profileForm.fullName}
                  onChange={(event) =>
                    setProfileForm((previous) => ({
                      ...previous,
                      fullName: event.target.value,
                    }))
                  }
                  required
                />
              </div>

              <div className="form-group">
                <label htmlFor="patientEmail">Email Address</label>
                <input
                  id="patientEmail"
                  type="email"
                  value={patientProfile.email}
                  readOnly
                  disabled
                />
                <small>Email address cannot be changed.</small>
              </div>

              <div className="form-group">
                <label htmlFor="patientPhone">Phone Number</label>
                <input
                  id="patientPhone"
                  type="tel"
                  maxLength={20}
                  placeholder="Enter your phone number"
                  value={profileForm.phoneNumber}
                  onChange={(event) =>
                    setProfileForm((previous) => ({
                      ...previous,
                      phoneNumber: event.target.value,
                    }))
                  }
                />
              </div>

              <div className="form-group">
                <label htmlFor="patientDOB">Date of Birth</label>
                <input
                  id="patientDOB"
                  type="date"
                  max={new Date().toISOString().split("T")[0]}
                  value={profileForm.dateOfBirth}
                  onChange={(event) =>
                    setProfileForm((previous) => ({
                      ...previous,
                      dateOfBirth: event.target.value,
                    }))
                  }
                />
              </div>

              <div className="form-group">
                <label htmlFor="patientGender">Gender</label>
                <select
                  id="patientGender"
                  value={profileForm.gender}
                  onChange={(event) =>
                    setProfileForm((previous) => ({
                      ...previous,
                      gender: event.target.value,
                    }))
                  }
                >
                  <option value="">Prefer not to say</option>
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other</option>
                </select>
              </div>

              <div className="form-group patient-address-group">
                <label htmlFor="patientAddress">Address</label>
                <textarea
                  id="patientAddress"
                  rows={3}
                  maxLength={500}
                  placeholder="Enter your residential address"
                  value={profileForm.address}
                  onChange={(event) =>
                    setProfileForm((previous) => ({
                      ...previous,
                      address: event.target.value,
                    }))
                  }
                />
              </div>
            </div>

            <div className="patient-profile-actions">
              <button
                type="button"
                className="secondary-button"
                onClick={() => {
                  setProfileError("");
                  setProfileMessage("");
                  setProfileForm({
                    fullName: patientProfile.fullName || "",
                    phoneNumber: patientProfile.phoneNumber || "",
                    dateOfBirth: patientProfile.dateOfBirth || "",
                    gender: patientProfile.gender || "",
                    address: patientProfile.address || "",
                  });
                }}
                disabled={profileSaving}
              >
                Reset Changes
              </button>

              <button
                type="submit"
                className="primary-button"
                disabled={profileSaving}
              >
                {profileSaving ? "Saving..." : "Save Changes"}
              </button>
            </div>
          </form>
        )}
      </>
    )}
  </section>
)}
        </div>
      </main>
      
    </div>
  );
}

export default App;
