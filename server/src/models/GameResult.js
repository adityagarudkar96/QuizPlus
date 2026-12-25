import mongoose from "mongoose";

const playerResultSchema = new mongoose.Schema(
  {
    playerId: {
      type: String,
      required: true,
      trim: true,
    },
    nickname: {
      type: String,
      required: true,
      trim: true,
    },
    score: {
      type: Number,
      required: true,
      min: 0,
    },
    correctAnswers: {
      type: Number,
      required: true,
      min: 0,
    },
    wrongAnswers: {
      type: Number,
      required: true,
      min: 0,
    },
    unanswered: {
      type: Number,
      required: true,
      min: 0,
    },
    rank: {
      type: Number,
      required: true,
      min: 1,
    },
  },
  { _id: false }
);

const gameResultSchema = new mongoose.Schema(
  {
    gameId: {
      type: String,
      required: true,
      trim: true,
      unique: true,
    },
    roomCode: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },
    quiz: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Quiz",
      required: true,
    },
    quizTitle: {
      type: String,
      required: true,
      trim: true,
      default: "",
    },
    host: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    startedAt: {
      type: Date,
      required: true,
    },
    completedAt: {
      type: Date,
      required: true,
    },
    totalQuestions: {
      type: Number,
      required: true,
      min: 1,
    },
    totalPlayers: {
      type: Number,
      required: true,
      min: 0,
    },
    players: {
      type: [playerResultSchema],
      default: [],
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
  }
);

gameResultSchema.index({ host: 1, completedAt: -1 });
gameResultSchema.index({ quiz: 1, completedAt: -1 });
gameResultSchema.index({ roomCode: 1 });

export const GameResult = mongoose.model("GameResult", gameResultSchema);
