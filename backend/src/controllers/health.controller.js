import { getHealthStatus } from "../services/health.service.js";
import { sendSuccess } from "../utils/apiResponse.js";

/**
 * Handle GET /api/health requests.
 */
export function checkHealth(_req, res) {
  const health = getHealthStatus();

  return sendSuccess(res, {
    statusCode: 200,
    message: "Backend server is running",
    data: health,
  });
}
