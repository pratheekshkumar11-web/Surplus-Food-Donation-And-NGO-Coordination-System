import { getMatchingConfig } from "../config/matching.config.js";
import * as matchingService from "../services/matching.service.js";
import { sendSuccess } from "../utils/apiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";

/**
 * GET /api/v1/recommendations/config
 * Exposes documented heuristic matching weights transparently.
 */
export const getMatchingConfiguration = asyncHandler(async (_req, res) => {
  return sendSuccess(res, {
    statusCode: 200,
    message: "Matching heuristic configuration retrieved",
    data: getMatchingConfig(),
  });
});

/**
 * GET /api/v1/recommendations/donations/:donationId
 * Donor (or Admin) fetches ranked NGO recommendations for a donation.
 */
export const getDonationNgoRecommendations = asyncHandler(async (req, res) => {
  const recommendations = await matchingService.getRecommendationsForDonation(
    req.user,
    req.validated.params.donationId,
    req.validated.query
  );

  return sendSuccess(res, {
    statusCode: 200,
    message: "NGO recommendations calculated successfully",
    data: {
      recommendations,
      weights: getMatchingConfig().weights,
    },
    meta: { count: recommendations.length },
  });
});

/**
 * GET /api/v1/recommendations/ngo
 * Authenticated NGO fetches ranked donation recommendations.
 */
export const getNgoDonationRecommendations = asyncHandler(async (req, res) => {
  const recommendations = await matchingService.getRecommendationsForNgo(
    req.user,
    req.validated.query
  );

  return sendSuccess(res, {
    statusCode: 200,
    message: "Donation recommendations calculated successfully",
    data: {
      recommendations,
      weights: getMatchingConfig().weights,
    },
    meta: { count: recommendations.length },
  });
});

/**
 * POST /api/v1/recommendations/:id/ignore
 */
export const ignoreMatchRecommendation = asyncHandler(async (req, res) => {
  const recommendation = await matchingService.updateRecommendationStatus(
    req.user,
    req.validated.params.id,
    "IGNORED"
  );

  return sendSuccess(res, {
    statusCode: 200,
    message: "Recommendation ignored",
    data: { recommendation },
  });
});

/**
 * POST /api/v1/recommendations/:id/restore
 */
export const restoreMatchRecommendation = asyncHandler(async (req, res) => {
  const recommendation = await matchingService.updateRecommendationStatus(
    req.user,
    req.validated.params.id,
    "SUGGESTED"
  );

  return sendSuccess(res, {
    statusCode: 200,
    message: "Recommendation restored",
    data: { recommendation },
  });
});

/**
 * POST /api/v1/recommendations/:id/accept
 */
export const acceptMatchRecommendation = asyncHandler(async (req, res) => {
  const result = await matchingService.acceptRecommendation(
    req.user,
    req.validated.params.id,
    req.validated.body
  );

  return sendSuccess(res, {
    statusCode: 200,
    message: `Recommendation action completed (${result.outcome})`,
    data: result,
  });
});
