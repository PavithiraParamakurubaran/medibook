
import { io } from "socket.io-client";

const SOCKET_URL =
  import.meta.env.VITE_SOCKET_URL || "http://localhost:5000";

export const socket = io(SOCKET_URL, {
  autoConnect: false,
  transports: ["websocket", "polling"],
});

socket.on("connect", () => {
  console.log("Connected securely to MediBook:", socket.id);
});

socket.on("connection:ready", (data: { message: string }) => {
  console.log(data.message);
});

socket.on("connect_error", (error) => {
  console.error("Socket.IO connection failed:", error.message);
});
