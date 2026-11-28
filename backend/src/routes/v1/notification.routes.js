import { Router } from "express";
import {
  getPreferences,
  getUnreadCount,
  listNotifications,
  markAllAsRead,
  markAsRead,
  updatePreferences,
} from "../../controllers/notification.controller.js";
import { authenticate } from "../../middleware/auth.middleware.js";
import { validateRequest } from "../../middleware/validate.middleware.js";
import {
  listNotificationsQuerySchema,
  notificationIdParamSchema,
  updateNotificationPreferencesSchema,
} from "../../validators/notification.validator.js";

const router = Router();

router.use(authenticate);

router.get(
  "/",
  validateRequest({ query: listNotificationsQuerySchema }),
  listNotifications
);

router.get("/unread-count", getUnreadCount);

router.get("/preferences", getPreferences);

router.patch(
  "/preferences",
  validateRequest({ body: updateNotificationPreferencesSchema }),
  updatePreferences
);

router.post("/read-all", markAllAsRead);

router.patch(
  "/:id/read",
  validateRequest({ params: notificationIdParamSchema }),
  markAsRead
);

export default router;
