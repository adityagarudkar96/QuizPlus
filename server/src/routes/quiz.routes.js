import { Router } from "express";
import {
  createQuizController,
  deleteQuizController,
  getQuizByIdController,
  listQuizzesController,
  updateQuizController,
} from "../controllers/quiz.controller.js";
import { requireAuth } from "../middleware/auth.middleware.js";

const router = Router();

router.use(requireAuth);

router.post("/", createQuizController);
router.get("/", listQuizzesController);
router.get("/:quizId", getQuizByIdController);
router.put("/:quizId", updateQuizController);
router.delete("/:quizId", deleteQuizController);

export default router;
