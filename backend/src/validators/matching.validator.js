import { z } from "zod";

const optionalNumber = (schema) =>
  z.preprocess(
    (v) => (v === "" || v === null || v === undefined ? undefined : Number(v)),
    schema.optional()
  );

const optionalBoolean = z.preprocess((v) => {
  if (v === "true" || v === true) return true;
  if (v === "false" || v === false) return false;
  return undefined;
}, z.boolean().optional());

export const donationIdParamSchema = z.object({
  donationId: z.string().uuid("Donation ID must be a valid UUID"),
});

export const recommendationIdParamSchema = z.object({
  id: z.string().uuid("Recommendation ID must be a valid UUID"),
});

export const donorRecommendationsQuerySchema = z.object({
  minScore: optionalNumber(z.number().min(0).max(100)),
  maxDistanceKm: optionalNumber(z.number().positive().max(500)),
  verifiedOnly: optionalBoolean,
  includeIgnored: optionalBoolean,
  search: z.string().trim().max(120).optional(),
});

export const ngoRecommendationsQuerySchema = z.object({
  minScore: optionalNumber(z.number().min(0).max(100)),
  maxDistanceKm: optionalNumber(z.number().positive().max(500)),
  category: z
    .enum([
      "COOKED_MEALS",
      "BAKERY_PRODUCE",
      "PACKAGED_STAPLES",
      "DAIRY_BEVERAGES",
      "OTHER",
    ])
    .optional(),
  urgency: z.enum(["ALL", "URGENT", "TODAY", "STANDARD"]).optional(),
  includeIgnored: optionalBoolean,
  search: z.string().trim().max(120).optional(),
});

export const acceptRecommendationBodySchema = z.object({
  requestedQuantity: optionalNumber(z.number().positive().max(100000)),
  notes: z.string().trim().max(500).optional(),
});
