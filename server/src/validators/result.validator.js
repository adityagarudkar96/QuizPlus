import { AppError } from "../utils/AppError.js";
import {
  RESULTS_DEFAULT_LIMIT,
  RESULTS_DEFAULT_PAGE,
  RESULTS_MAX_LIMIT,
} from "../utils/constants.js";

const OBJECT_ID_HEX_REGEX = /^[a-fA-F0-9]{24}$/;

export function validateResultId(resultId) {
  if (typeof resultId !== "string" || !OBJECT_ID_HEX_REGEX.test(resultId.trim())) {
    throw new AppError("Invalid result ID", 400, "INVALID_RESULT_ID");
  }
  return resultId.trim();
}

export function validateResultsPagination(query = {}) {
  let page = RESULTS_DEFAULT_PAGE;
  let limit = RESULTS_DEFAULT_LIMIT;

  if (query.page !== undefined && query.page !== "") {
    const rawPage = String(query.page).trim();
    if (!/^\d+$/.test(rawPage)) {
      throw new AppError("page must be a positive integer", 400, "INVALID_PAGINATION");
    }
    page = Number.parseInt(rawPage, 10);
    if (!Number.isInteger(page) || page < 1) {
      throw new AppError("page must be a positive integer", 400, "INVALID_PAGINATION");
    }
  }

  if (query.limit !== undefined && query.limit !== "") {
    const rawLimit = String(query.limit).trim();
    if (!/^\d+$/.test(rawLimit)) {
      throw new AppError("limit must be a positive integer", 400, "INVALID_PAGINATION");
    }
    limit = Number.parseInt(rawLimit, 10);
    if (!Number.isInteger(limit) || limit < 1 || limit > RESULTS_MAX_LIMIT) {
      throw new AppError(
        `limit must be an integer between 1 and ${RESULTS_MAX_LIMIT}`,
        400,
        "INVALID_PAGINATION"
      );
    }
  }

  return { page, limit };
}
