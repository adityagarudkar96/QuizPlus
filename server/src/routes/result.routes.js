import { Router } from "express";
import {
  getResultByIdController,
  listResultsController,
} from "../controllers/result.controller.js";
import { requireAuth } from "../middleware/auth.middleware.js";

const router = Router();

// Strictly host-only: protected by HTTP-only JWT cookie auth
router.use(requireAuth);

router.get("/", listResultsController);
router.get("/:resultId", getResultByIdController);

export default router;
