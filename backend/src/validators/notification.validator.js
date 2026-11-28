import { z } from "zod";

const optionalPositiveInt = (fallback, max = 100) =>
  z.preprocess(
    (v) => (v === "" || v === null || v === undefined ? fallback : Number(v)),
    z.number().int().min(1).max(max)
  );

const optionalBoolean = z.preprocess((v) => {
  if (v === "true" || v === true) return true;
  if (v === "false" || v === false) return false;
  return undefined;
}, z.boolean().optional());

export const notificationIdParamSchema = z.object({
  id: z.string().uuid("Notification ID must be a valid UUID"),
});

export const listNotificationsQuerySchema = z.object({
  page: optionalPositiveInt(1, 500),
  limit: optionalPositiveInt(20, 100),
  unreadOnly: optionalBoolean,
  type: z
    .enum([
      "ALL",
      "DONATION_MATCH",
      "REQUEST_UPDATE",
      "DELIVERY_STATUS",
      "VERIFICATION_UPDATE",
      "EXPIRY_ALERT",
      "SYSTEM",
    ])
    .optional(),
});

export const updateNotificationPreferencesSchema = z
  .object({
    requestUpdates: z.boolean().optional(),
    deliveryUpdates: z.boolean().optional(),
    expiryAlerts: z.boolean().optional(),
    verificationUpdates: z.boolean().optional(),
    realtimeSocket: z.boolean().optional(),
  })
  .strict();
