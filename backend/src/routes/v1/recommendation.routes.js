import { Router } from "express";
import {
  acceptMatchRecommendation,
  getDonationNgoRecommendations,
  getMatchingConfiguration,
  getNgoDonationRecommendations,
  ignoreMatchRecommendation,
  restoreMatchRecommendation,
} from "../../controllers/matching.controller.js";
import {
  authenticate,
  authorizeRoles,
} from "../../middleware/auth.middleware.js";
import { validateRequest } from "../../middleware/validate.middleware.js";
import {
  acceptRecommendationBodySchema,
  donationIdParamSchema,
  donorRecommendationsQuerySchema,
  ngoRecommendationsQuerySchema,
  recommendationIdParamSchema,
} from "../../validators/matching.validator.js";

const router = Router();

router.get("/config", authenticate, getMatchingConfiguration);

router.get(
  "/donations/:donationId",
  authenticate,
  authorizeRoles("DONOR", "ADMIN"),
  validateRequest({
    params: donationIdParamSchema,
    query: donorRecommendationsQuerySchema,
  }),
  getDonationNgoRecommendations
);

router.get(
  "/ngo",
  authenticate,
  authorizeRoles("NGO"),
  validateRequest({ query: ngoRecommendationsQuerySchema }),
  getNgoDonationRecommendations
);

router.post(
  "/:id/ignore",
  authenticate,
  authorizeRoles("DONOR", "NGO"),
  validateRequest({ params: recommendationIdParamSchema }),
  ignoreMatchRecommendation
);

router.post(
  "/:id/restore",
  authenticate,
  authorizeRoles("DONOR", "NGO"),
  validateRequest({ params: recommendationIdParamSchema }),
  restoreMatchRecommendation
);

router.post(
  "/:id/accept",
  authenticate,
  authorizeRoles("DONOR", "NGO"),
  validateRequest({
    params: recommendationIdParamSchema,
    body: acceptRecommendationBodySchema,
  }),
  acceptMatchRecommendation
);

export default router;
