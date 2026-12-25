import mongoose from "mongoose";
import {
  DEFAULT_TIME_LIMIT_SECONDS,
  MAX_DESCRIPTION_LENGTH,
  MAX_OPTION_TEXT_LENGTH,
  MAX_QUESTION_TEXT_LENGTH,
  MAX_TIME_LIMIT_SECONDS,
  MAX_TITLE_LENGTH,
  MIN_OPTION_TEXT_LENGTH,
  MIN_QUESTION_TEXT_LENGTH,
  MIN_TIME_LIMIT_SECONDS,
  MIN_TITLE_LENGTH,
  OPTIONS_PER_QUESTION,
} from "../validators/quiz.validator.js";

function hasValidUniqueOptions(options) {
  if (!Array.isArray(options) || options.length !== OPTIONS_PER_QUESTION) {
    return false;
  }
  const seen = new Set();
  for (const option of options) {
    if (typeof option !== "string") {
      return false;
    }
    const trimmed = option.trim();
    if (
      trimmed.length < MIN_OPTION_TEXT_LENGTH ||
      trimmed.length > MAX_OPTION_TEXT_LENGTH
    ) {
      return false;
    }
    const comparable = trimmed.toLowerCase();
    if (seen.has(comparable)) {
      return false;
    }
    seen.add(comparable);
  }
  return true;
}

const questionSchema = new mongoose.Schema({
  questionText: {
    type: String,
    required: [true, "Question text is required"],
    trim: true,
    minlength: MIN_QUESTION_TEXT_LENGTH,
    maxlength: MAX_QUESTION_TEXT_LENGTH,
  },
  options: {
    type: [
      {
        type: String,
        required: true,
        trim: true,
        minlength: MIN_OPTION_TEXT_LENGTH,
        maxlength: MAX_OPTION_TEXT_LENGTH,
      },
    ],
    required: true,
    validate: {
      validator: hasValidUniqueOptions,
      message: `Each question must have exactly ${OPTIONS_PER_QUESTION} unique non-empty options`,
    },
  },
  correctOptionIndex: {
    type: Number,
    required: [true, "Correct option index is required"],
    min: 0,
    max: OPTIONS_PER_QUESTION - 1,
    validate: {
      validator: Number.isInteger,
      message: "Correct option index must be an integer",
    },
  },
  timeLimit: {
    type: Number,
    required: true,
    default: DEFAULT_TIME_LIMIT_SECONDS,
    min: MIN_TIME_LIMIT_SECONDS,
    max: MAX_TIME_LIMIT_SECONDS,
    validate: {
      validator: Number.isInteger,
      message: "Time limit must be an integer",
    },
  },
});

const quizSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, "Quiz title is required"],
      trim: true,
      minlength: MIN_TITLE_LENGTH,
      maxlength: MAX_TITLE_LENGTH,
    },
    description: {
      type: String,
      default: "",
      trim: true,
      maxlength: MAX_DESCRIPTION_LENGTH,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    questions: {
      type: [questionSchema],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

export const Quiz = mongoose.model("Quiz", quizSchema);
