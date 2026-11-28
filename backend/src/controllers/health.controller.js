import { getHealthStatus } from "../services/health.service.js";
import { sendError, sendSuccess } from "../utils/apiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";

/**
 * Handle GET /api/v1/health requests.
 * Returns 200 when PostgreSQL is reachable and 503 when disconnected.
 */
export const checkHealth = asyncHandler(async (req, res) => {
  const detailsParam = req.validated?.query?.details;
  const includeDetails = detailsParam !== "false";

  const { isHealthy, payload } = await getHealthStatus({ includeDetails });

  if (!isHealthy) {
    return sendError(res, {
      statusCode: 503,
      message: "Backend running in degraded mode: PostgreSQL unavailable",
      code: "DATABASE_UNAVAILABLE",
      data: payload,
      requestId: req.requestId,
    });
  }

  return sendSuccess(res, {
    statusCode: 200,
    message: "Backend server and PostgreSQL database are healthy",
    data: payload,
  });
});
