import { env } from "../config/env.js";
import { AppError } from "../utils/AppError.js";
import { sendError } from "../utils/response.js";

export function notFoundHandler(_req, _res, next) {
  next(new AppError("Requested resource not found", 404, "NOT_FOUND"));
}

export function errorHandler(err, _req, res, _next) {
  if (err instanceof AppError) {
    return sendError(res, err.statusCode, err.message, err.code);
  }

  if (err?.code === 11000) {
    const isEmail = Boolean(err.keyPattern?.email || err.keyValue?.email);
    if (isEmail) {
      return sendError(
        res,
        409,
        "An account with this email already exists",
        "EMAIL_ALREADY_EXISTS"
      );
    }
    return sendError(res, 409, "Resource already exists", "CONFLICT");
  }

  if (err?.name === "ValidationError") {
    const firstMessage = Object.values(err.errors || {})[0]?.message || "Validation failed";
    return sendError(res, 400, firstMessage, "VALIDATION_ERROR");
  }

  if (
    err?.type === "entity.parse.failed" ||
    (err instanceof SyntaxError && err.status === 400 && "body" in err)
  ) {
    return sendError(res, 400, "Invalid JSON payload", "INVALID_JSON");
  }

  if (err?.name === "JsonWebTokenError" || err?.name === "TokenExpiredError") {
    return sendError(res, 401, "Authentication required", "UNAUTHORIZED");
  }

  if (!env.isProduction) {
    console.error("[Error]", err?.name || "Error", err?.message || "Unexpected error");
  } else {
    console.error("[Error] Unexpected server error");
  }

  return sendError(res, 500, "Internal server error", "INTERNAL_ERROR");
}
