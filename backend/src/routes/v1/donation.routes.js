import { Router } from "express";
import {
  browseDonations,
  cancelDonation,
  createDonation,
  getDonationDetails,
  getMyDonations,
  getMyNgoRequests,
  requestDonation,
  respondToRequest,
  updateDonation,
} from "../../controllers/donation.controller.js";
import {
  authenticate,
  authorizeRoles,
  optionalAuthenticate,
} from "../../middleware/auth.middleware.js";
import { handleOptionalDonationImageUpload } from "../../middleware/upload.middleware.js";
import { validateRequest } from "../../middleware/validate.middleware.js";
import {
  browseDonationsQuerySchema,
  createDonationRequestSchema,
  createDonationSchema,
  donationAndRequestParamSchema,
  donationIdParamSchema,
  donorHistoryQuerySchema,
  respondToRequestSchema,
  updateDonationSchema,
} from "../../validators/donation.validator.js";

const router = Router();

// Browse open available donations (filterable by category, quantity, location, urgency)
router.get(
  "/",
  optionalAuthenticate,
  validateRequest({ query: browseDonationsQuerySchema }),
  browseDonations
);

// Donor donation history & NGO request history (declared before /:id)
router.get(
  "/my",
  authenticate,
  authorizeRoles("DONOR"),
  validateRequest({ query: donorHistoryQuerySchema }),
  getMyDonations
);

router.get(
  "/requests/my",
  authenticate,
  authorizeRoles("NGO"),
  getMyNgoRequests
);

// Create a surplus food donation (DONOR only)
router.post(
  "/",
  authenticate,
  authorizeRoles("DONOR"),
  handleOptionalDonationImageUpload,
  validateRequest({ body: createDonationSchema }),
  createDonation
);

// Single donation details
router.get(
  "/:id",
  optionalAuthenticate,
  validateRequest({ params: donationIdParamSchema }),
  getDonationDetails
);

// Edit an eligible donation (DONOR owner only)
router.patch(
  "/:id",
  authenticate,
  authorizeRoles("DONOR"),
  handleOptionalDonationImageUpload,
  validateRequest({ params: donationIdParamSchema, body: updateDonationSchema }),
  updateDonation
);

// Cancel an eligible donation (DONOR owner only)
router.post(
  "/:id/cancel",
  authenticate,
  authorizeRoles("DONOR"),
  validateRequest({ params: donationIdParamSchema }),
  cancelDonation
);

// NGO requests a donation
router.post(
  "/:id/requests",
  authenticate,
  authorizeRoles("NGO"),
  validateRequest({
    params: donationIdParamSchema,
    body: createDonationRequestSchema,
  }),
  requestDonation
);

// Donor accepts or rejects an NGO request
router.patch(
  "/:id/requests/:requestId/respond",
  authenticate,
  authorizeRoles("DONOR"),
  validateRequest({
    params: donationAndRequestParamSchema,
    body: respondToRequestSchema,
  }),
  respondToRequest
);

export default router;
