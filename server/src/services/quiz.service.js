import { Quiz } from "../models/Quiz.js";
import { AppError } from "../utils/AppError.js";
import { isQuizInActiveGame as checkQuizInActiveGame } from "./room.service.js";

/**
 * Service boundary for checking whether a quiz is currently used in an active game.
 * Delegates to live Redis room/game state in room.service.js.
 */
export async function isQuizInActiveGame(quizId) {
  return checkQuizInActiveGame(quizId);
}

export function formatQuizSummary(quiz) {
  const questionCount =
    typeof quiz.questionCount === "number"
      ? quiz.questionCount
      : Array.isArray(quiz.questions)
        ? quiz.questions.length
        : 0;

  return {
    id: quiz._id.toString(),
    title: quiz.title,
    description: quiz.description ?? "",
    questionCount,
    createdAt: quiz.createdAt,
    updatedAt: quiz.updatedAt,
  };
}

export function formatQuizDetail(quiz) {
  const questions = Array.isArray(quiz.questions)
    ? quiz.questions.map((question) => ({
        id: question._id.toString(),
        questionText: question.questionText,
        options: [...question.options],
        correctOptionIndex: question.correctOptionIndex,
        timeLimit: question.timeLimit,
      }))
    : [];

  return {
    ...formatQuizSummary(quiz),
    questionCount: questions.length,
    questions,
  };
}

export async function createQuiz(hostId, input) {
  const quiz = await Quiz.create({
    title: input.title,
    description: input.description,
    questions: input.questions,
    createdBy: hostId,
  });

  return formatQuizDetail(quiz);
}

export async function listQuizzesByHost(hostId) {
  const quizzes = await Quiz.aggregate([
    { $match: { createdBy: hostId } },
    { $sort: { updatedAt: -1 } },
    {
      $project: {
        title: 1,
        description: 1,
        questionCount: { $size: { $ifNull: ["$questions", []] } },
        createdAt: 1,
        updatedAt: 1,
      },
    },
  ]);

  return quizzes.map(formatQuizSummary);
}

export async function getQuizById(hostId, quizId) {
  const quiz = await Quiz.findOne({ _id: quizId, createdBy: hostId });
  if (!quiz) {
    throw new AppError("Quiz not found", 404, "QUIZ_NOT_FOUND");
  }

  return formatQuizDetail(quiz);
}

export async function updateQuiz(hostId, quizId, input) {
  const quiz = await Quiz.findOneAndUpdate(
    { _id: quizId, createdBy: hostId },
    {
      $set: {
        title: input.title,
        description: input.description,
        questions: input.questions,
      },
    },
    {
      returnDocument: "after",
      runValidators: true,
    }
  );

  if (!quiz) {
    throw new AppError("Quiz not found", 404, "QUIZ_NOT_FOUND");
  }

  return formatQuizDetail(quiz);
}

export async function deleteQuiz(hostId, quizId) {
  // Verify ownership before checking active game status to avoid leaking another host's quiz state
  const existing = await Quiz.findOne({ _id: quizId, createdBy: hostId })
    .select("_id")
    .lean();

  if (!existing) {
    throw new AppError("Quiz not found", 404, "QUIZ_NOT_FOUND");
  }

  const inActiveGame = await isQuizInActiveGame(quizId);
  if (inActiveGame) {
    throw new AppError(
      "Cannot delete a quiz that is currently being used in an active game",
      409,
      "QUIZ_IN_ACTIVE_GAME"
    );
  }

  const deleted = await Quiz.findOneAndDelete({ _id: quizId, createdBy: hostId });
  if (!deleted) {
    throw new AppError("Quiz not found", 404, "QUIZ_NOT_FOUND");
  }

  return { id: deleted._id.toString() };
}
