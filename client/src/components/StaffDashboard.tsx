import { useCallback, useEffect, useState } from "react";
import { socket } from "../services/socket";
import "./StaffDashboard.css";

type StaffUser = {
  id: string;
  fullName: string;
  email: string;
  role: "patient" | "staff";
};

type DoctorProfile = {
  _id: string;
  fullName: string;
  specialty: string;
  email: string;
  consultationFee: number;
  availabilityStatus: "available" | "unavailable";
  weeklySchedule: WorkingDay[];
  unavailableDates: string[];
  appointmentDurationMinutes: number;
};

type WorkingDay = {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
};

type Appointment = {
  _id: string;
  patient: { _id: string; fullName: string; email: string } | string;
  doctor: DoctorProfile | string;
  appointmentDate: string;
  reason: string;
  status: "pending" | "confirmed" | "cancelled" | "completed";
};

type Props = {
  token: string;
  user: StaffUser;
  onLogout: () => void;
};
const API_URL =
  import.meta.env.VITE_API_URL || "http://localhost:5000/api";
const DAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

const TIME_OPTIONS = Array.from({ length: 48 }, (_, index) => {
  const totalMinutes = index * 30;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const value = `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
  const displayHour = hours % 12 || 12;
  const period = hours < 12 ? "AM" : "PM";
  return { value, label: `${displayHour}:${String(minutes).padStart(2, "0")} ${period}` };
});

function StaffDashboard({ token, user, onLogout }: Props) {
  const [activePage, setActivePage] = useState("dashboard");
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [appointmentFilter, setAppointmentFilter] = useState<
    "all" | "pending" | "confirmed" | "completed" | "cancelled"
  >( "all" );
  
  const [profile, setProfile] = useState<DoctorProfile | null>(null);
  const [workingDays, setWorkingDays] = useState<WorkingDay[]>([]);
  const [unavailableDates, setUnavailableDates] = useState<string[]>([]);
  const [newUnavailableDate, setNewUnavailableDate] = useState("");
  const [availabilityStatus, setAvailabilityStatus] = useState<"available" | "unavailable">("available");
  const [loading, setLoading] = useState(true);
  const [scheduleLoading, setScheduleLoading] = useState(false);
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [profileForm, setProfileForm] = useState({
    fullName: "",
    specialty: "",
    consultationFee: "",
  });
  const [savingProfile, setSavingProfile] = useState(false);

  const headers = {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  };

  const loadAppointments = useCallback(async () => {
    const response = await fetch(`${API_URL}/appointments`, { headers });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || "Unable to load appointments.");
    setAppointments(data);
  }, [token]);

  const loadSchedule = useCallback(async () => {
    setScheduleLoading(true);
    try {
      const [profileResponse, scheduleResponse] = await Promise.all([
        fetch(`${API_URL}/doctors/me/profile`, { headers }),
        fetch(`${API_URL}/doctors/me/schedule`, { headers }),
      ]);
      const profileData = await profileResponse.json();
      const scheduleData = await scheduleResponse.json();
      if (!profileResponse.ok) throw new Error(profileData.message || "Unable to load your profile.");
      if (!scheduleResponse.ok) throw new Error(scheduleData.message || "Unable to load your schedule.");

      setProfile(profileData);
      // Only saved working days should be enabled; unchecked days remain days off.
      setWorkingDays(scheduleData.weeklySchedule || []);
      setUnavailableDates(scheduleData.unavailableDates || []);
      setAvailabilityStatus(scheduleData.availabilityStatus || "available");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load your availability.");
    } finally {
      setScheduleLoading(false);
    }
  }, [token]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      await loadAppointments();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load staff dashboard.");
    } finally {
      setLoading(false);
    }
  }, [loadAppointments]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (activePage === "availability" || activePage === "profile") {
      void loadSchedule();
    }
  }, [activePage, loadSchedule]);

  useEffect(() => {
    const handleUpdate = () => {
      void loadData();
    };
    socket.on("appointment:statusUpdated", handleUpdate);
    socket.on("appointment:availabilityUpdated", handleUpdate);
    return () => {
      socket.off("appointment:statusUpdated", handleUpdate);
      socket.off("appointment:availabilityUpdated", handleUpdate);
    };
  }, [loadData]);

  const updateAppointmentStatus = async (
    appointmentId: string,
    status: "confirmed" | "cancelled" | "completed"
  ) => {
    setError("");
    setMessage("");
    try {
      const response = await fetch(`${API_URL}/appointments/${appointmentId}/status`, {
        method: "PATCH",
        headers,
        body: JSON.stringify({ status }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to update appointment.");
      setMessage(`Appointment successfully marked as ${status}.`);
      await loadAppointments();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update appointment.");
    }
  };

  const toggleWorkingDay = (dayOfWeek: number, checked: boolean) => {
    if (checked) {
      setWorkingDays((current) => [
        ...current,
        { dayOfWeek, startTime: "09:00", endTime: "17:00" },
      ].sort((a, b) => a.dayOfWeek - b.dayOfWeek));
    } else {
      setWorkingDays((current) => current.filter((day) => day.dayOfWeek !== dayOfWeek));
    }
  };

  const updateWorkingTime = (dayOfWeek: number, field: "startTime" | "endTime", value: string) => {
    setWorkingDays((current) => current.map((day) =>
      day.dayOfWeek === dayOfWeek ? { ...day, [field]: value } : day
    ));
  };

  const addUnavailableDate = () => {
    if (!newUnavailableDate) return;
    if (unavailableDates.includes(newUnavailableDate)) {
      setError("That unavailable date has already been added.");
      return;
    }
    setUnavailableDates((current) => [...current, newUnavailableDate].sort());
    setNewUnavailableDate("");
    setError("");
  };

  const saveSchedule = async () => {
    setError("");
    setMessage("");
    setSavingSchedule(true);
    try {
      const payload = {
        weeklySchedule: workingDays,
        unavailableDates,
        availabilityStatus,
      };
      const response = await fetch(`${API_URL}/doctors/me/schedule`, {
        method: "PUT",
        headers,
        body: JSON.stringify(payload),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to save availability.");
      setMessage(data.message || "Your availability has been updated successfully.");
      await loadSchedule();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save your availability.");
    } finally {
      setSavingSchedule(false);
    }
  };

  const startProfileEditing = () => {
    if (!profile) return;
    setProfileForm({
      fullName: profile.fullName || "",
      specialty: profile.specialty || "",
      consultationFee: String(profile.consultationFee ?? ""),
    });
    setIsEditingProfile(true);
    setError("");
    setMessage("");
  };

  const cancelProfileEditing = () => {
    setIsEditingProfile(false);
    setError("");
  };

  const saveProfile = async () => {
    setError("");
    setMessage("");

    const fee = Number(profileForm.consultationFee);
    if (!profileForm.fullName.trim() || !profileForm.specialty.trim()) {
      setError("Please enter your full name and medical specialty.");
      return;
    }
    if (profileForm.consultationFee.trim() === "" || !Number.isFinite(fee) || fee < 0 || fee > 100000) {
      setError("Please enter a valid consultation fee between RM 0 and RM 100,000.");
      return;
    }

    setSavingProfile(true);
    try {
      const response = await fetch(`${API_URL}/doctors/me/profile`, {
        method: "PUT",
        headers,
        body: JSON.stringify({
          fullName: profileForm.fullName.trim(),
          specialty: profileForm.specialty.trim(),
          consultationFee: fee,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to update your profile.");

      setProfile(data.doctor);
      setIsEditingProfile(false);
      setMessage(data.message || "Your profile has been updated successfully.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update your profile.");
    } finally {
      setSavingProfile(false);
    }
  };

  const formatDate = (date: string) =>
    new Date(date).toLocaleString("en-MY", { dateStyle: "medium", timeStyle: "short" });

  const getPatient = (appointment: Appointment) =>
    typeof appointment.patient === "string" ? null : appointment.patient;

  const getDoctor = (appointment: Appointment) =>
    typeof appointment.doctor === "string" ? null : appointment.doctor;

  const pendingCount = appointments.filter((item) => item.status === "pending").length;
  const confirmedCount = appointments.filter((item) => item.status === "confirmed").length;
  const completedCount = appointments.filter((item) => item.status === "completed").length;
  const cancelledCount = appointments.filter((item) => item.status === "cancelled").length;
  const statusClass = (status: string) => `status-badge status-${status}`;

 // Sort appointments: upcoming first, past appointments below.
const sortedAppointments = [...appointments].sort((a, b) => {
  const dateA = new Date(a.appointmentDate).getTime();
  const dateB = new Date(b.appointmentDate).getTime();
  const now = Date.now();

  const aIsUpcoming = dateA >= now;
  const bIsUpcoming = dateB >= now;

  if (aIsUpcoming && !bIsUpcoming) return -1;
  if (!aIsUpcoming && bIsUpcoming) return 1;

  // Upcoming: nearest first.
  // Past: most recent first.
  return aIsUpcoming ? dateA - dateB : dateB - dateA;
});

const filteredAppointments = sortedAppointments.filter((appointment) =>
  appointmentFilter === "all" || appointment.status === appointmentFilter
);

  return (
    <div className="dashboard-layout staff-layout">
      <aside className="sidebar">
        <div className="sidebar-brand"><div className="brand-icon">M+</div><span>MediBook</span></div>
        <p className="sidebar-label">STAFF MENU</p>
        <button className={activePage === "dashboard" ? "nav-link active" : "nav-link"} onClick={() => setActivePage("dashboard")}><span>⌂</span> Dashboard</button>
        <button className={activePage === "appointments" ? "nav-link active" : "nav-link"} onClick={() => setActivePage("appointments")}><span>▤</span> Appointments</button>
        <button className={activePage === "availability" ? "nav-link active" : "nav-link"} onClick={() => setActivePage("availability")}><span>▦</span> My Availability</button>
        <button className={activePage === "profile" ? "nav-link active" : "nav-link"} onClick={() => setActivePage("profile")}><span>◉</span> My Profile</button>
        <div className="sidebar-bottom">
          <div className="sidebar-user"><div className="avatar">{user.fullName.charAt(0).toUpperCase()}</div><div><strong>{user.fullName}</strong><span>Doctor / Staff</span></div></div>
          <button className="nav-link logout-link" onClick={onLogout}><span>↪</span> Log Out</button>
        </div>
      </aside>

      <main className="dashboard-main">
        <header className="dashboard-topbar">
          <div><span className="topbar-label">MEDIBOOK STAFF PORTAL</span><h2>{activePage === "dashboard" ? "Staff Dashboard" : activePage === "appointments" ? "Manage Appointments" : activePage === "availability" ? "My Availability" : "My Profile"}</h2></div>
          <div className="topbar-user"><span className="socket-indicator online" /><span className="socket-label">Live connection</span><div className="avatar">{user.fullName.charAt(0).toUpperCase()}</div></div>
        </header>

        <div className="dashboard-content">
          {error && <div className="message error-message">{error}</div>}
          {message && <div className="message success-message">{message}</div>}

          {loading && activePage !== "availability" && activePage !== "profile" ? (
            <div className="loading-panel">Loading staff dashboard...</div>
          ) : (
            <>
              {activePage === "dashboard" && <>
                <section className="dashboard-welcome"><div><p className="eyebrow">STAFF MANAGEMENT PORTAL</p><h1>Welcome, {user.fullName}!</h1><p>Manage your appointments and personal availability from your MediBook dashboard.</p></div><div className="welcome-decoration">✚</div></section>
                <section className="stats-grid staff-stats">
                  <div className="stat-card"><span className="stat-icon blue">▤</span><span className="stat-label">Total Appointments</span><strong>{appointments.length}</strong></div>
                  <div className="stat-card"><span className="stat-icon orange">◷</span><span className="stat-label">Pending Requests</span><strong>{pendingCount}</strong></div>
                  <div className="stat-card"><span className="stat-icon purple">✓</span><span className="stat-label">Confirmed</span><strong>{confirmedCount}</strong></div>
                  <div className="stat-card"><span className="stat-icon blue">✚</span><span className="stat-label">Completed</span><strong>{completedCount}</strong></div>
                </section>
                <section className="content-card"><div className="section-heading"><div><h3>Recent Appointments</h3><p>Latest patient appointment requests.</p></div><button className="text-button" onClick={() => setActivePage("appointments")}>View all</button></div>
                  {appointments.length === 0 ? <div className="empty-state"><span>▤</span><strong>No appointments found</strong><p>New patient bookings will appear here.</p></div> : <div className="appointment-list">{sortedAppointments.slice(0, 5).map((appointment) => { const patient = getPatient(appointment); const doctor = getDoctor(appointment); return <div className="appointment-row" key={appointment._id}><div className="doctor-avatar">{patient?.fullName?.charAt(0).toUpperCase() || "P"}</div><div className="appointment-info"><strong>{patient?.fullName || "Patient"}</strong><span>{doctor?.fullName || "Doctor"} · {doctor?.specialty || "Specialty unavailable"}</span><small>{formatDate(appointment.appointmentDate)}</small></div><span className={statusClass(appointment.status)}>{appointment.status}</span></div>; })}</div>}
                </section>
              </>}

              {activePage === "appointments" && (
                <section className="content-card">
                  <div className="section-heading">
                    <div>
                      <h3>All Patient Appointments</h3>
                      <p>Review bookings and update their appointment status.</p>
                    </div>
                    <button
                      className="secondary-button"
                      onClick={() => void loadData()}
                      disabled={loading}
                    >
                      {loading ? "Refreshing..." : "Refresh"}
                    </button>
                  </div>

                  <div className="staff-status-summary">
                    <span>Pending: {pendingCount}</span>
                    <span>Confirmed: {confirmedCount}</span>
                    <span>Completed: {completedCount}</span>
                    <span>Cancelled: {cancelledCount}</span>
                  </div>

                  <div className="appointment-filter-bar">
                    <div className="appointment-filter-copy">
                      <strong>Appointment Records</strong>
                      <span>
                        Showing {filteredAppointments.length} of {appointments.length} appointments
                      </span>
                    </div>
                    <label className="appointment-filter-control">
                      <span>Filter by status</span>
                      <select
                        value={appointmentFilter}
                        onChange={(event) =>
                          setAppointmentFilter(
                            event.target.value as typeof appointmentFilter
                          )
                        }
                      >
                        <option value="all">All Appointments</option>
                        <option value="pending">Pending</option>
                        <option value="confirmed">Confirmed</option>
                        <option value="completed">Completed</option>
                        <option value="cancelled">Cancelled</option>
                      </select>
                    </label>
                  </div>

                  {appointments.length === 0 ? (
                    <div className="empty-state">
                      <span>▤</span>
                      <strong>No appointments found</strong>
                      <p>New patient bookings will appear here.</p>
                    </div>
                  ) : filteredAppointments.length === 0 ? (
                    <div className="empty-state">
                      <span>▤</span>
                      <strong>No {appointmentFilter} appointments</strong>
                      <p>Choose another status to view more appointments.</p>
                      <button
                        className="text-button"
                        onClick={() => setAppointmentFilter("all")}
                      >
                        Clear filter
                      </button>
                    </div>
                  ) : (
                    <div className="staff-appointment-list">
                      {filteredAppointments.map((appointment) => {
                        const patient = getPatient(appointment);
                        const doctor = getDoctor(appointment);

                        return (
                          <article
                            className="staff-appointment-card"
                            key={appointment._id}
                          >
                            <div className="staff-appointment-heading">
                              <div>
                                <h3>
                                  {patient?.fullName || "Patient details unavailable"}
                                </h3>
                                <p>{patient?.email || "No email available"}</p>
                              </div>
                              <span className={statusClass(appointment.status)}>
                                {appointment.status}
                              </span>
                            </div>

                            <div className="staff-appointment-details">
                              <div>
                                <span>Doctor</span>
                                <strong>{doctor?.fullName || "Doctor unavailable"}</strong>
                              </div>
                              <div>
                                <span>Specialty</span>
                                <strong>{doctor?.specialty || "Not available"}</strong>
                              </div>
                              <div>
                                <span>Date &amp; Time</span>
                                <strong>{formatDate(appointment.appointmentDate)}</strong>
                              </div>
                              <div>
                                <span>Reason</span>
                                <strong>{appointment.reason || "Not provided"}</strong>
                              </div>
                            </div>

                            {["pending", "confirmed"].includes(appointment.status) && (
                              <div className="staff-action-buttons">
                                {appointment.status === "pending" && (
                                  <button
                                    className="primary-button"
                                    onClick={() =>
                                      void updateAppointmentStatus(
                                        appointment._id,
                                        "confirmed"
                                      )
                                    }
                                  >
                                    Confirm
                                  </button>
                                )}

                                {appointment.status === "confirmed" && (
                                  <button
                                    className="primary-button"
                                    onClick={() =>
                                      void updateAppointmentStatus(
                                        appointment._id,
                                        "completed"
                                      )
                                    }
                                  >
                                    Mark Completed
                                  </button>
                                )}

                                <button
                                  className="staff-cancel-button"
                                  onClick={() =>
                                    void updateAppointmentStatus(
                                      appointment._id,
                                      "cancelled"
                                    )
                                  }
                                >
                                  Cancel Appointment
                                </button>
                              </div>
                            )}
                          </article>
                        );
                      })}
                    </div>
                  )}
                </section>
              )}

              {activePage === "availability" && <section className="content-card"><div className="section-heading"><div><h3>Manage My Availability</h3><p>Choose the days and hours patients can book appointments with you.</p></div></div>
                {scheduleLoading ? <div className="loading-panel">Loading your schedule...</div> : <>
                  <div className="availability-status-control"><div><strong>Overall availability</strong><p>Temporarily stop patients from booking with you.</p></div><select value={availabilityStatus} onChange={(event) => setAvailabilityStatus(event.target.value as "available" | "unavailable")}><option value="available">Available</option><option value="unavailable">Unavailable</option></select></div>
                  <div className="schedule-section-heading"><h3>Weekly working hours</h3><p>Enable a day and set its working hours. Appointment duration is fixed at 60 minutes.</p></div>
                  <div className="weekly-schedule-list">{DAYS.map((dayName, dayOfWeek) => { const day = workingDays.find((item) => item.dayOfWeek === dayOfWeek); const enabled = Boolean(day); return <div className={`weekly-schedule-row ${enabled ? "is-enabled" : "is-disabled"}`} key={dayOfWeek}><label className="schedule-day-toggle"><input type="checkbox" checked={enabled} onChange={(event) => toggleWorkingDay(dayOfWeek, event.target.checked)} /><span>{dayName}</span></label>{enabled && day ? <div className="schedule-time-fields"><label>From<select value={day.startTime} onChange={(event) => updateWorkingTime(dayOfWeek, "startTime", event.target.value)}>{TIME_OPTIONS.map((time) => <option key={time.value} value={time.value}>{time.label}</option>)}</select></label><label>Until<select value={day.endTime} onChange={(event) => updateWorkingTime(dayOfWeek, "endTime", event.target.value)}>{TIME_OPTIONS.map((time) => <option key={time.value} value={time.value}>{time.label}</option>)}</select></label></div> : <span className="schedule-off-label">Day off</span>}</div>; })}</div>
                  <div className="schedule-section-heading"><h3>Unavailable dates</h3><p>Add holidays, leave days or dates when you cannot accept appointments.</p></div>
                  <div className="unavailable-date-add"><label className="unavailable-date-picker-label">Choose a date<input type="date" value={newUnavailableDate} min={new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kuala_Lumpur" })} onChange={(event) => setNewUnavailableDate(event.target.value)} /></label><button type="button" className="secondary-button" onClick={addUnavailableDate} disabled={!newUnavailableDate}>Add date</button></div>
                  <div className="unavailable-date-list">{unavailableDates.length === 0 ? <p className="schedule-hint">No unavailable dates added.</p> : unavailableDates.map((date) => <div className="unavailable-date-chip" key={date}><span>{new Date(`${date}T12:00:00+08:00`).toLocaleDateString("en-MY", { dateStyle: "medium" })}</span><button type="button" aria-label={`Remove ${date}`} onClick={() => setUnavailableDates((current) => current.filter((item) => item !== date))}>×</button></div>)}</div>
                  <div className="schedule-save-row"><span>Appointment duration: <strong>60 minutes</strong></span><button className="primary-button" onClick={saveSchedule} disabled={savingSchedule}>{savingSchedule ? "Saving..." : "Save Availability"}</button></div>
                </>}
              </section>}

              {activePage === "profile" && <section className="content-card">
                <div className="section-heading">
                  <div><h3>My Doctor Profile</h3><p>View and update your registered professional details.</p></div>
                  <div className="profile-heading-actions">
                    <button className="secondary-button" onClick={() => void loadSchedule()} disabled={scheduleLoading}>Refresh</button>
                    {!isEditingProfile && profile && <button className="primary-button" onClick={startProfileEditing}>Edit Profile</button>}
                  </div>
                </div>
                {scheduleLoading ? <div className="loading-panel">Loading your profile...</div> : profile ? (
                  <div className="doctor-profile-details">
                    <div className="doctor-profile-avatar">Dr</div>
                    {isEditingProfile ? (
                      <div className="profile-edit-form">
                        <label>Full Name
                          <input type="text" value={profileForm.fullName} maxLength={100}
                            onChange={(event) => setProfileForm((current) => ({ ...current, fullName: event.target.value }))} />
                        </label>
                        <label>Medical Specialty
                          <input type="text" value={profileForm.specialty} maxLength={100}
                            onChange={(event) => setProfileForm((current) => ({ ...current, specialty: event.target.value }))} />
                        </label>
                        <label>Consultation Fee (RM)
                          <input type="number" min="0" max="100000" step="0.01" value={profileForm.consultationFee}
                            onChange={(event) => setProfileForm((current) => ({ ...current, consultationFee: event.target.value }))} />
                        </label>
                        <div className="profile-edit-actions">
                          <button className="primary-button" onClick={() => void saveProfile()} disabled={savingProfile}>
                            {savingProfile ? "Saving..." : "Save Changes"}
                          </button>
                          <button className="secondary-button" onClick={cancelProfileEditing} disabled={savingProfile}>Cancel</button>
                        </div>
                        <p className="schedule-hint">Your email address cannot be changed here.</p>
                      </div>
                    ) : (
                      <>
                        <h2>{profile.fullName}</h2>
                        <p>{profile.specialty}</p>
                        <div className="staff-appointment-details">
                          <div><span>Email address</span><strong>{profile.email}</strong></div>
                          <div><span>Consultation fee</span><strong>RM {Number(profile.consultationFee).toFixed(2)}</strong></div>
                          <div><span>Availability</span><strong>{profile.availabilityStatus}</strong></div>
                          <div><span>Appointment duration</span><strong>{profile.appointmentDurationMinutes || 60} minutes</strong></div>
                        </div>
                        <p className="schedule-hint">You can update your name, specialty and consultation fee using Edit Profile. Email changes are not available here.</p>
                      </>
                    )}
                  </div>
                ) : <div className="empty-state"><strong>Doctor profile not found</strong><p>Your staff account is not linked to a doctor profile. Please contact support.</p></div>}
              </section>}
            </>
          )}
        </div>
      </main>
    </div>
  );
}

export default StaffDashboard;
