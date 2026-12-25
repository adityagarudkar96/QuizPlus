import { socket } from "./socket";

const DEFAULT_ACK_TIMEOUT_MS = 8000;

function createSocketError(code, message) {
  const error = new Error(message || "Something went wrong.");
  error.code = code || "INTERNAL_ERROR";
  return error;
}

export function getSocketErrorMessage(err, fallback = "Unable to complete the request.") {
  return err?.message || fallback;
}

export function ensureSocketConnected(timeoutMs = DEFAULT_ACK_TIMEOUT_MS) {
  if (socket.connected) {
    return Promise.resolve();
  }

  return new Promise((resolve, reject) => {
    let settled = false;

    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(createSocketError("CONNECTION_TIMEOUT", "Could not connect to the real-time server."));
    }, timeoutMs);

    function cleanup() {
      window.clearTimeout(timer);
      socket.off("connect", onConnect);
      socket.off("connect_error", onConnectError);
    }

    function onConnect() {
      if (settled) return;
      settled = true;
      cleanup();
      resolve();
    }

    function onConnectError() {
      if (settled) return;
      settled = true;
      cleanup();
      reject(createSocketError("CONNECTION_ERROR", "Unable to reach the real-time server."));
    }

    socket.on("connect", onConnect);
    socket.on("connect_error", onConnectError);
    socket.connect();
  });
}

export async function emitWithAck(eventName, payload, timeoutMs = DEFAULT_ACK_TIMEOUT_MS) {
  await ensureSocketConnected(timeoutMs);

  return new Promise((resolve, reject) => {
    let settled = false;

    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(createSocketError("TIMEOUT", "The server took too long to respond."));
    }, timeoutMs);

    socket.emit(eventName, payload, (response) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);

      if (!response || !response.success) {
        reject(
          createSocketError(
            response?.error?.code,
            response?.error?.message || "Request failed."
          )
        );
        return;
      }

      resolve(response.data);
    });
  });
}

export function createRoomRequest(quizId) {
  return emitWithAck("room:create", { quizId });
}

export function rejoinHostRoomRequest(roomCode) {
  return emitWithAck("room:rejoin", { roomCode });
}

export function closeRoomRequest(roomCode) {
  return emitWithAck("room:close", { roomCode });
}

export function joinRoomRequest({ roomCode, nickname }) {
  return emitWithAck("room:join", { roomCode, nickname });
}

export function reconnectPlayerRequest({ roomCode, playerId, sessionToken }) {
  return emitWithAck("game:reconnect", { roomCode, playerId, sessionToken });
}

export function leaveRoomRequest(credentials) {
  return emitWithAck("room:leave", credentials || {});
}

export function refreshSocketAuthConnection() {
  if (socket.connected) {
    socket.disconnect();
  }
}
