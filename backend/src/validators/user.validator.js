import { z } from "zod";

const optionalNullablePositiveInt = z.preprocess(
  (v) => (v === "" || v === null ? null : v === undefined ? undefined : Number(v)),
  z.number().int().positive().nullable().optional()
);

const optionalNullablePositiveNumber = z.preprocess(
  (v) => (v === "" || v === null ? null : v === undefined ? undefined : Number(v)),
  z.number().positive().nullable().optional()
);

const optionalCoordinate = (min, max, label) =>
  z.preprocess(
    (v) => (v === "" || v === null ? null : v === undefined ? undefined : Number(v)),
    z
      .number()
      .min(min, `${label} must be >= ${min}`)
      .max(max, `${label} must be <= ${max}`)
      .nullable()
      .optional()
  );

export const updateProfileSchema = z
  .object({
    fullName: z.string().trim().min(2, "Full name must be at least 2 characters").optional(),
    phone: z
      .string()
      .trim()
      .min(7, "Phone number must be at least 7 characters")
      .max(25)
      .optional(),
    donorProfile: z
      .object({
        organizationName: z.string().trim().min(2).optional(),
        donorType: z.string().trim().min(2).optional(),
        address: z.string().trim().min(4).optional(),
        neighborhood: z.string().trim().optional(),
        city: z.string().trim().optional(),
        latitude: optionalCoordinate(-90, 90, "Latitude"),
        longitude: optionalCoordinate(-180, 180, "Longitude"),
        fssaiOrLicenseId: z.string().trim().optional(),
      })
      .strict()
      .optional(),
    ngoProfile: z
      .object({
        organizationName: z.string().trim().min(2).optional(),
        contactPerson: z.string().trim().min(2).optional(),
        registrationNumber: z.string().trim().min(3).optional(),
        dailyMealCapacity: optionalNullablePositiveInt,
        hasColdStorage: z.boolean().optional(),
        preferredCategories: z
          .array(
            z.enum([
              "COOKED_MEALS",
              "BAKERY_PRODUCE",
              "PACKAGED_STAPLES",
              "DAIRY_BEVERAGES",
              "OTHER",
            ])
          )
          .optional(),
        currentFoodRequirement: z.string().trim().max(300).nullable().optional(),
        requiredQuantity: optionalNullablePositiveNumber,
        address: z.string().trim().min(4).optional(),
        serviceArea: z.string().trim().min(2).optional(),
        neighborhood: z.string().trim().optional(),
        city: z.string().trim().optional(),
        latitude: optionalCoordinate(-90, 90, "Latitude"),
        longitude: optionalCoordinate(-180, 180, "Longitude"),
      })
      .strict()
      .optional(),
    volunteerProfile: z
      .object({
        vehicleType: z.string().trim().optional(),
        address: z.string().trim().optional(),
        serviceArea: z.string().trim().min(2).optional(),
        serviceNeighborhood: z.string().trim().optional(),
        city: z.string().trim().optional(),
        isAvailable: z.boolean().optional(),
        currentLatitude: optionalCoordinate(-90, 90, "Latitude"),
        currentLongitude: optionalCoordinate(-180, 180, "Longitude"),
      })
      .strict()
      .optional(),
  })
  .strict();

export const deactivateOwnAccountSchema = z.object({
  accountStatus: z.literal("INACTIVE"),
});

export const adminUpdateUserStatusSchema = z.object({
  accountStatus: z.enum(["ACTIVE", "INACTIVE", "SUSPENDED"]),
});

export const adminVerifyNgoSchema = z.object({
  verificationStatus: z.enum(["PENDING", "VERIFIED", "REJECTED"]),
});

export const userIdParamSchema = z.object({
  id: z.string().uuid("User ID must be a valid UUID"),
});

export const ngoProfileIdParamSchema = z.object({
  ngoProfileId: z.string().uuid("NGO profile ID must be a valid UUID"),
});
