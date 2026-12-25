import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { validateQuizForm } from "../src/utils/quizValidation.js";
import {
  normalizeNickname,
  normalizeRoomCode,
  validateNickname,
  validateRoomCode,
} from "../src/utils/roomValidation.js";

describe("client room validation", () => {
  it("normalizes and validates room codes", () => {
    assert.equal(normalizeRoomCode("  ab23cd "), "AB23CD");
    assert.equal(validateRoomCode("ab23cd"), "");
    assert.notEqual(validateRoomCode("123"), "");
    assert.notEqual(validateRoomCode("AB01CD"), "");
  });

  it("normalizes and validates Unicode nicknames", () => {
    assert.equal(normalizeNickname("  आदित्य   99 "), "आदित्य 99");
    assert.equal(validateNickname("आदित्य 99"), "");
    assert.equal(validateNickname("José_1"), "");
    assert.notEqual(validateNickname("a"), "");
    assert.notEqual(validateNickname("<b>bad</b>"), "");
  });
});

describe("client quiz validation", () => {
  it("accepts draft quiz with zero questions", () => {
    const res = validateQuizForm({ title: "  My Draft  ", description: " ", questions: [] });
    assert.equal(res.payload.title, "My Draft");
    assert.equal(res.payload.description, "");
    assert.deepEqual(res.payload.questions, []);
  });

  it("rejects duplicate options case-insensitively", () => {
    const res = validateQuizForm({
      title: "Quiz",
      description: "",
      questions: [
        {
          questionText: "Pick one",
          options: ["One", "one", "Two", "Three"],
          correctOptionIndex: 0,
          timeLimit: 20,
        },
      ],
    });
    assert.equal(typeof res, "string");
    assert.match(res, /duplicate/i);
  });
});
