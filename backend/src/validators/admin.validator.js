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

export const adminUsersQuerySchema = z.object({
  page: optionalPositiveInt(1, 1000),
  limit: optionalPositiveInt(10, 100),
  role: z.enum(["ALL", "DONOR", "NGO", "VOLUNTEER", "ADMIN"]).optional(),
  accountStatus: z.enum(["ALL", "ACTIVE", "INACTIVE", "SUSPENDED"]).optional(),
  search: z.string().trim().max(120).optional(),
});

export const adminUpdateUserStatusSchema = z.object({
  accountStatus: z.enum(["ACTIVE", "INACTIVE", "SUSPENDED"]),
  reason: z.string().trim().max(400).optional(),
});

export const adminVerificationsQuerySchema = z.object({
  page: optionalPositiveInt(1, 1000),
  limit: optionalPositiveInt(10, 100),
  targetType: z.enum(["ALL", "NGO", "DONOR"]).optional(),
  verificationStatus: z
    .enum(["ALL", "PENDING", "VERIFIED", "REJECTED"])
    .optional(),
  search: z.string().trim().max(120).optional(),
});

export const adminVerifyDecisionSchema = z.object({
  verificationStatus: z.enum(["PENDING", "VERIFIED", "REJECTED"]),
  notes: z.string().trim().max(500).optional(),
});

export const adminVerificationHistoryQuerySchema = z.object({
  page: optionalPositiveInt(1, 1000),
  limit: optionalPositiveInt(10, 100),
  targetType: z.enum(["ALL", "NGO", "DONOR"]).optional(),
  status: z.enum(["ALL", "PENDING", "VERIFIED", "REJECTED"]).optional(),
  search: z.string().trim().max(120).optional(),
});

export const adminDonationsQuerySchema = z.object({
  page: optionalPositiveInt(1, 1000),
  limit: optionalPositiveInt(10, 100),
  status: z
    .enum([
      "ALL",
      "AVAILABLE",
      "REQUESTED",
      "ACCEPTED",
      "ASSIGNED",
      "PICKED_UP",
      "IN_TRANSIT",
      "DELIVERED",
      "CANCELLED",
      "EXPIRED",
    ])
    .optional(),
  category: z
    .enum([
      "ALL",
      "COOKED_MEALS",
      "BAKERY_PRODUCE",
      "PACKAGED_STAPLES",
      "DAIRY_BEVERAGES",
      "OTHER",
    ])
    .optional(),
  reportedOnly: optionalBoolean,
  search: z.string().trim().max(120).optional(),
});

export const adminDeliveriesQuerySchema = z.object({
  page: optionalPositiveInt(1, 1000),
  limit: optionalPositiveInt(10, 100),
  status: z
    .enum([
      "ALL",
      "ACCEPTED",
      "VOLUNTEER_ASSIGNED",
      "PICKUP_CONFIRMED",
      "IN_TRANSIT",
      "DELIVERY_CONFIRMED",
      "FAILED",
      "CANCELLED",
    ])
    .optional(),
  search: z.string().trim().max(120).optional(),
});

export const adminReportsQuerySchema = z.object({
  page: optionalPositiveInt(1, 1000),
  limit: optionalPositiveInt(10, 100),
  status: z
    .enum(["ALL", "OPEN", "UNDER_REVIEW", "RESOLVED_VALID", "DISMISSED"])
    .optional(),
  reason: z
    .enum([
      "ALL",
      "FOOD_SAFETY_CONCERN",
      "MISLEADING_DESCRIPTION",
      "EXPIRED_OR_SPOILED",
      "SUSPECTED_FRAUD",
      "HYGIENE_ISSUE",
      "OTHER",
    ])
    .optional(),
  search: z.string().trim().max(120).optional(),
});

export const adminReviewReportSchema = z.object({
  status: z.enum(["UNDER_REVIEW", "RESOLVED_VALID", "DISMISSED"]),
  resolutionNotes: z
    .string()
    .trim()
    .min(3, "Resolution notes are required for admin review audit logs")
    .max(600),
  cancelDonation: z.boolean().optional().default(false),
});

export const adminAuditLogsQuerySchema = z.object({
  page: optionalPositiveInt(1, 1000),
  limit: optionalPositiveInt(15, 100),
  action: z.string().trim().max(80).optional(),
  entityType: z.string().trim().max(80).optional(),
  search: z.string().trim().max(120).optional(),
});

export const userIdParamSchema = z.object({
  id: z.string().uuid("User ID must be a valid UUID"),
});

export const ngoProfileIdParamSchema = z.object({
  ngoProfileId: z.string().uuid("NGO profile ID must be a valid UUID"),
});

export const donorProfileIdParamSchema = z.object({
  donorProfileId: z.string().uuid("Donor profile ID must be a valid UUID"),
});

export const reportIdParamSchema = z.object({
  reportId: z.string().uuid("Report ID must be a valid UUID"),
});
