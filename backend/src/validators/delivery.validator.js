import { z } from "zod";

export const deliveryIdParamSchema = z.object({
  id: z.string().uuid("Delivery ID must be a valid UUID"),
});

export const requestVolunteerSchema = z.object({
  donationId: z.string().uuid("Donation ID must be a valid UUID"),
  deliveryNotes: z.string().trim().max(400).optional(),
});

export const deliveryQueueQuerySchema = z.object({
  category: z
    .enum([
      "COOKED_MEALS",
      "BAKERY_PRODUCE",
      "PACKAGED_STAPLES",
      "DAIRY_BEVERAGES",
      "OTHER",
      "ALL",
    ])
    .optional(),
  urgency: z.enum(["ALL", "URGENT", "TODAY", "STANDARD"]).optional(),
  search: z.string().trim().max(120).optional(),
});

export const startLocationSharingSchema = z
  .object({
    consent: z.literal(true, {
      error:
        "Explicit volunteer location-sharing consent is required before broadcasting GPS coordinates",
    }),
    latitude: z.coerce.number().min(-90).max(90).optional(),
    longitude: z.coerce.number().min(-180).max(180).optional(),
  })
  .superRefine((data, ctx) => {
    const hasLat = data.latitude !== undefined;
    const hasLng = data.longitude !== undefined;
    if (hasLat !== hasLng) {
      ctx.addIssue({
        code: "custom",
        path: [hasLat ? "longitude" : "latitude"],
        message: "Both latitude and longitude must be provided together",
      });
    }
  });

export const locationUpdateSchema = z.object({
  latitude: z.coerce
    .number({ error: "Latitude is required" })
    .min(-90, "Latitude must be between -90 and 90")
    .max(90, "Latitude must be between -90 and 90"),
  longitude: z.coerce
    .number({ error: "Longitude is required" })
    .min(-180, "Longitude must be between -180 and 180")
    .max(180, "Longitude must be between -180 and 180"),
  heading: z.coerce.number().min(0).max(360).optional(),
  speedKmh: z.coerce.number().min(0).max(200).optional(),
  consent: z.boolean().optional(),
});

export const qrConfirmSchema = z.object({
  qrPayload: z.union([
    z.string().trim().min(1, "Scanned QR payload is required"),
    z.object({
      purpose: z.string().optional(),
      deliveryId: z.string().optional(),
      donationId: z.string().optional(),
      token: z.string().optional(),
    }),
  ]),
  notes: z.string().trim().max(400).optional(),
});
