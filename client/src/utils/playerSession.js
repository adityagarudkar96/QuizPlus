const SESSIONS_STORAGE_KEY = "quizpulse_player_sessions";
const ACTIVE_PLAYER_TAB_KEY = "quizpulse_active_player_id";

function readSessionsMap() {
  try {
    const raw = window.localStorage.getItem(SESSIONS_STORAGE_KEY);
    if (!raw) {
      return {};
    }
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    return parsed;
  } catch {
    return {};
  }
}

function writeSessionsMap(map) {
  try {
    window.localStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota/privacy mode failures safely
  }
}

function isValidSessionEntry(entry) {
  return Boolean(
    entry &&
      typeof entry === "object" &&
      typeof entry.playerId === "string" &&
      typeof entry.sessionToken === "string" &&
      typeof entry.roomCode === "string" &&
      typeof entry.nickname === "string"
  );
}

export function getAllPlayerSessions() {
  const map = readSessionsMap();
  return Object.values(map)
    .filter(isValidSessionEntry)
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

export function getPlayerSessionsForRoom(roomCode) {
  const normalized = (roomCode || "").trim().toUpperCase();
  if (!normalized) {
    return [];
  }
  return getAllPlayerSessions().filter(
    (entry) => entry.roomCode.toUpperCase() === normalized
  );
}

export function getPlayerSessionById(playerId) {
  if (!playerId) {
    return null;
  }
  const map = readSessionsMap();
  const entry = map[playerId];
  return isValidSessionEntry(entry) ? entry : null;
}

export function getActiveTabPlayerId() {
  try {
    return window.sessionStorage.getItem(ACTIVE_PLAYER_TAB_KEY) || "";
  } catch {
    return "";
  }
}

export function setActiveTabPlayerId(playerId) {
  try {
    if (playerId) {
      window.sessionStorage.setItem(ACTIVE_PLAYER_TAB_KEY, playerId);
    } else {
      window.sessionStorage.removeItem(ACTIVE_PLAYER_TAB_KEY);
    }
  } catch {
    // Ignore storage failures
  }
}

export function clearActiveTabPlayerId(expectedPlayerId) {
  try {
    if (!expectedPlayerId || getActiveTabPlayerId() === expectedPlayerId) {
      window.sessionStorage.removeItem(ACTIVE_PLAYER_TAB_KEY);
    }
  } catch {
    // Ignore storage failures
  }
}

export function savePlayerSession({ playerId, sessionToken, roomCode, nickname }) {
  const normalizedRoomCode = (roomCode || "").trim().toUpperCase();
  const map = readSessionsMap();
  map[playerId] = {
    playerId,
    sessionToken,
    roomCode: normalizedRoomCode,
    nickname,
    updatedAt: Date.now(),
  };
  writeSessionsMap(map);
  setActiveTabPlayerId(playerId);
  return map[playerId];
}

export function removePlayerSession(playerId) {
  if (!playerId) {
    return;
  }
  const map = readSessionsMap();
  if (Object.prototype.hasOwnProperty.call(map, playerId)) {
    delete map[playerId];
    writeSessionsMap(map);
  }
  clearActiveTabPlayerId(playerId);
}

export function removeSessionsForRoom(roomCode) {
  const normalized = (roomCode || "").trim().toUpperCase();
  if (!normalized) {
    return;
  }
  const map = readSessionsMap();
  const activeTabPlayerId = getActiveTabPlayerId();
  let changed = false;

  for (const [id, entry] of Object.entries(map)) {
    if (entry?.roomCode?.toUpperCase() === normalized) {
      delete map[id];
      changed = true;
      if (activeTabPlayerId === id) {
        clearActiveTabPlayerId(id);
      }
    }
  }

  if (changed) {
    writeSessionsMap(map);
  }
}
