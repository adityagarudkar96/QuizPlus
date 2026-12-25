export const MAX_PLAYERS = 100;
export const ROOM_CODE_LENGTH = 6;
export const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const ROOM_CODE_MAX_RETRIES = 10;

export const NICKNAME_MIN_LENGTH = 2;
export const NICKNAME_MAX_LENGTH = 20;

export const ROOM_STATUS = Object.freeze({
  WAITING: "WAITING",
  QUESTION_ACTIVE: "QUESTION_ACTIVE",
  QUESTION_REVEAL: "QUESTION_REVEAL",
  COMPLETED: "COMPLETED",
  CLOSED: "CLOSED",
});

export const INACTIVE_ROOM_STATUSES = new Set([
  ROOM_STATUS.CLOSED,
  ROOM_STATUS.COMPLETED,
]);

export const POINTS_CORRECT = 100;
export const POINTS_INCORRECT = 0;
export const POINTS_UNANSWERED = 0;
export const OPTION_COUNT = 4;
export const TIMER_HEARTBEAT_MS = 5000;

export const RESULTS_DEFAULT_PAGE = 1;
export const RESULTS_DEFAULT_LIMIT = 20;
export const RESULTS_MAX_LIMIT = 100;

export const REDIS_PREFIX = "quizpulse:";

export function getSocketRoomName(roomCode) {
  return `room:${roomCode}`;
}
