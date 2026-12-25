import { AppError } from "../utils/AppError.js";
import { OPTION_COUNT } from "../utils/constants.js";
import { validateRoomCode } from "./room.validator.js";

function assertPlainObject(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new AppError("Invalid request payload", 400, "INVALID_PAYLOAD");
  }
}

function validateNonNegativeInt(value, code, message) {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    throw new AppError(message, 400, code);
  }
  return value;
}

export function validateStartGamePayload(payload) {
  assertPlainObject(payload);
  return {
    roomCode: validateRoomCode(payload.roomCode),
  };
}

export function validateSubmitAnswerPayload(payload) {
  assertPlainObject(payload);
  const roomCode = validateRoomCode(payload.roomCode);
  const questionIndex = validateNonNegativeInt(
    payload.questionIndex,
    "INVALID_QUESTION",
    "Question index must be a non-negative integer"
  );
  const selectedOptionIndex = payload.selectedOptionIndex;

  if (
    typeof selectedOptionIndex !== "number" ||
    !Number.isInteger(selectedOptionIndex) ||
    selectedOptionIndex < 0 ||
    selectedOptionIndex >= OPTION_COUNT
  ) {
    throw new AppError(
      `Selected option index must be an integer between 0 and ${OPTION_COUNT - 1}`,
      400,
      "INVALID_ANSWER"
    );
  }

  return {
    roomCode,
    questionIndex,
    selectedOptionIndex,
  };
}

export function validateNextQuestionPayload(payload) {
  assertPlainObject(payload);
  const roomCode = validateRoomCode(payload.roomCode);
  const expectedQuestionIndex = validateNonNegativeInt(
    payload.expectedQuestionIndex,
    "INVALID_QUESTION",
    "expectedQuestionIndex must be a non-negative integer"
  );

  return {
    roomCode,
    expectedQuestionIndex,
  };
}
