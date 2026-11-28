import * as analyticsService from "../services/analytics.service.js";
import { sendSuccess } from "../utils/apiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";

/**
 * GET /api/v1/analytics/impact
 */
export const getImpactSummary = asyncHandler(async (req, res) => {
  const analytics = await analyticsService.getImpactAnalytics(req.user || null);

  return sendSuccess(res, {
    statusCode: 200,
    message: "Impact analytics computed from database records",
    data: { analytics },
  });
});
