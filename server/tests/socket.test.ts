
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createServer, Server as HttpServer } from "http";
import { Server as SocketIOServer } from "socket.io";
import { io as createClient, Socket } from "socket.io-client";
import jwt from "jsonwebtoken";

import {
  initializeSocket,
  getIO,
} from "../src/socket";

const JWT_SECRET = "medibook_socket_test_secret";
const PATIENT_ID = "patient_socket_test_001";
const STAFF_ID = "staff_socket_test_001";

let httpServer: HttpServer;
let socketServer: SocketIOServer;
let serverUrl: string;

const clients: Socket[] = [];

function createToken(
  userId: string,
  role: "patient" | "staff",
  expiresIn: string = "1h"
): string {
  return jwt.sign(
    { userId, role },
    JWT_SECRET,
    { expiresIn: expiresIn as jwt.SignOptions["expiresIn"] }
  );
}

function createSocket(token?: string): Socket {
  const client = createClient(serverUrl, {
    auth: token ? { token } : {},
    transports: ["websocket"],
    reconnection: false,
    autoConnect: false,
  });

  clients.push(client);

  return client;
}

async function connectAuthenticatedSocket(
  token: string
): Promise<Socket> {
  const client = createSocket(token);

  const readyPromise = new Promise<any>((resolve, reject) => {
    client.once("connection:ready", resolve);
    client.once("connect_error", reject);
  });

  client.connect();

  await readyPromise;

  return client;
}

describe("MediBook Socket.IO Integration Tests", () => {
  beforeAll(async () => {
    process.env.JWT_SECRET = JWT_SECRET;

    httpServer = createServer();

    socketServer = initializeSocket(httpServer);

    await new Promise<void>((resolve) => {
      httpServer.listen(0, "127.0.0.1", () => resolve());
    });

    const address = httpServer.address();

    if (!address || typeof address === "string") {
      throw new Error("Could not determine Socket.IO test server address.");
    }

    serverUrl = `http://127.0.0.1:${address.port}`;
  });

  afterAll(async () => {
    clients.forEach((client) => {
      if (client.connected) {
        client.disconnect();
      }
    });

    await new Promise<void>((resolve) => {
      socketServer.close(() => resolve());
    });
  });

  it("should allow an authenticated patient to connect", async () => {
    const token = createToken(PATIENT_ID, "patient");

    const client = await connectAuthenticatedSocket(token);

    expect(client.connected).toBe(true);
  });

  it("should allow an authenticated staff member to connect", async () => {
    const token = createToken(STAFF_ID, "staff");

    const client = await connectAuthenticatedSocket(token);

    expect(client.connected).toBe(true);
  });

  it("should assign patients to their own private notification room", async () => {
    const token = createToken(PATIENT_ID, "patient");

    const client = await connectAuthenticatedSocket(token);

    const serverSocket = getIO().sockets.sockets.get(client.id!);

    expect(serverSocket).toBeDefined();
    expect(serverSocket!.rooms.has(`patient:${PATIENT_ID}`)).toBe(true);
  });

  it("should assign staff members to the staff notification room", async () => {
    const token = createToken(STAFF_ID, "staff");

    const client = await connectAuthenticatedSocket(token);

    const serverSocket = getIO().sockets.sockets.get(client.id!);

    expect(serverSocket).toBeDefined();
    expect(serverSocket!.rooms.has("staff")).toBe(true);
  });

  it("should reject connections without an authentication token", async () => {
    const client = createSocket();

    const errorPromise = new Promise<Error>((resolve) => {
      client.once("connect_error", resolve);
    });

    client.connect();

    const error = await errorPromise;

    expect(error.message).toBe("Authentication required.");
    expect(client.connected).toBe(false);
  });

  it("should reject connections with an invalid token", async () => {
    const client = createSocket("invalid.jwt.token");

    const errorPromise = new Promise<Error>((resolve) => {
      client.once("connect_error", resolve);
    });

    client.connect();

    const error = await errorPromise;

    expect(error.message).toBe(
      "Invalid or expired authentication token."
    );

    expect(client.connected).toBe(false);
  });

  it("should reject connections with an expired token", async () => {
    const expiredToken = createToken(
      PATIENT_ID,
      "patient",
      "-1s"
    );

    const client = createSocket(expiredToken);

    const errorPromise = new Promise<Error>((resolve) => {
      client.once("connect_error", resolve);
    });

    client.connect();

    const error = await errorPromise;

    expect(error.message).toBe(
      "Invalid or expired authentication token."
    );

    expect(client.connected).toBe(false);
  });

  it("should send connection:ready after successful authentication", async () => {
    const token = createToken(PATIENT_ID, "patient");

    const client = await connectAuthenticatedSocket(token);

    expect(client.connected).toBe(true);
  });

  it("should return the initialized Socket.IO server using getIO()", () => {
    expect(getIO()).toBe(socketServer);
  });

  it("should send connection:ready with the correct message", async () => {
  const token = createToken(PATIENT_ID, "patient");
  const client = createSocket(token);

  const readyPromise = new Promise<any>((resolve, reject) => {
    client.once("connection:ready", resolve);
    client.once("connect_error", reject);
  });

  client.connect();

  const response = await readyPromise;

  expect(response).toEqual({
    message: "Connected securely to MediBook real-time service.",
  });
});

it("should send notifications only to the intended patient room", async () => {
  const patientOne = await connectAuthenticatedSocket(
    createToken("patient_one", "patient")
  );

  const patientTwo = await connectAuthenticatedSocket(
    createToken("patient_two", "patient")
  );

  let patientTwoReceivedNotification = false;

  patientTwo.on("test:notification", () => {
    patientTwoReceivedNotification = true;
  });

  const notificationPromise = new Promise<any>((resolve) => {
    patientOne.once("test:notification", resolve);
  });

  getIO().to("patient:patient_one").emit("test:notification", {
    message: "Your appointment has been updated.",
  });

  const notification = await notificationPromise;

  await new Promise((resolve) => setTimeout(resolve, 100));

  expect(notification.message).toBe(
    "Your appointment has been updated."
  );

  expect(patientTwoReceivedNotification).toBe(false);
});

it("should broadcast notifications to authenticated staff members", async () => {
  const staffOne = await connectAuthenticatedSocket(
    createToken("staff_one", "staff")
  );

  const staffTwo = await connectAuthenticatedSocket(
    createToken("staff_two", "staff")
  );

  const notificationOne = new Promise<any>((resolve) => {
    staffOne.once("test:staffNotification", resolve);
  });

  const notificationTwo = new Promise<any>((resolve) => {
    staffTwo.once("test:staffNotification", resolve);
  });

  getIO().to("staff").emit("test:staffNotification", {
    message: "A new appointment has been booked.",
  });

  const [responseOne, responseTwo] = await Promise.all([
    notificationOne,
    notificationTwo,
  ]);

  expect(responseOne.message).toBe(
    "A new appointment has been booked."
  );

  expect(responseTwo.message).toBe(
    "A new appointment has been booked."
  );
});
});
