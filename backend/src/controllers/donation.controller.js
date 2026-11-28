import * as donationService from "../services/donation.service.js";
import { sendSuccess } from "../utils/apiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";

/**
 * POST /api/v1/donations (DONOR only)
 */
export const createDonation = asyncHandler(async (req, res) => {
  const donation = await donationService.createDonation(
    req.user,
    req.validated.body,
    req.validatedImage || null
  );

  return sendSuccess(res, {
    statusCode: 201,
    message: "Donation created successfully",
    data: { donation },
  });
});

/**
 * GET /api/v1/donations (Browse available donations with filters)
 */
export const browseDonations = asyncHandler(async (req, res) => {
  const donations = await donationService.listAvailableDonations(
    req.validated.query
  );

  return sendSuccess(res, {
    statusCode: 200,
    message: "Available donations retrieved successfully",
    data: { donations },
    meta: { count: donations.length },
  });
});

/**
 * GET /api/v1/donations/my (DONOR donation history)
 */
export const getMyDonations = asyncHandler(async (req, res) => {
  const donations = await donationService.listDonorDonations(
    req.user,
    req.validated.query
  );

  return sendSuccess(res, {
    statusCode: 200,
    message: "Donor donation history retrieved successfully",
    data: { donations },
    meta: { count: donations.length },
  });
});

/**
 * GET /api/v1/donations/requests/my (NGO submitted requests)
 */
export const getMyNgoRequests = asyncHandler(async (req, res) => {
  const requests = await donationService.listNgoRequests(req.user);

  return sendSuccess(res, {
    statusCode: 200,
    message: "NGO donation requests retrieved successfully",
    data: { requests },
    meta: { count: requests.length },
  });
});

/**
 * GET /api/v1/donations/:id
 */
export const getDonationDetails = asyncHandler(async (req, res) => {
  const donation = await donationService.getDonationById(
    req.validated.params.id,
    req.user || null
  );

  return sendSuccess(res, {
    statusCode: 200,
    message: "Donation details retrieved successfully",
    data: { donation },
  });
});

/**
 * PATCH /api/v1/donations/:id (DONOR owner only, eligible statuses)
 */
export const updateDonation = asyncHandler(async (req, res) => {
  const donation = await donationService.updateDonation(
    req.user,
    req.validated.params.id,
    req.validated.body,
    req.validatedImage || null
  );

  return sendSuccess(res, {
    statusCode: 200,
    message: "Donation updated successfully",
    data: { donation },
  });
});

/**
 * POST /api/v1/donations/:id/cancel (DONOR owner only, eligible statuses)
 */
export const cancelDonation = asyncHandler(async (req, res) => {
  const donation = await donationService.cancelDonation(
    req.user,
    req.validated.params.id
  );

  return sendSuccess(res, {
    statusCode: 200,
    message: "Donation cancelled successfully",
    data: { donation },
  });
});

/**
 * POST /api/v1/donations/:id/requests (NGO only)
 */
export const requestDonation = asyncHandler(async (req, res) => {
  const donationRequest = await donationService.createDonationRequest(
    req.user,
    req.validated.params.id,
    req.validated.body
  );

  return sendSuccess(res, {
    statusCode: 201,
    message: "Donation request submitted successfully",
    data: { request: donationRequest },
  });
});

/**
 * PATCH /api/v1/donations/:id/requests/:requestId/respond (DONOR owner only)
 */
export const respondToRequest = asyncHandler(async (req, res) => {
  const donation = await donationService.respondToDonationRequest(
    req.user,
    req.validated.params.id,
    req.validated.params.requestId,
    req.validated.body
  );

  const verb = req.validated.body.action === "ACCEPT" ? "accepted" : "rejected";

  return sendSuccess(res, {
    statusCode: 200,
    message: `Donation request ${verb} successfully`,
    data: { donation },
  });
});

/**
 * POST /api/v1/donations/:id/report
 */
export const submitDonationReport = asyncHandler(async (req, res) => {
  const report = await donationService.reportDonation(
    req.user,
    req.validated.params.id,
    req.validated.body
  );

  return sendSuccess(res, {
    statusCode: 201,
    message: "Donation safety or compliance report submitted for admin review",
    data: { report },
  });
});
