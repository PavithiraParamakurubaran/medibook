
import { useEffect, useState } from "react";
import { socket } from "./services/socket";
import "./App.css";

type AppointmentUpdate = {
  appointmentId: string;
  status: string;
  appointmentDate: string;
  message: string;
};

function App() {
  const [socketStatus, setSocketStatus] = useState("Disconnected");
  const [updates, setUpdates] = useState<AppointmentUpdate[]>([]);

  useEffect(() => {
    const handleConnect = () => setSocketStatus("Connected");
    const handleDisconnect = () => setSocketStatus("Disconnected");

    const handleAppointmentUpdate = (data: AppointmentUpdate) => {
      setUpdates((previous) => [data, ...previous]);
    };

    socket.on("connect", handleConnect);
    socket.on("disconnect", handleDisconnect);
    socket.on("appointment:statusUpdated", handleAppointmentUpdate);

    socket.connect();

    return () => {
      socket.off("connect", handleConnect);
      socket.off("disconnect", handleDisconnect);
      socket.off("appointment:statusUpdated", handleAppointmentUpdate);
      socket.disconnect();
    };
  }, []);

  return (
    <main
      style={{
        maxWidth: "760px",
        margin: "60px auto",
        padding: "24px",
        fontFamily: "Arial, sans-serif",
      }}
    >
      <h1>MediBook</h1>
      <p>Hospital Appointment Booking and Management System</p>

      <section
        style={{
          padding: "20px",
          border: "1px solid #ddd",
          borderRadius: "12px",
        }}
      >
        <h2>Real-Time Connection</h2>
        <p>
          Socket.IO Status:{" "}
          <strong
            style={{
              color: socketStatus === "Connected" ? "green" : "orange",
            }}
          >
            {socketStatus}
          </strong>
        </p>
      </section>

      <section style={{ marginTop: "28px" }}>
        <h2>Live Appointment Notifications</h2>

        {updates.length === 0 ? (
          <p>Waiting for an appointment status update...</p>
        ) : (
          updates.map((update, index) => (
            <article
              key={`${update.appointmentId}-${index}`}
              style={{
                padding: "16px",
                marginBottom: "12px",
                border: "1px solid #ddd",
                borderRadius: "8px",
              }}
            >
              <p><strong>{update.message}</strong></p>
              <p>Appointment ID: {update.appointmentId}</p>
              <p>Status: {update.status}</p>
              <p>
                Appointment date:{" "}
                {new Date(update.appointmentDate).toLocaleString()}
              </p>
            </article>
          ))
        )}
      </section>
    </main>
  );
}

export default App;
