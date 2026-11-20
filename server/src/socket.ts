
import { Server } from "socket.io";
import { verifyAuthToken } from "./middleware/authMiddleware";

let io: Server;

export function initializeSocket(server: any): Server {
  io = new Server(server, {
    cors: {
      origin: "http://localhost:5173",
      methods: ["GET", "POST"],
    },
  });

  // Authenticate every Socket.IO connection
  io.use((socket, next) => {
    const token = socket.handshake.auth?.token;

    if (typeof token !== "string" || !token) {
      return next(new Error("Authentication required."));
    }

    const user = verifyAuthToken(token);

    if (!user) {
      return next(new Error("Invalid or expired authentication token."));
    }

    socket.data.user = user;

    next();
  });

  // Assign authenticated users to private rooms
  io.on("connection", (socket) => {
    const user = socket.data.user as {
      userId: string;
      role: "patient" | "staff";
    };

    const room =
      user.role === "staff"
        ? "staff"
        : `patient:${user.userId}`;

    socket.join(room);

    console.log(
      `${user.role} connected to Socket.IO: ${socket.id}`
    );

    socket.emit("connection:ready", {
      message: "Connected securely to MediBook real-time service.",
    });

    socket.on("disconnect", () => {
      console.log(`Socket client disconnected: ${socket.id}`);
    });
  });

  return io;
}

// Reusable Socket.IO instance
export function getIO(): Server {
  if (!io) {
    throw new Error("Socket.IO has not been initialized.");
  }

  return io;
}
