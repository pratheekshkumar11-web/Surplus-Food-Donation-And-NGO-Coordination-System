/**
 * Send a consistent JSON success response across all API endpoints.
 */
export function sendSuccess(
  res,
  { statusCode = 200, message = "OK", data = null, meta = null } = {}
) {
  const payload = {
    success: true,
    message,
  };

  if (data !== null) {
    payload.data = data;
  }

  if (meta !== null) {
    payload.meta = meta;
  }

  return res.status(statusCode).json(payload);
}

/**
 * Send a consistent JSON error response across middleware and controllers.
 */
export function sendError(
  res,
  {
    statusCode = 500,
    message = "Internal server error",
    code = "INTERNAL_ERROR",
    details = null,
    data = null,
    requestId = null,
  } = {}
) {
  const payload = {
    success: false,
    message,
    error: {
      code,
    },
  };

  if (details !== null) {
    payload.error.details = details;
  }

  if (data !== null) {
    payload.data = data;
  }

  if (requestId) {
    payload.requestId = requestId;
  }

  return res.status(statusCode).json(payload);
}
