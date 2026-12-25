import mongoose from "mongoose";
import { AppError } from "../utils/AppError.js";

export const MIN_TITLE_LENGTH = 1;
export const MAX_TITLE_LENGTH = 120;
export const MAX_DESCRIPTION_LENGTH = 500;
export const MIN_QUESTION_TEXT_LENGTH = 1;
export const MAX_QUESTION_TEXT_LENGTH = 500;
export const OPTIONS_PER_QUESTION = 4;
export const MIN_OPTION_TEXT_LENGTH = 1;
export const MAX_OPTION_TEXT_LENGTH = 200;
export const MIN_TIME_LIMIT_SECONDS = 5;
export const MAX_TIME_LIMIT_SECONDS = 120;
export const DEFAULT_TIME_LIMIT_SECONDS = 20;

const OBJECT_ID_HEX_REGEX = /^[a-fA-F0-9]{24}$/;

export function validateQuizId(quizId) {
  if (
    typeof quizId !== "string" ||
    !OBJECT_ID_HEX_REGEX.test(quizId) ||
    !mongoose.isValidObjectId(quizId)
  ) {
    throw new AppError("Invalid quiz ID", 400, "INVALID_QUIZ_ID");
  }
  return quizId;
}

export function validateQuestion(rawQuestion, index) {
  const questionLabel = `Question ${index + 1}`;

  if (!rawQuestion || typeof rawQuestion !== "object" || Array.isArray(rawQuestion)) {
    throw new AppError(`${questionLabel} must be an object`, 400, "INVALID_QUESTION");
  }

  const { questionText, options, correctOptionIndex, timeLimit } = rawQuestion;

  if (typeof questionText !== "string") {
    throw new AppError(`${questionLabel} text is required`, 400, "INVALID_QUESTION_TEXT");
  }
  const trimmedQuestionText = questionText.trim();
  if (
    trimmedQuestionText.length < MIN_QUESTION_TEXT_LENGTH ||
    trimmedQuestionText.length > MAX_QUESTION_TEXT_LENGTH
  ) {
    throw new AppError(
      `${questionLabel} text must be between ${MIN_QUESTION_TEXT_LENGTH} and ${MAX_QUESTION_TEXT_LENGTH} characters`,
      400,
      "INVALID_QUESTION_TEXT"
    );
  }

  if (!Array.isArray(options) || options.length !== OPTIONS_PER_QUESTION) {
    throw new AppError(
      `${questionLabel} must have exactly ${OPTIONS_PER_QUESTION} options`,
      400,
      "INVALID_QUESTION_OPTIONS"
    );
  }

  const normalizedOptions = [];
  const seenOptions = new Set();

  for (let i = 0; i < options.length; i += 1) {
    const rawOption = options[i];
    if (typeof rawOption !== "string") {
      throw new AppError(
        `${questionLabel}, option ${i + 1} must be a string`,
        400,
        "INVALID_QUESTION_OPTIONS"
      );
    }

    const trimmedOption = rawOption.trim();
    if (
      trimmedOption.length < MIN_OPTION_TEXT_LENGTH ||
      trimmedOption.length > MAX_OPTION_TEXT_LENGTH
    ) {
      throw new AppError(
        `${questionLabel}, option ${i + 1} must be between ${MIN_OPTION_TEXT_LENGTH} and ${MAX_OPTION_TEXT_LENGTH} characters`,
        400,
        "INVALID_QUESTION_OPTIONS"
      );
    }

    const comparable = trimmedOption.toLowerCase();
    if (seenOptions.has(comparable)) {
      throw new AppError(
        `${questionLabel} cannot contain duplicate options`,
        400,
        "DUPLICATE_QUESTION_OPTIONS"
      );
    }
    seenOptions.add(comparable);
    normalizedOptions.push(trimmedOption);
  }

  if (
    typeof correctOptionIndex !== "number" ||
    !Number.isInteger(correctOptionIndex) ||
    correctOptionIndex < 0 ||
    correctOptionIndex >= OPTIONS_PER_QUESTION
  ) {
    throw new AppError(
      `${questionLabel} correctOptionIndex must be an integer between 0 and ${OPTIONS_PER_QUESTION - 1}`,
      400,
      "INVALID_CORRECT_OPTION"
    );
  }

  let validatedTimeLimit = DEFAULT_TIME_LIMIT_SECONDS;
  if (timeLimit !== undefined) {
    if (
      typeof timeLimit !== "number" ||
      !Number.isInteger(timeLimit) ||
      timeLimit < MIN_TIME_LIMIT_SECONDS ||
      timeLimit > MAX_TIME_LIMIT_SECONDS
    ) {
      throw new AppError(
        `${questionLabel} timeLimit must be an integer between ${MIN_TIME_LIMIT_SECONDS} and ${MAX_TIME_LIMIT_SECONDS} seconds`,
        400,
        "INVALID_TIME_LIMIT"
      );
    }
    validatedTimeLimit = timeLimit;
  }

  return {
    questionText: trimmedQuestionText,
    options: normalizedOptions,
    correctOptionIndex,
    timeLimit: validatedTimeLimit,
  };
}

export function validateQuizInput(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new AppError("Invalid quiz payload", 400, "INVALID_QUIZ_PAYLOAD");
  }

  const { title, description, questions } = body;

  if (typeof title !== "string") {
    throw new AppError("Quiz title is required", 400, "INVALID_QUIZ_TITLE");
  }
  const trimmedTitle = title.trim();
  if (trimmedTitle.length < MIN_TITLE_LENGTH || trimmedTitle.length > MAX_TITLE_LENGTH) {
    throw new AppError(
      `Quiz title must be between ${MIN_TITLE_LENGTH} and ${MAX_TITLE_LENGTH} characters`,
      400,
      "INVALID_QUIZ_TITLE"
    );
  }

  let trimmedDescription = "";
  if (description !== undefined) {
    if (typeof description !== "string") {
      throw new AppError("Quiz description must be a string", 400, "INVALID_QUIZ_DESCRIPTION");
    }
    trimmedDescription = description.trim();
    if (trimmedDescription.length > MAX_DESCRIPTION_LENGTH) {
      throw new AppError(
        `Quiz description must not exceed ${MAX_DESCRIPTION_LENGTH} characters`,
        400,
        "INVALID_QUIZ_DESCRIPTION"
      );
    }
  }

  let validatedQuestions = [];
  if (questions !== undefined) {
    if (!Array.isArray(questions)) {
      throw new AppError("Questions must be an array", 400, "INVALID_QUESTIONS");
    }
    validatedQuestions = questions.map((question, index) => validateQuestion(question, index));
  }

  return {
    title: trimmedTitle,
    description: trimmedDescription,
    questions: validatedQuestions,
  };
}
