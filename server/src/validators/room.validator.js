import { AppError } from "../utils/AppError.js";
import {
  NICKNAME_MAX_LENGTH,
  NICKNAME_MIN_LENGTH,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
} from "../utils/constants.js";
import { validateQuizId } from "./quiz.validator.js";

const ROOM_CODE_REGEX = new RegExp(`^[${ROOM_CODE_ALPHABET}]{${ROOM_CODE_LENGTH}}$`);
// Allows Unicode letters/combining marks/numbers plus spaces, hyphens, underscores, periods, and apostrophes.
// Rejects control characters, angle brackets (< >), and arbitrary symbols.
const NICKNAME_ALLOWED_REGEX = /^[\p{L}\p{M}\p{N} _.'-]+$/u;
// Explicitly reject C0/C1 control characters (including newlines, tabs, etc.)
const CONTROL_CHAR_REGEX = /\p{Cc}/u;

export function normalizeRoomCode(rawCode) {
  if (typeof rawCode !== "string") {
    return "";
  }
  return rawCode.trim().toUpperCase();
}

export function validateRoomCode(rawCode) {
  const roomCode = normalizeRoomCode(rawCode);
  if (!ROOM_CODE_REGEX.test(roomCode)) {
    throw new AppError(
      `Room code must be ${ROOM_CODE_LENGTH} valid alphanumeric characters`,
      400,
      "INVALID_PAYLOAD"
    );
  }
  return roomCode;
}

export function normalizeNickname(rawNickname) {
  if (typeof rawNickname !== "string") {
    return "";
  }
  return rawNickname.trim().replace(/\s+/g, " ");
}

export function getNormalizedNicknameKey(nickname) {
  return nickname.toLowerCase();
}

export function validateNickname(rawNickname) {
  if (typeof rawNickname !== "string") {
    throw new AppError("Nickname is required", 400, "INVALID_NICKNAME");
  }

  if (CONTROL_CHAR_REGEX.test(rawNickname)) {
    throw new AppError("Nickname contains invalid control characters", 400, "INVALID_NICKNAME");
  }

  const nickname = normalizeNickname(rawNickname);
  const length = [...nickname].length;

  if (length < NICKNAME_MIN_LENGTH || length > NICKNAME_MAX_LENGTH) {
    throw new AppError(
      `Nickname must be between ${NICKNAME_MIN_LENGTH} and ${NICKNAME_MAX_LENGTH} characters`,
      400,
      "INVALID_NICKNAME"
    );
  }

  if (!NICKNAME_ALLOWED_REGEX.test(nickname)) {
    throw new AppError(
      "Nickname may only contain letters, numbers, spaces, hyphens, underscores, periods, and apostrophes",
      400,
      "INVALID_NICKNAME"
    );
  }

  return nickname;
}

export function validateSessionToken(rawToken) {
  if (typeof rawToken !== "string") {
    throw new AppError("Invalid player session", 401, "INVALID_SESSION");
  }
  const token = rawToken.trim();
  if (token.length < 16 || token.length > 256) {
    throw new AppError("Invalid player session", 401, "INVALID_SESSION");
  }
  return token;
}

export function validatePlayerId(rawPlayerId) {
  if (typeof rawPlayerId !== "string") {
    throw new AppError("Invalid player session", 401, "INVALID_SESSION");
  }
  const playerId = rawPlayerId.trim();
  if (!/^player_[a-f0-9-]{8,64}$/i.test(playerId)) {
    throw new AppError("Invalid player session", 401, "INVALID_SESSION");
  }
  return playerId;
}

export function validateCreateRoomPayload(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new AppError("Invalid request payload", 400, "INVALID_PAYLOAD");
  }
  const quizId = validateQuizId(payload.quizId);
  return { quizId };
}

export function validateJoinRoomPayload(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new AppError("Invalid request payload", 400, "INVALID_PAYLOAD");
  }
  const roomCode = validateRoomCode(payload.roomCode);
  const nickname = validateNickname(payload.nickname);
  return { roomCode, nickname };
}

export function validateRoomCodePayload(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new AppError("Invalid request payload", 400, "INVALID_PAYLOAD");
  }
  const roomCode = validateRoomCode(payload.roomCode);
  return { roomCode };
}

export function validateReconnectPayload(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new AppError("Invalid player session", 401, "INVALID_SESSION");
  }
  const roomCode = validateRoomCode(payload.roomCode);
  const playerId = validatePlayerId(payload.playerId);
  const sessionToken = validateSessionToken(payload.sessionToken);
  return { roomCode, playerId, sessionToken };
}
