/**
 * Send a consistent JSON success response across all API endpoints.
 */
export function sendSuccess(
  res,
  { statusCode = 200, message = "OK", data = null } = {}
) {
  const payload = {
    success: true,
    message,
  };

  if (data !== null) {
    payload.data = data;
  }

  return res.status(statusCode).json(payload);
}
