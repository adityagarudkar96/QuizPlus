import { emitWithAck } from "./room.service";

export function startGameRequest(roomCode) {
  return emitWithAck("game:start", { roomCode });
}

export function submitAnswerRequest({ roomCode, questionIndex, selectedOptionIndex }) {
  return emitWithAck("game:submit-answer", {
    roomCode,
    questionIndex,
    selectedOptionIndex,
  });
}

export function nextQuestionRequest({ roomCode, expectedQuestionIndex }) {
  return emitWithAck("game:next-question", {
    roomCode,
    expectedQuestionIndex,
  });
}
