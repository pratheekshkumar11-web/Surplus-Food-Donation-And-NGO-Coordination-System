import { Router } from "express";
import {
  acceptTask,
  beginTransit,
  confirmDelivery,
  confirmPickup,
  getDeliveryDetails,
  getDeliveryQueue,
  getMyDeliveries,
  publishLocation,
  refreshRoute,
  requestVolunteer,
  startSharing,
  stopSharing,
} from "../../controllers/delivery.controller.js";
import {
  authenticate,
  authorizeRoles,
} from "../../middleware/auth.middleware.js";
import { validateRequest } from "../../middleware/validate.middleware.js";
import {
  deliveryIdParamSchema,
  deliveryQueueQuerySchema,
  locationUpdateSchema,
  qrConfirmSchema,
  requestVolunteerSchema,
  startLocationSharingSchema,
} from "../../validators/delivery.validator.js";

const router = Router();

router.post(
  "/request-volunteer",
  authenticate,
  authorizeRoles("NGO"),
  validateRequest({ body: requestVolunteerSchema }),
  requestVolunteer
);

router.get(
  "/queue",
  authenticate,
  authorizeRoles("VOLUNTEER", "ADMIN"),
  validateRequest({ query: deliveryQueueQuerySchema }),
  getDeliveryQueue
);

router.get(
  "/my",
  authenticate,
  authorizeRoles("DONOR", "NGO", "VOLUNTEER", "ADMIN"),
  getMyDeliveries
);

router.get(
  "/:id",
  authenticate,
  authorizeRoles("DONOR", "NGO", "VOLUNTEER", "ADMIN"),
  validateRequest({ params: deliveryIdParamSchema }),
  getDeliveryDetails
);

router.post(
  "/:id/accept",
  authenticate,
  authorizeRoles("VOLUNTEER"),
  validateRequest({ params: deliveryIdParamSchema }),
  acceptTask
);

router.get(
  "/:id/route",
  authenticate,
  authorizeRoles("DONOR", "NGO", "VOLUNTEER", "ADMIN"),
  validateRequest({ params: deliveryIdParamSchema }),
  refreshRoute
);

router.post(
  "/:id/location/start",
  authenticate,
  authorizeRoles("VOLUNTEER"),
  validateRequest({
    params: deliveryIdParamSchema,
    body: startLocationSharingSchema,
  }),
  startSharing
);

router.post(
  "/:id/location",
  authenticate,
  authorizeRoles("VOLUNTEER"),
  validateRequest({
    params: deliveryIdParamSchema,
    body: locationUpdateSchema,
  }),
  publishLocation
);

router.post(
  "/:id/location/stop",
  authenticate,
  authorizeRoles("VOLUNTEER"),
  validateRequest({ params: deliveryIdParamSchema }),
  stopSharing
);

router.post(
  "/:id/confirm-pickup",
  authenticate,
  authorizeRoles("VOLUNTEER"),
  validateRequest({
    params: deliveryIdParamSchema,
    body: qrConfirmSchema,
  }),
  confirmPickup
);

router.post(
  "/:id/start-transit",
  authenticate,
  authorizeRoles("VOLUNTEER"),
  validateRequest({ params: deliveryIdParamSchema }),
  beginTransit
);

router.post(
  "/:id/confirm-delivery",
  authenticate,
  authorizeRoles("VOLUNTEER"),
  validateRequest({
    params: deliveryIdParamSchema,
    body: qrConfirmSchema,
  }),
  confirmDelivery
);

export default router;
