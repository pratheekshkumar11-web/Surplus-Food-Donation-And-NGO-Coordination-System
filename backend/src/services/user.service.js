import { prisma } from "../config/database.js";
import { AppError } from "../utils/AppError.js";
import { serializeUser } from "../utils/userSerializer.js";
import {
  safeRecalculateForDonation,
  safeRecalculateForNgo,
} from "./matching.service.js";

const PROFILE_INCLUDES = {
  donorProfile: true,
  ngoProfile: true,
  volunteerProfile: true,
};

/**
 * Retrieve a single sanitized user profile by ID.
 */
export async function getUserProfileById(userId, db = prisma) {
  const user = await db.user.findUnique({
    where: { id: userId },
    include: PROFILE_INCLUDES,
  });

  if (!user) {
    throw AppError.notFound("User account not found");
  }

  return serializeUser(user);
}

/**
 * Update the authenticated user's profile and matching role-specific details.
 */
export async function updateOwnProfile(user, input, db = prisma) {
  if (input.donorProfile && user.role !== "DONOR") {
    throw AppError.badRequest(
      "Only DONOR accounts can update donorProfile fields"
    );
  }
  if (input.ngoProfile && user.role !== "NGO") {
    throw AppError.badRequest(
      "Only NGO accounts can update ngoProfile fields"
    );
  }
  if (input.volunteerProfile && user.role !== "VOLUNTEER") {
    throw AppError.badRequest(
      "Only VOLUNTEER accounts can update volunteerProfile fields"
    );
  }

  const updateData = {};
  if (input.fullName !== undefined) {
    updateData.fullName = input.fullName;
  }
  if (input.phone !== undefined) {
    updateData.phone = input.phone;
  }

  if (user.role === "DONOR" && input.donorProfile) {
    updateData.donorProfile = {
      update: input.donorProfile,
    };
  }

  if (user.role === "NGO" && input.ngoProfile) {
    updateData.ngoProfile = {
      update: input.ngoProfile,
    };
  }

  if (user.role === "VOLUNTEER" && input.volunteerProfile) {
    updateData.volunteerProfile = {
      update: input.volunteerProfile,
    };
  }

  const updated = await db.user.update({
    where: { id: user.id },
    data: updateData,
    include: PROFILE_INCLUDES,
  });

  if (updated.ngoProfile?.id) {
    await safeRecalculateForNgo(updated.ngoProfile.id, db);
  }
  if (updated.donorProfile?.id && db.donation?.findMany) {
    const donorDonations = await db.donation.findMany({
      where: {
        donorProfileId: updated.donorProfile.id,
        status: { in: ["AVAILABLE", "REQUESTED"] },
      },
      select: { id: true },
    });
    for (const d of donorDonations) {
      await safeRecalculateForDonation(d.id, db);
    }
  }

  return serializeUser(updated);
}

/**
 * Deactivate the authenticated user's own account and invalidate active sessions.
 */
export async function deactivateOwnAccount(user, authMeta, db = prisma) {
  const updated = await db.$transaction(async (tx) => {
    if (authMeta?.jti && authMeta?.exp) {
      await tx.revokedToken.upsert({
        where: { jti: authMeta.jti },
        update: {},
        create: {
          jti: authMeta.jti,
          userId: user.id,
          expiresAt: new Date(authMeta.exp * 1000),
        },
      });
    }

    return tx.user.update({
      where: { id: user.id },
      data: {
        isActive: false,
        accountStatus: "INACTIVE",
        tokenVersion: { increment: 1 },
      },
      include: PROFILE_INCLUDES,
    });
  });

  if (updated.ngoProfile?.id) {
    await safeRecalculateForNgo(updated.ngoProfile.id, db);
  }

  return serializeUser(updated);
}

/**
 * List all accounts for administrative governance.
 */
export async function listUsersForAdmin(db = prisma) {
  const users = await db.user.findMany({
    orderBy: { createdAt: "desc" },
    include: PROFILE_INCLUDES,
  });

  return users.map(serializeUser);
}

/**
 * Update a user's accountStatus (ACTIVE | INACTIVE | SUSPENDED) by an ADMIN.
 */
export async function updateUserStatusByAdmin(
  adminUser,
  targetUserId,
  accountStatus,
  db = prisma
) {
  if (adminUser.id === targetUserId && accountStatus !== "ACTIVE") {
    throw AppError.badRequest(
      "Administrators cannot deactivate or suspend their own active account"
    );
  }

  const existing = await db.user.findUnique({
    where: { id: targetUserId },
    select: { id: true },
  });
  if (!existing) {
    throw AppError.notFound("Target user account not found");
  }

  const isActive = accountStatus === "ACTIVE";

  const updated = await db.user.update({
    where: { id: targetUserId },
    data: {
      accountStatus,
      isActive,
      ...(isActive ? {} : { tokenVersion: { increment: 1 } }),
    },
    include: PROFILE_INCLUDES,
  });

  if (updated.ngoProfile?.id) {
    await safeRecalculateForNgo(updated.ngoProfile.id, db);
  }

  return serializeUser(updated);
}

/**
 * Update an NGO's verification status (PENDING | VERIFIED | REJECTED) by an ADMIN.
 */
export async function updateNgoVerificationByAdmin(
  ngoProfileId,
  verificationStatus,
  db = prisma
) {
  const existing = await db.nGOProfile.findUnique({
    where: { id: ngoProfileId },
    select: { id: true },
  });

  if (!existing) {
    throw AppError.notFound("NGO profile not found");
  }

  const updatedProfile = await db.nGOProfile.update({
    where: { id: ngoProfileId },
    data: {
      verificationStatus,
      verifiedAt: verificationStatus === "VERIFIED" ? new Date() : null,
    },
    include: {
      user: {
        include: PROFILE_INCLUDES,
      },
    },
  });

  await safeRecalculateForNgo(ngoProfileId, db);

  return serializeUser(updatedProfile.user);
}
