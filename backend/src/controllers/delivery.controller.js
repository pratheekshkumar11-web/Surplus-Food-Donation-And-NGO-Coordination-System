import * as deliveryService from "../services/delivery.service.js";
import { sendSuccess } from "../utils/apiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";

/**
 * POST /api/v1/deliveries/request-volunteer
 * Receiving NGO dispatches a volunteer pickup request for an ACCEPTED donation.
 */
export const requestVolunteer = asyncHandler(async (req, res) => {
  const delivery = await deliveryService.requestVolunteerForDonation(
    req.user,
    req.validated.body
  );

  return sendSuccess(res, {
    statusCode: 201,
    message: "Volunteer pickup request created",
    data: { delivery },
  });
});

/**
 * GET /api/v1/deliveries/queue
 * Volunteer / Admin views open unassigned delivery tasks.
 */
export const getDeliveryQueue = asyncHandler(async (req, res) => {
  const tasks = await deliveryService.listAvailableDeliveryTasks(
    req.user,
    req.validated.query
  );

  return sendSuccess(res, {
    statusCode: 200,
    message: "Open delivery queue retrieved",
    data: { tasks },
    meta: { count: tasks.length },
  });
});

/**
 * GET /api/v1/deliveries/my
 * Authenticated participant views their own deliveries.
 */
export const getMyDeliveries = asyncHandler(async (req, res) => {
  const deliveries = await deliveryService.listMyDeliveries(req.user);

  return sendSuccess(res, {
    statusCode: 200,
    message: "Deliveries retrieved successfully",
    data: { deliveries },
    meta: { count: deliveries.length },
  });
});

/**
 * GET /api/v1/deliveries/:id
 * Participant-scoped delivery details (status, route, consented location, role-scoped QR).
 */
export const getDeliveryDetails = asyncHandler(async (req, res) => {
  const delivery = await deliveryService.getDeliveryById(
    req.user,
    req.validated.params.id
  );

  return sendSuccess(res, {
    statusCode: 200,
    message: "Delivery details retrieved",
    data: { delivery },
  });
});

/**
 * POST /api/v1/deliveries/:id/accept
 * Volunteer accepts an open delivery task atomically.
 */
export const acceptTask = asyncHandler(async (req, res) => {
  const delivery = await deliveryService.acceptDeliveryTask(
    req.user,
    req.validated.params.id
  );

  return sendSuccess(res, {
    statusCode: 200,
    message: "Delivery task accepted",
    data: { delivery },
  });
});

/**
 * GET /api/v1/deliveries/:id/route
 * Refresh road route & ETA via configurable routing service (with fallback).
 */
export const refreshRoute = asyncHandler(async (req, res) => {
  const result = await deliveryService.getOrRefreshDeliveryRoute(
    req.user,
    req.validated.params.id
  );

  return sendSuccess(res, {
    statusCode: 200,
    message: result.route.fallbackUsed
      ? "Delivery route computed with fallback"
      : "Delivery route retrieved from routing service",
    data: result,
  });
});

/**
 * POST /api/v1/deliveries/:id/location/start
 */
export const startSharing = asyncHandler(async (req, res) => {
  const delivery = await deliveryService.startLocationSharing(
    req.user,
    req.validated.params.id,
    req.validated.body
  );

  return sendSuccess(res, {
    statusCode: 200,
    message: "Live location sharing enabled with consent",
    data: { delivery },
  });
});

/**
 * POST /api/v1/deliveries/:id/location
 */
export const publishLocation = asyncHandler(async (req, res) => {
  const delivery = await deliveryService.updateVolunteerLocation(
    req.user,
    req.validated.params.id,
    req.validated.body
  );

  return sendSuccess(res, {
    statusCode: 200,
    message: "Live location updated",
    data: { delivery },
  });
});

/**
 * POST /api/v1/deliveries/:id/location/stop
 */
export const stopSharing = asyncHandler(async (req, res) => {
  const delivery = await deliveryService.stopLocationSharing(
    req.user,
    req.validated.params.id
  );

  return sendSuccess(res, {
    statusCode: 200,
    message: "Live location sharing stopped",
    data: { delivery },
  });
});

/**
 * POST /api/v1/deliveries/:id/confirm-pickup
 */
export const confirmPickup = asyncHandler(async (req, res) => {
  const delivery = await deliveryService.confirmPickupWithQr(
    req.user,
    req.validated.params.id,
    req.validated.body
  );

  return sendSuccess(res, {
    statusCode: 200,
    message: "Pickup confirmed with single-use QR code",
    data: { delivery },
  });
});

/**
 * POST /api/v1/deliveries/:id/start-transit
 */
export const beginTransit = asyncHandler(async (req, res) => {
  const delivery = await deliveryService.startDeliveryTransit(
    req.user,
    req.validated.params.id
  );

  return sendSuccess(res, {
    statusCode: 200,
    message: "Delivery status updated to IN_TRANSIT",
    data: { delivery },
  });
});

/**
 * POST /api/v1/deliveries/:id/confirm-delivery
 */
export const confirmDelivery = asyncHandler(async (req, res) => {
  const delivery = await deliveryService.confirmDeliveryWithQr(
    req.user,
    req.validated.params.id,
    req.validated.body
  );

  return sendSuccess(res, {
    statusCode: 200,
    message: "Delivery confirmed with single-use QR code",
    data: { delivery },
  });
});
