export function sendSuccess(res, statusCode, message, data = {}) {
  return res.status(statusCode).json({
    success: true,
    message,
    data,
  });
}

export function sendError(res, statusCode, message, code = "INTERNAL_ERROR") {
  return res.status(statusCode).json({
    success: false,
    message,
    error: {
      code,
    },
  });
}
