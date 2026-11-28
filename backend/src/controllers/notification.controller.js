import * as notificationService from "../services/notification.service.js";
import { sendSuccess } from "../utils/apiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";

/**
 * GET /api/v1/notifications
 */
export const listNotifications = asyncHandler(async (req, res) => {
  const result = await notificationService.listUserNotifications(
    req.user,
    req.validated.query
  );

  return sendSuccess(res, {
    statusCode: 200,
    message: "Notifications retrieved successfully",
    data: {
      notifications: result.notifications,
      unreadCount: result.unreadCount,
    },
    meta: { pagination: result.pagination },
  });
});

/**
 * GET /api/v1/notifications/unread-count
 */
export const getUnreadCount = asyncHandler(async (req, res) => {
  const result = await notificationService.getUnreadNotificationCount(req.user);

  return sendSuccess(res, {
    statusCode: 200,
    message: "Unread notification count retrieved",
    data: result,
  });
});

/**
 * PATCH /api/v1/notifications/:id/read
 */
export const markAsRead = asyncHandler(async (req, res) => {
  const result = await notificationService.markNotificationAsRead(
    req.user,
    req.validated.params.id
  );

  return sendSuccess(res, {
    statusCode: 200,
    message: "Notification marked as read",
    data: result,
  });
});

/**
 * POST /api/v1/notifications/read-all
 */
export const markAllAsRead = asyncHandler(async (req, res) => {
  const result = await notificationService.markAllNotificationsAsRead(req.user);

  return sendSuccess(res, {
    statusCode: 200,
    message: "All notifications marked as read",
    data: result,
  });
});

/**
 * GET /api/v1/notifications/preferences
 */
export const getPreferences = asyncHandler(async (req, res) => {
  const preferences = await notificationService.getNotificationPreferences(
    req.user
  );

  return sendSuccess(res, {
    statusCode: 200,
    message: "Notification preferences retrieved",
    data: { preferences },
  });
});

/**
 * PATCH /api/v1/notifications/preferences
 */
export const updatePreferences = asyncHandler(async (req, res) => {
  const preferences = await notificationService.updateNotificationPreferences(
    req.user,
    req.validated.body
  );

  return sendSuccess(res, {
    statusCode: 200,
    message: "Notification preferences saved",
    data: { preferences },
  });
});
