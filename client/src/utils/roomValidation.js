export const ROOM_CODE_LENGTH = 6;
export const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const NICKNAME_MIN_LENGTH = 2;
export const NICKNAME_MAX_LENGTH = 20;

const ROOM_CODE_REGEX = new RegExp(`^[${ROOM_CODE_ALPHABET}]{${ROOM_CODE_LENGTH}}$`);
const NICKNAME_ALLOWED_REGEX = /^[\p{L}\p{M}\p{N} _.'-]+$/u;
const CONTROL_CHAR_REGEX = /\p{Cc}/u;

export function normalizeRoomCode(rawCode) {
  if (typeof rawCode !== "string") {
    return "";
  }
  return rawCode.trim().toUpperCase();
}

export function validateRoomCode(rawCode) {
  const roomCode = normalizeRoomCode(rawCode);
  if (!roomCode) {
    return "Please enter a room code.";
  }
  if (!ROOM_CODE_REGEX.test(roomCode)) {
    return `Room code must be ${ROOM_CODE_LENGTH} valid characters (letters and numbers 2–9).`;
  }
  return "";
}

export function normalizeNickname(rawNickname) {
  if (typeof rawNickname !== "string") {
    return "";
  }
  return rawNickname.trim().replace(/\s+/g, " ");
}

export function validateNickname(rawNickname) {
  if (typeof rawNickname !== "string" || !rawNickname.trim()) {
    return "Please enter a nickname.";
  }
  if (CONTROL_CHAR_REGEX.test(rawNickname)) {
    return "Nickname contains invalid control characters.";
  }
  const normalized = normalizeNickname(rawNickname);
  const length = [...normalized].length;
  if (length < NICKNAME_MIN_LENGTH || length > NICKNAME_MAX_LENGTH) {
    return `Nickname must be between ${NICKNAME_MIN_LENGTH} and ${NICKNAME_MAX_LENGTH} characters.`;
  }
  if (!NICKNAME_ALLOWED_REGEX.test(normalized)) {
    return "Nickname may only contain letters, numbers, spaces, hyphens, underscores, periods, and apostrophes.";
  }
  return "";
}
