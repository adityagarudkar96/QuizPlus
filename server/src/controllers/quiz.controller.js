import {
  createQuiz,
  deleteQuiz,
  getQuizById,
  listQuizzesByHost,
  updateQuiz,
} from "../services/quiz.service.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { sendSuccess } from "../utils/response.js";
import { validateQuizId, validateQuizInput } from "../validators/quiz.validator.js";

export const createQuizController = asyncHandler(async (req, res) => {
  const input = validateQuizInput(req.body);
  const quiz = await createQuiz(req.user._id, input);
  return sendSuccess(res, 201, "Quiz created successfully", { quiz });
});

export const listQuizzesController = asyncHandler(async (req, res) => {
  const quizzes = await listQuizzesByHost(req.user._id);
  return sendSuccess(res, 200, "Quizzes retrieved successfully", { quizzes });
});

export const getQuizByIdController = asyncHandler(async (req, res) => {
  const quizId = validateQuizId(req.params.quizId);
  const quiz = await getQuizById(req.user._id, quizId);
  return sendSuccess(res, 200, "Quiz retrieved successfully", { quiz });
});

export const updateQuizController = asyncHandler(async (req, res) => {
  const quizId = validateQuizId(req.params.quizId);
  const input = validateQuizInput(req.body);
  const quiz = await updateQuiz(req.user._id, quizId, input);
  return sendSuccess(res, 200, "Quiz updated successfully", { quiz });
});

export const deleteQuizController = asyncHandler(async (req, res) => {
  const quizId = validateQuizId(req.params.quizId);
  const deleted = await deleteQuiz(req.user._id, quizId);
  return sendSuccess(res, 200, "Quiz deleted successfully", { quiz: deleted });
});
