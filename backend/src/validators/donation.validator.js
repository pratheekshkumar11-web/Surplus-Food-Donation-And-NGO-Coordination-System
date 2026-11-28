import { z } from "zod";

const FOOD_CATEGORIES = [
  "COOKED_MEALS",
  "BAKERY_PRODUCE",
  "PACKAGED_STAPLES",
  "DAIRY_BEVERAGES",
  "OTHER",
];

const STORAGE_TYPES = [
  "HOT_INSULATED",
  "REFRIGERATED",
  "FROZEN",
  "AMBIENT",
];

const optionalNumber = (schema) =>
  z.preprocess(
    (v) => (v === "" || v === null || v === undefined ? undefined : Number(v)),
    schema.optional()
  );

const requiredPositiveNumber = (message) =>
  z.preprocess(
    (v) => (v === "" || v === null || v === undefined ? NaN : Number(v)),
    z
      .number({ error: message })
      .finite(message)
      .positive(message)
      .max(100000, "Quantity cannot exceed 100,000")
  );

const parseJsonObject = (value) => {
  if (typeof value === "string") {
    try {
      return JSON.parse(value);
    } catch {
      return value;
    }
  }
  return value;
};

const parseDietaryTags = (value) => {
  if (value === undefined || value === null || value === "") {
    return [];
  }
  if (Array.isArray(value)) {
    return value.map((v) => String(v).trim()).filter(Boolean);
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed.startsWith("[")) {
      try {
        const arr = JSON.parse(trimmed);
        if (Array.isArray(arr)) {
          return arr.map((v) => String(v).trim()).filter(Boolean);
        }
      } catch {
        // Fall back to comma-separated tags
      }
    }
    return trimmed
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
};

const safetyChecklistSchema = z.preprocess(
  parseJsonObject,
  z.object({
    hygienicallyPrepared: z.literal(true, {
      error: "Donor must confirm food was hygienically prepared and handled",
    }),
    sealedPackaging: z.literal(true, {
      error: "Donor must confirm food is stored in clean, sealed packaging",
    }),
    storedAtSafeTemp: z.literal(true, {
      error: "Donor must confirm food has been held at a safe temperature",
    }),
    withinSafeWindow: z.literal(true, {
      error: "Donor must confirm expiry deadline reflects safe consumption time",
    }),
    notes: z.string().trim().max(400).optional(),
  })
);

const dateField = (label) =>
  z.preprocess(
    (v) => (v instanceof Date ? v : new Date(v)),
    z.date({ error: `${label} must be a valid date/time` })
  );

function validateCoordinatePair(data, ctx) {
  const hasLat = data.latitude !== undefined;
  const hasLng = data.longitude !== undefined;
  if (hasLat !== hasLng) {
    ctx.addIssue({
      code: "custom",
      path: [hasLat ? "longitude" : "latitude"],
      message: "Provide both latitude and longitude together",
    });
  }
}

export const createDonationSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(3, "Food name or title must be at least 3 characters")
      .max(140, "Food name must not exceed 140 characters"),
    description: z.string().trim().max(1000).optional(),
    category: z.enum(FOOD_CATEGORIES, {
      error: `Category must be one of: ${FOOD_CATEGORIES.join(", ")}`,
    }),
    quantity: requiredPositiveNumber("Quantity must be greater than 0"),
    quantityUnit: z
      .string()
      .trim()
      .min(1, "Quantity unit is required")
      .max(30, "Quantity unit must not exceed 30 characters")
      .default("portions"),
    storageType: z.enum(STORAGE_TYPES, {
      error: `Storage requirement must be one of: ${STORAGE_TYPES.join(", ")}`,
    }),
    dietaryTags: z.preprocess(parseDietaryTags, z.array(z.string().max(40)).max(10)),
    allergens: z.string().trim().max(300).optional(),
    packagingNotes: z
      .string()
      .trim()
      .min(2, "Packaging information is required")
      .max(500, "Packaging information must not exceed 500 characters"),
    pickupInstructions: z.string().trim().max(500).optional(),
    pickupAddress: z
      .string()
      .trim()
      .min(4, "Pickup address is required")
      .max(300),
    neighborhood: z.string().trim().max(120).optional(),
    latitude: optionalNumber(z.number().min(-90).max(90)),
    longitude: optionalNumber(z.number().min(-180).max(180)),
    preparedAt: dateField("Preparation/availability time"),
    pickupWindowStart: dateField("Pickup window start").optional(),
    pickupWindowEnd: dateField("Pickup window end").optional(),
    expiresAt: dateField("Expiry/safe-consumption deadline"),
    safetyChecklist: safetyChecklistSchema,
  })
  .superRefine((data, ctx) => {
    validateCoordinatePair(data, ctx);

    const now = new Date();
    if (data.expiresAt <= now) {
      ctx.addIssue({
        code: "custom",
        path: ["expiresAt"],
        message: "Expiry deadline must be in the future",
      });
    }

    if (data.expiresAt <= data.preparedAt) {
      ctx.addIssue({
        code: "custom",
        path: ["expiresAt"],
        message: "Expiry deadline must be after preparation/availability time",
      });
    }

    const windowStart = data.pickupWindowStart ?? data.preparedAt;
    if (data.pickupWindowEnd && data.pickupWindowEnd < windowStart) {
      ctx.addIssue({
        code: "custom",
        path: ["pickupWindowEnd"],
        message: "Pickup window end must be after pickup window start",
      });
    }
    if (data.pickupWindowEnd && data.pickupWindowEnd > data.expiresAt) {
      ctx.addIssue({
        code: "custom",
        path: ["pickupWindowEnd"],
        message: "Pickup window end cannot exceed expiry deadline",
      });
    }
  });

export const updateDonationSchema = z
  .object({
    title: z.string().trim().min(3).max(140).optional(),
    description: z.string().trim().max(1000).optional(),
    category: z.enum(FOOD_CATEGORIES).optional(),
    quantity: optionalNumber(z.number().finite().positive().max(100000)),
    quantityUnit: z.string().trim().min(1).max(30).optional(),
    storageType: z.enum(STORAGE_TYPES).optional(),
    dietaryTags: z
      .preprocess(
        (v) => (v === undefined ? undefined : parseDietaryTags(v)),
        z.array(z.string().max(40)).max(10).optional()
      ),
    allergens: z.string().trim().max(300).optional(),
    packagingNotes: z.string().trim().min(2).max(500).optional(),
    pickupInstructions: z.string().trim().max(500).optional(),
    pickupAddress: z.string().trim().min(4).max(300).optional(),
    neighborhood: z.string().trim().max(120).optional(),
    latitude: optionalNumber(z.number().min(-90).max(90)),
    longitude: optionalNumber(z.number().min(-180).max(180)),
    preparedAt: dateField("Preparation/availability time").optional(),
    pickupWindowStart: dateField("Pickup window start").optional(),
    pickupWindowEnd: dateField("Pickup window end").optional(),
    expiresAt: dateField("Expiry/safe-consumption deadline").optional(),
    safetyChecklist: safetyChecklistSchema.optional(),
  })
  .superRefine((data, ctx) => {
    validateCoordinatePair(data, ctx);

    const now = new Date();
    if (data.expiresAt && data.expiresAt <= now) {
      ctx.addIssue({
        code: "custom",
        path: ["expiresAt"],
        message: "Updated expiry deadline must be in the future",
      });
    }

    if (data.preparedAt && data.expiresAt && data.expiresAt <= data.preparedAt) {
      ctx.addIssue({
        code: "custom",
        path: ["expiresAt"],
        message: "Expiry deadline must be after preparation/availability time",
      });
    }
  });

export const browseDonationsQuerySchema = z.object({
  category: z.enum(FOOD_CATEGORIES).optional(),
  minQuantity: optionalNumber(z.number().positive()),
  maxQuantity: optionalNumber(z.number().positive()),
  location: z.string().trim().max(120).optional(),
  urgency: z.enum(["ALL", "URGENT", "TODAY", "STANDARD"]).optional(),
  status: z.enum(["AVAILABLE", "REQUESTED"]).optional(),
  search: z.string().trim().max(120).optional(),
  lat: optionalNumber(z.number().min(-90).max(90)),
  lng: optionalNumber(z.number().min(-180).max(180)),
  radiusKm: optionalNumber(z.number().positive().max(500)),
});

export const donorHistoryQuerySchema = z.object({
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
});

export const donationIdParamSchema = z.object({
  id: z.string().uuid("Donation ID must be a valid UUID"),
});

export const donationAndRequestParamSchema = z.object({
  id: z.string().uuid("Donation ID must be a valid UUID"),
  requestId: z.string().uuid("Request ID must be a valid UUID"),
});

export const createDonationRequestSchema = z.object({
  requestedQuantity: requiredPositiveNumber(
    "Requested quantity must be greater than 0"
  ),
  notes: z.string().trim().max(500).optional(),
});

export const respondToRequestSchema = z.object({
  action: z.enum(["ACCEPT", "REJECT"]),
  notes: z.string().trim().max(500).optional(),
});

export const createDonationReportSchema = z.object({
  reason: z.enum([
    "FOOD_SAFETY_CONCERN",
    "MISLEADING_DESCRIPTION",
    "EXPIRED_OR_SPOILED",
    "SUSPECTED_FRAUD",
    "HYGIENE_ISSUE",
    "OTHER",
  ]),
  details: z
    .string()
    .trim()
    .min(5, "Please describe the food safety or compliance concern (min 5 chars)")
    .max(800, "Report details cannot exceed 800 characters"),
});
