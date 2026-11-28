import { prisma } from "../config/database.js";
import { AppError } from "../utils/AppError.js";
import { signAccessToken, verifyAccessToken } from "../utils/jwt.js";
import { comparePassword, hashPassword } from "../utils/password.js";
import { serializeUser } from "../utils/userSerializer.js";

/**
 * Register a new DONOR, NGO, or VOLUNTEER user and their role profile.
 */
export async function registerUser(input, db = prisma) {
  if (input.role === "ADMIN") {
    throw AppError.forbidden(
      "Administrator accounts cannot be created via public signup"
    );
  }

  const normalizedEmail = input.email.trim().toLowerCase();
  const existing = await db.user.findUnique({
    where: { email: normalizedEmail },
    select: { id: true },
  });

  if (existing) {
    throw AppError.conflict("An account with this email already exists");
  }

  const passwordHash = await hashPassword(input.password);

  const createdUser = await db.$transaction(async (tx) => {
    if (input.role === "DONOR") {
      return tx.user.create({
        data: {
          fullName: input.fullName,
          email: normalizedEmail,
          phone: input.phone,
          passwordHash,
          role: "DONOR",
          donorProfile: {
            create: {
              organizationName: input.organizationName,
              donorType: input.donorType || "Food Donor",
              address: input.address,
              neighborhood: input.neighborhood ?? null,
              city: input.city ?? null,
              latitude: input.latitude ?? null,
              longitude: input.longitude ?? null,
              fssaiOrLicenseId: input.fssaiOrLicenseId ?? null,
            },
          },
        },
        include: { donorProfile: true },
      });
    }

    if (input.role === "NGO") {
      return tx.user.create({
        data: {
          fullName: input.contactPerson,
          email: normalizedEmail,
          phone: input.phone,
          passwordHash,
          role: "NGO",
          ngoProfile: {
            create: {
              organizationName: input.organizationName,
              contactPerson: input.contactPerson,
              registrationNumber: input.registrationNumber ?? null,
              verificationStatus: "PENDING",
              dailyMealCapacity: input.dailyMealCapacity ?? null,
              hasColdStorage: input.hasColdStorage ?? false,
              preferredCategories: input.preferredCategories ?? [],
              currentFoodRequirement: input.currentFoodRequirement ?? null,
              requiredQuantity: input.requiredQuantity ?? null,
              address: input.address,
              serviceArea: input.serviceArea,
              neighborhood: input.neighborhood ?? null,
              city: input.city ?? null,
              latitude: input.latitude ?? null,
              longitude: input.longitude ?? null,
            },
          },
        },
        include: { ngoProfile: true },
      });
    }

    return tx.user.create({
      data: {
        fullName: input.fullName,
        email: normalizedEmail,
        phone: input.phone,
        passwordHash,
        role: "VOLUNTEER",
        volunteerProfile: {
          create: {
            address: input.address ?? null,
            serviceArea: input.serviceArea || input.address,
            serviceNeighborhood: input.serviceNeighborhood ?? null,
            city: input.city ?? null,
            vehicleType: input.vehicleType ?? null,
            isAvailable: input.isAvailable ?? true,
            currentLatitude: input.currentLatitude ?? null,
            currentLongitude: input.currentLongitude ?? null,
          },
        },
      },
      include: { volunteerProfile: true },
    });
  });

  const { token } = signAccessToken(createdUser);

  return {
    user: serializeUser(createdUser),
    token,
  };
}

/**
 * Authenticate an existing user by email and password.
 */
export async function loginUser({ email, password }, db = prisma) {
  const normalizedEmail = email.trim().toLowerCase();

  const user = await db.user.findUnique({
    where: { email: normalizedEmail },
    include: {
      donorProfile: true,
      ngoProfile: true,
      volunteerProfile: true,
    },
  });

  const passwordValid = user
    ? await comparePassword(password, user.passwordHash)
    : false;

  if (!user || !passwordValid) {
    throw AppError.unauthorized("Invalid email or password");
  }

  if (!user.isActive || user.accountStatus !== "ACTIVE") {
    throw new AppError(
      `Account is ${user.accountStatus.toLowerCase()}. Please contact an administrator.`,
      403,
      "ACCOUNT_INACTIVE"
    );
  }

  const updatedUser = await db.user.update({
    where: { id: user.id },
    data: { lastLoginAt: new Date() },
    include: {
      donorProfile: true,
      ngoProfile: true,
      volunteerProfile: true,
    },
  });

  const { token } = signAccessToken(updatedUser);

  return {
    user: serializeUser(updatedUser),
    token,
  };
}

/**
 * Revoke the caller's current JWT identifier (jti) so it cannot be reused
 * after logout even before natural token expiration.
 */
export async function revokeTokenIfPresent(rawToken, db = prisma) {
  if (!rawToken) {
    return;
  }

  try {
    const payload = verifyAccessToken(rawToken);
    if (!payload?.jti || !payload?.sub || !payload?.exp) {
      return;
    }

    await db.revokedToken.upsert({
      where: { jti: payload.jti },
      update: {},
      create: {
        jti: payload.jti,
        userId: payload.sub,
        expiresAt: new Date(payload.exp * 1000),
      },
    });
  } catch {
    // Expired or malformed tokens during logout still allow clearing the cookie cleanly.
  }
}
