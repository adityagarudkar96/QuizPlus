import { io } from "socket.io-client";

const SOCKET_URL = (import.meta.env.VITE_SOCKET_URL || "http://localhost:5000").replace(
  /\/+$/,
  ""
);

/**
 * Shared Socket.IO client instance.
 * Connects explicitly when real-time room/game flows start (Phases 3–4).
 */
export const socket = io(SOCKET_URL, {
  autoConnect: false,
  withCredentials: true,
});
