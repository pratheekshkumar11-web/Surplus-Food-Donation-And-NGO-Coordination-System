import { z } from "zod";

const emailField = z
  .string()
  .trim()
  .toLowerCase()
  .email("Enter a valid email address");

const phoneField = z
  .string()
  .trim()
  .min(7, "Phone number must be at least 7 characters")
  .max(25, "Phone number must not exceed 25 characters");

const passwordField = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(100, "Password must not exceed 100 characters");

const optionalLatitude = z.preprocess(
  (v) => (v === "" || v === null || v === undefined ? undefined : Number(v)),
  z.number().min(-90, "Latitude must be >= -90").max(90, "Latitude must be <= 90").optional()
);

const optionalLongitude = z.preprocess(
  (v) => (v === "" || v === null || v === undefined ? undefined : Number(v)),
  z.number().min(-180, "Longitude must be >= -180").max(180, "Longitude must be <= 180").optional()
);

const donorRegisterSchema = z
  .object({
    role: z.literal("DONOR"),
    fullName: z.string().trim().min(2, "Full name is required"),
    email: emailField,
    phone: phoneField,
    password: passwordField,
    organizationName: z
      .string()
      .trim()
      .min(2, "Organization or business name is required"),
    donorType: z.string().trim().min(2).optional(),
    address: z.string().trim().min(4, "Address is required"),
    neighborhood: z.string().trim().optional(),
    city: z.string().trim().optional(),
    latitude: optionalLatitude,
    longitude: optionalLongitude,
    fssaiOrLicenseId: z.string().trim().optional(),
  })
  .superRefine((data, ctx) => {
    const hasLat = data.latitude !== undefined;
    const hasLng = data.longitude !== undefined;
    if (hasLat !== hasLng) {
      ctx.addIssue({
        code: "custom",
        path: [hasLat ? "longitude" : "latitude"],
        message: "Provide both latitude and longitude together",
      });
    }
  });

const ngoRegisterSchema = z
  .object({
    role: z.literal("NGO"),
    organizationName: z.string().trim().min(2, "Organization name is required"),
    contactPerson: z.string().trim().min(2, "Contact person name is required"),
    email: emailField,
    phone: phoneField,
    password: passwordField,
    address: z.string().trim().min(4, "Address is required"),
    serviceArea: z.string().trim().min(2, "Service area is required"),
    registrationNumber: z.string().trim().min(3).optional(),
    dailyMealCapacity: z.preprocess(
      (v) => (v === "" || v === null || v === undefined ? undefined : Number(v)),
      z.number().int().positive("Daily meal capacity must be a positive integer").optional()
    ),
    hasColdStorage: z.boolean().optional().default(false),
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
      .optional()
      .default([]),
    currentFoodRequirement: z.string().trim().max(300).optional(),
    requiredQuantity: z.preprocess(
      (v) => (v === "" || v === null || v === undefined ? undefined : Number(v)),
      z.number().positive("Required quantity must be positive").optional()
    ),
    neighborhood: z.string().trim().optional(),
    city: z.string().trim().optional(),
    latitude: optionalLatitude,
    longitude: optionalLongitude,
  })
  .superRefine((data, ctx) => {
    const hasLat = data.latitude !== undefined;
    const hasLng = data.longitude !== undefined;
    if (hasLat !== hasLng) {
      ctx.addIssue({
        code: "custom",
        path: [hasLat ? "longitude" : "latitude"],
        message: "Provide both latitude and longitude together",
      });
    }
  });

const volunteerRegisterSchema = z
  .object({
    role: z.literal("VOLUNTEER"),
    fullName: z.string().trim().min(2, "Full name is required"),
    email: emailField,
    phone: phoneField,
    password: passwordField,
    address: z.string().trim().optional(),
    serviceArea: z.string().trim().optional(),
    serviceNeighborhood: z.string().trim().optional(),
    city: z.string().trim().optional(),
    vehicleType: z.string().trim().optional(),
    isAvailable: z.boolean().optional().default(true),
    currentLatitude: optionalLatitude,
    currentLongitude: optionalLongitude,
  })
  .superRefine((data, ctx) => {
    const hasAddress = Boolean(data.address && data.address.length >= 2);
    const hasServiceArea = Boolean(
      data.serviceArea && data.serviceArea.length >= 2
    );
    if (!hasAddress && !hasServiceArea) {
      ctx.addIssue({
        code: "custom",
        path: ["serviceArea"],
        message: "Provide either an address or a service area",
      });
    }
  });

export const registerSchema = z.discriminatedUnion(
  "role",
  [donorRegisterSchema, ngoRegisterSchema, volunteerRegisterSchema],
  {
    error: "Public registration supports only DONOR, NGO, or VOLUNTEER roles",
  }
);

export const loginSchema = z.object({
  email: emailField,
  password: z.string().min(1, "Password is required"),
});
