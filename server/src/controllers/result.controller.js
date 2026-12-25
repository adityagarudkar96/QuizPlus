import { getResultById, listResultsByHost } from "../services/result.service.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { sendSuccess } from "../utils/response.js";
import {
  validateResultId,
  validateResultsPagination,
} from "../validators/result.validator.js";

export const listResultsController = asyncHandler(async (req, res) => {
  const pagination = validateResultsPagination(req.query);
  const data = await listResultsByHost(req.user._id, pagination);
  return sendSuccess(res, 200, "Results retrieved successfully", data);
});

export const getResultByIdController = asyncHandler(async (req, res) => {
  const resultId = validateResultId(req.params.resultId);
  const result = await getResultById(req.user._id, resultId);
  return sendSuccess(res, 200, "Result retrieved successfully", { result });
});
