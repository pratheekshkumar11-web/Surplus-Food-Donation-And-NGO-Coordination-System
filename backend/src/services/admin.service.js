import { prisma } from "../config/database.js";
import { expireOverdueDonations } from "../jobs/expiry.job.js";
import { emitDeliveryEvent } from "../realtime/socket.js";
import { AppError } from "../utils/AppError.js";
import { serializeDonation } from "../utils/donationSerializer.js";
import { safeRecalculateForDonation, safeRecalculateForNgo } from "./matching.service.js";
import {
  broadcastPersistedNotifications,
  createNotificationsInTx,
} from "./notification.service.js";

function assertAdminActor(adminUser) {
  if (!adminUser || adminUser.role !== "ADMIN") {
    throw AppError.forbidden(
      "Administrator privileges are required to perform this action"
    );
  }
}

function buildPaginationMeta(total, page, limit) {
  const totalPages = Math.max(1, Math.ceil(total / limit));
  return {
    total,
    page,
    limit,
    totalPages,
    hasNextPage: page < totalPages,
    hasPrevPage: page > 1,
  };
}

function paginateArray(items, page = 1, limit = 10) {
  const total = items.length;
  const start = (page - 1) * limit;
  return {
    items: items.slice(start, start + limit),
    pagination: buildPaginationMeta(total, page, limit),
  };
}

function maskEmail(email) {
  if (!email || typeof email !== "string" || !email.includes("@")) {
    return null;
  }
  const [local, domain] = email.split("@");
  const visible = local.slice(0, 2);
  return `${visible}${"*".repeat(Math.max(2, local.length - 2))}@${domain}`;
}

/**
 * Governance-focused user DTO preserving user privacy by omitting password hashes,
 * tokenVersion, personal phone numbers, residential volunteer addresses, and live GPS.
 */
export function serializeAdminUser(user) {
  if (!user) return null;

  return {
    id: user.id,
    fullName: user.fullName,
    emailMasked: maskEmail(user.email),
    role: user.role,
    accountStatus: user.accountStatus,
    isActive: user.isActive,
    lastLoginAt: user.lastLoginAt ?? null,
    createdAt: user.createdAt,
    donorProfile: user.donorProfile
      ? {
          id: user.donorProfile.id,
          organizationName: user.donorProfile.organizationName,
          donorType: user.donorProfile.donorType,
          city: user.donorProfile.city ?? null,
          fssaiOrLicenseId: user.donorProfile.fssaiOrLicenseId ?? null,
          verificationStatus: user.donorProfile.verificationStatus ?? "PENDING",
          verifiedAt: user.donorProfile.verifiedAt ?? null,
          verificationNotes: user.donorProfile.verificationNotes ?? null,
        }
      : null,
    ngoProfile: user.ngoProfile
      ? {
          id: user.ngoProfile.id,
          organizationName: user.ngoProfile.organizationName,
          contactPerson: user.ngoProfile.contactPerson,
          registrationNumber: user.ngoProfile.registrationNumber ?? null,
          serviceArea: user.ngoProfile.serviceArea,
          dailyMealCapacity: user.ngoProfile.dailyMealCapacity ?? null,
          hasColdStorage: user.ngoProfile.hasColdStorage,
          verificationStatus: user.ngoProfile.verificationStatus,
          verifiedAt: user.ngoProfile.verifiedAt ?? null,
          verificationNotes: user.ngoProfile.verificationNotes ?? null,
        }
      : null,
    volunteerProfile: user.volunteerProfile
      ? {
          id: user.volunteerProfile.id,
          vehicleType: user.volunteerProfile.vehicleType ?? null,
          serviceArea: user.volunteerProfile.serviceArea,
          isAvailable: user.volunteerProfile.isAvailable,
        }
      : null,
  };
}

/**
 * Sanitized delivery oversight DTO for admins: excludes QR hashes/ciphertexts
 * and unnecessary live volunteer GPS coordinates.
 */
export function serializeAdminDelivery(delivery) {
  return {
    id: delivery.id,
    donationId: delivery.donationId,
    status: delivery.status,
    isSharingLocation: Boolean(delivery.isSharingLocation),
    estimatedDistanceKm: delivery.estimatedDistanceKm ?? null,
    estimatedArrivalAt: delivery.estimatedArrivalAt ?? null,
    volunteerRequestedAt: delivery.volunteerRequestedAt,
    assignedAt: delivery.assignedAt ?? null,
    pickedUpAt: delivery.pickedUpAt ?? null,
    inTransitAt: delivery.inTransitAt ?? null,
    deliveredAt: delivery.deliveredAt ?? null,
    cancelledAt: delivery.cancelledAt ?? null,
    donationTitle: delivery.donation?.title ?? "Surplus Donation",
    donationStatus: delivery.donation?.status ?? null,
    donorOrganization:
      delivery.donation?.donorProfile?.organizationName ?? "Donor",
    ngoOrganization:
      delivery.donationRequest?.ngoProfile?.organizationName ?? "NGO",
    volunteerName: delivery.volunteerProfile?.user?.fullName ?? null,
    volunteerVehicle: delivery.volunteerProfile?.vehicleType ?? null,
  };
}

export function serializeVerificationHistoryEntry(entry) {
  return {
    id: entry.id,
    targetType: entry.targetType,
    ngoProfileId: entry.ngoProfileId ?? null,
    donorProfileId: entry.donorProfileId ?? null,
    organizationName:
      entry.ngoProfile?.organizationName ??
      entry.donorProfile?.organizationName ??
      "Organization",
    previousStatus: entry.previousStatus,
    newStatus: entry.newStatus,
    notes: entry.notes ?? null,
    reviewedBy: entry.reviewedBy
      ? {
          id: entry.reviewedBy.id,
          fullName: entry.reviewedBy.fullName,
          role: entry.reviewedBy.role,
        }
      : null,
    createdAt: entry.createdAt,
  };
}

export function serializeDonationReport(report) {
  return {
    id: report.id,
    donationId: report.donationId,
    reason: report.reason,
    details: report.details,
    status: report.status,
    resolutionNotes: report.resolutionNotes ?? null,
    reviewedAt: report.reviewedAt ?? null,
    createdAt: report.createdAt,
    donation: report.donation
      ? {
          id: report.donation.id,
          title: report.donation.title,
          status: report.donation.status,
          expiresAt: report.donation.expiresAt,
          donorOrganization:
            report.donation.donorProfile?.organizationName ?? null,
        }
      : null,
    reporter: report.reporter
      ? {
          id: report.reporter.id,
          fullName: report.reporter.fullName,
          role: report.reporter.role,
        }
      : null,
    reviewedBy: report.reviewedBy
      ? {
          id: report.reviewedBy.id,
          fullName: report.reviewedBy.fullName,
          role: report.reviewedBy.role,
        }
      : null,
  };
}

async function recordAuditLog(tx, { actorUserId, action, entityType, entityId, summary, metadata, ipAddress }) {
  if (!tx.auditLog?.create) return null;
  return tx.auditLog.create({
    data: {
      actorUserId,
      action,
      entityType,
      entityId,
      summary,
      metadata: metadata ?? null,
      ipAddress: ipAddress ?? null,
    },
  });
}

/**
 * 1. Aggregate Admin Dashboard Metrics
 */
export async function getAdminDashboardMetrics(adminUser, db = prisma) {
  assertAdminActor(adminUser);

  try {
    await expireOverdueDonations(db);
  } catch {
    // Allow summary read even if sweep fails in partial test double
  }

  const [
    totalUsers,
    totalDonors,
    totalNgos,
    totalVolunteers,
    availableDonations,
    completedDonations,
    cancelledDonations,
    expiredDonations,
    activeDeliveries,
    pendingNgoVerifications,
    pendingDonorVerifications,
    openReportedDonations,
  ] = await Promise.all([
    db.user.count(),
    db.user.count({ where: { role: "DONOR" } }),
    db.user.count({ where: { role: "NGO" } }),
    db.user.count({ where: { role: "VOLUNTEER" } }),
    db.donation.count({ where: { status: { in: ["AVAILABLE", "REQUESTED"] } } }),
    db.donation.count({ where: { status: "DELIVERED" } }),
    db.donation.count({ where: { status: "CANCELLED" } }),
    db.donation.count({ where: { status: "EXPIRED" } }),
    db.delivery.count({
      where: {
        status: {
          in: [
            "ACCEPTED",
            "VOLUNTEER_ASSIGNED",
            "PICKUP_CONFIRMED",
            "IN_TRANSIT",
          ],
        },
      },
    }),
    db.nGOProfile.count({ where: { verificationStatus: "PENDING" } }),
    db.donorProfile.count({ where: { verificationStatus: "PENDING" } }),
    db.donationReport.count({
      where: { status: { in: ["OPEN", "UNDER_REVIEW"] } },
    }),
  ]);

  return {
    totalUsers,
    totalDonors,
    totalNgos,
    totalVolunteers,
    availableDonations,
    completedDonations,
    cancelledDonations,
    expiredDonations,
    cancelledAndExpiredDonations: cancelledDonations + expiredDonations,
    activeDeliveries,
    pendingNgoVerifications,
    pendingDonorVerifications,
    pendingVerificationRequests:
      pendingNgoVerifications + pendingDonorVerifications,
    openReportedDonations,
  };
}

/**
 * 2. Paginated & Filterable User Management List
 */
export async function listUsersForAdmin(adminUser, query = {}, db = prisma) {
  assertAdminActor(adminUser);

  const page = Number(query.page || 1);
  const limit = Number(query.limit || 10);

  const where = {
    ...(query.role && query.role !== "ALL" ? { role: query.role } : {}),
    ...(query.accountStatus && query.accountStatus !== "ALL"
      ? { accountStatus: query.accountStatus }
      : {}),
  };

  const rows = await db.user.findMany({
    where,
    orderBy: { createdAt: "desc" },
    include: {
      donorProfile: true,
      ngoProfile: true,
      volunteerProfile: true,
    },
  });

  let filtered = rows;
  if (query.search) {
    const term = query.search.toLowerCase();
    filtered = rows.filter((u) => {
      const text = [
        u.fullName,
        u.email,
        u.donorProfile?.organizationName,
        u.ngoProfile?.organizationName,
        u.ngoProfile?.registrationNumber,
        u.donorProfile?.fssaiOrLicenseId,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return text.includes(term);
    });
  }

  const serialized = filtered.map(serializeAdminUser);
  const paged = paginateArray(serialized, page, limit);
  return {
    users: paged.items,
    pagination: paged.pagination,
  };
}

/**
 * 3. Suspend / Reactivate / Deactivate User Account with Audit Trail
 */
export async function updateUserStatusByAdmin(
  adminUser,
  targetUserId,
  { accountStatus, reason },
  meta = {},
  db = prisma
) {
  assertAdminActor(adminUser);

  if (adminUser.id === targetUserId && accountStatus !== "ACTIVE") {
    throw AppError.badRequest(
      "Administrators cannot suspend or deactivate their own active account"
    );
  }

  const updated = await db.$transaction(async (tx) => {
    const existing = await tx.user.findUnique({
      where: { id: targetUserId },
      include: { donorProfile: true, ngoProfile: true, volunteerProfile: true },
    });

    if (!existing) {
      throw AppError.notFound("Target user account not found");
    }

    const previousStatus = existing.accountStatus;
    const isActive = accountStatus === "ACTIVE";

    const nextUser = await tx.user.update({
      where: { id: targetUserId },
      data: {
        accountStatus,
        isActive,
        ...(isActive ? {} : { tokenVersion: { increment: 1 } }),
      },
      include: { donorProfile: true, ngoProfile: true, volunteerProfile: true },
    });

    await recordAuditLog(tx, {
      actorUserId: adminUser.id,
      action: "USER_ACCOUNT_STATUS_UPDATED",
      entityType: "USER",
      entityId: targetUserId,
      summary: `Changed account status for ${existing.fullName} (${existing.role}) from ${previousStatus} to ${accountStatus}`,
      metadata: {
        previousStatus,
        newStatus: accountStatus,
        reason: reason ?? null,
      },
      ipAddress: meta.ipAddress,
    });

    return nextUser;
  });

  if (updated.ngoProfile?.id) {
    await safeRecalculateForNgo(updated.ngoProfile.id, db);
  }

  return serializeAdminUser(updated);
}

/**
 * 4. Verification Queue (NGO & Donor Profiles with Verification Notes & History)
 */
export async function listVerificationsForAdmin(adminUser, query = {}, db = prisma) {
  assertAdminActor(adminUser);

  const page = Number(query.page || 1);
  const limit = Number(query.limit || 10);
  const targetType = query.targetType || "ALL";
  const statusFilter = query.verificationStatus || "ALL";

  const statusWhere =
    statusFilter !== "ALL" ? { verificationStatus: statusFilter } : undefined;

  const [ngos, donors] = await Promise.all([
    targetType === "DONOR"
      ? []
      : db.nGOProfile.findMany({
          where: statusWhere,
          orderBy: { createdAt: "desc" },
          include: {
            user: { select: { id: true, fullName: true, accountStatus: true } },
            verificationHistory: {
              orderBy: { createdAt: "desc" },
              include: {
                reviewedBy: { select: { id: true, fullName: true, role: true } },
              },
            },
          },
        }),
    targetType === "NGO"
      ? []
      : db.donorProfile.findMany({
          where: statusWhere,
          orderBy: { createdAt: "desc" },
          include: {
            user: { select: { id: true, fullName: true, accountStatus: true } },
            verificationHistory: {
              orderBy: { createdAt: "desc" },
              include: {
                reviewedBy: { select: { id: true, fullName: true, role: true } },
              },
            },
          },
        }),
  ]);

  let combined = [
    ...ngos.map((n) => ({
      id: n.id,
      targetType: "NGO",
      userId: n.userId,
      organizationName: n.organizationName,
      contactPerson: n.contactPerson,
      credentialLabel: n.registrationNumber || "No Registration ID",
      serviceScope: `${n.serviceArea}${n.dailyMealCapacity ? ` (${n.dailyMealCapacity}/day)` : ""}`,
      accountStatus: n.user?.accountStatus ?? "ACTIVE",
      verificationStatus: n.verificationStatus,
      verifiedAt: n.verifiedAt ?? null,
      verificationNotes: n.verificationNotes ?? null,
      createdAt: n.createdAt,
      history: (n.verificationHistory || []).map(serializeVerificationHistoryEntry),
    })),
    ...donors.map((d) => ({
      id: d.id,
      targetType: "DONOR",
      userId: d.userId,
      organizationName: d.organizationName,
      contactPerson: d.user?.fullName ?? d.organizationName,
      credentialLabel: d.fssaiOrLicenseId || "No FSSAI / License ID",
      serviceScope: `${d.donorType}${d.city ? ` (${d.city})` : ""}`,
      accountStatus: d.user?.accountStatus ?? "ACTIVE",
      verificationStatus: d.verificationStatus ?? "PENDING",
      verifiedAt: d.verifiedAt ?? null,
      verificationNotes: d.verificationNotes ?? null,
      createdAt: d.createdAt,
      history: (d.verificationHistory || []).map(serializeVerificationHistoryEntry),
    })),
  ];

  if (query.search) {
    const term = query.search.toLowerCase();
    combined = combined.filter((item) =>
      [
        item.organizationName,
        item.contactPerson,
        item.credentialLabel,
        item.serviceScope,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(term)
    );
  }

  // Surface PENDING requests first, then most recent
  const priority = { PENDING: 0, REJECTED: 1, VERIFIED: 2 };
  combined.sort((a, b) => {
    const diff =
      (priority[a.verificationStatus] ?? 9) -
      (priority[b.verificationStatus] ?? 9);
    if (diff !== 0) return diff;
    return new Date(b.createdAt) - new Date(a.createdAt);
  });

  const paged = paginateArray(combined, page, limit);
  return {
    verifications: paged.items,
    pagination: paged.pagination,
  };
}

/**
 * 5a. Admin Approve / Reject NGO Verification with Verification History & Audit Log
 */
export async function verifyNgoByAdmin(
  adminUser,
  ngoProfileId,
  { verificationStatus, notes },
  meta = {},
  db = prisma
) {
  assertAdminActor(adminUser);

  const now = new Date();
  let createdNotifs = [];
  const updated = await db.$transaction(async (tx) => {
    const existing = await tx.nGOProfile.findUnique({
      where: { id: ngoProfileId },
      include: {
        user: { include: { donorProfile: true, ngoProfile: true, volunteerProfile: true } },
      },
    });

    if (!existing) {
      throw AppError.notFound("NGO profile not found");
    }

    const previousStatus = existing.verificationStatus;

    const profile = await tx.nGOProfile.update({
      where: { id: ngoProfileId },
      data: {
        verificationStatus,
        verifiedAt: verificationStatus === "VERIFIED" ? now : null,
        verificationNotes: notes ?? existing.verificationNotes ?? null,
      },
      include: {
        user: { include: { donorProfile: true, ngoProfile: true, volunteerProfile: true } },
      },
    });

    if (tx.verificationHistory?.create) {
      await tx.verificationHistory.create({
        data: {
          targetType: "NGO",
          ngoProfileId,
          previousStatus,
          newStatus: verificationStatus,
          notes: notes ?? null,
          reviewedByUserId: adminUser.id,
        },
      });
    }

    if (profile.userId) {
      createdNotifs = await createNotificationsInTx(tx, [
        {
          userId: profile.userId,
          type: "VERIFICATION_UPDATE",
          title: `NGO Verification ${verificationStatus}`,
          message: `Your NGO verification status was updated to ${verificationStatus}${
            notes ? `: ${notes}` : "."
          }`,
          referenceType: "NGO_PROFILE",
          referenceId: ngoProfileId,
        },
      ]);
    }

    await recordAuditLog(tx, {
      actorUserId: adminUser.id,
      action: "NGO_VERIFICATION_UPDATED",
      entityType: "NGO_PROFILE",
      entityId: ngoProfileId,
      summary: `Updated NGO "${existing.organizationName}" verification from ${previousStatus} to ${verificationStatus}`,
      metadata: {
        previousStatus,
        newStatus: verificationStatus,
        notes: notes ?? null,
      },
      ipAddress: meta.ipAddress,
    });

    return profile;
  });

  await broadcastPersistedNotifications(createdNotifs, db);
  await safeRecalculateForNgo(ngoProfileId, db);
  return serializeAdminUser(updated.user);
}

/**
 * 5b. Admin Approve / Reject Donor Verification with Verification History & Audit Log
 */
export async function verifyDonorByAdmin(
  adminUser,
  donorProfileId,
  { verificationStatus, notes },
  meta = {},
  db = prisma
) {
  assertAdminActor(adminUser);

  const now = new Date();
  let createdNotifs = [];
  const updated = await db.$transaction(async (tx) => {
    const existing = await tx.donorProfile.findUnique({
      where: { id: donorProfileId },
      include: {
        user: { include: { donorProfile: true, ngoProfile: true, volunteerProfile: true } },
      },
    });

    if (!existing) {
      throw AppError.notFound("Donor profile not found");
    }

    const previousStatus = existing.verificationStatus || "PENDING";

    const profile = await tx.donorProfile.update({
      where: { id: donorProfileId },
      data: {
        verificationStatus,
        verifiedAt: verificationStatus === "VERIFIED" ? now : null,
        verificationNotes: notes ?? existing.verificationNotes ?? null,
      },
      include: {
        user: { include: { donorProfile: true, ngoProfile: true, volunteerProfile: true } },
      },
    });

    if (tx.verificationHistory?.create) {
      await tx.verificationHistory.create({
        data: {
          targetType: "DONOR",
          donorProfileId,
          previousStatus,
          newStatus: verificationStatus,
          notes: notes ?? null,
          reviewedByUserId: adminUser.id,
        },
      });
    }

    if (profile.userId) {
      createdNotifs = await createNotificationsInTx(tx, [
        {
          userId: profile.userId,
          type: "VERIFICATION_UPDATE",
          title: `Donor Verification ${verificationStatus}`,
          message: `Your donor verification status was updated to ${verificationStatus}${
            notes ? `: ${notes}` : "."
          }`,
          referenceType: "DONOR_PROFILE",
          referenceId: donorProfileId,
        },
      ]);
    }

    await recordAuditLog(tx, {
      actorUserId: adminUser.id,
      action: "DONOR_VERIFICATION_UPDATED",
      entityType: "DONOR_PROFILE",
      entityId: donorProfileId,
      summary: `Updated Donor "${existing.organizationName}" verification from ${previousStatus} to ${verificationStatus}`,
      metadata: {
        previousStatus,
        newStatus: verificationStatus,
        notes: notes ?? null,
      },
      ipAddress: meta.ipAddress,
    });

    return profile;
  });

  await broadcastPersistedNotifications(createdNotifs, db);
  return serializeAdminUser(updated.user);
}

/**
 * 6. Verification History Feed
 */
export async function listVerificationHistoryForAdmin(
  adminUser,
  query = {},
  db = prisma
) {
  assertAdminActor(adminUser);

  const page = Number(query.page || 1);
  const limit = Number(query.limit || 10);

  const rows = await db.verificationHistory.findMany({
    where: {
      ...(query.targetType && query.targetType !== "ALL"
        ? { targetType: query.targetType }
        : {}),
      ...(query.status && query.status !== "ALL"
        ? { newStatus: query.status }
        : {}),
    },
    orderBy: { createdAt: "desc" },
    include: {
      ngoProfile: { select: { id: true, organizationName: true } },
      donorProfile: { select: { id: true, organizationName: true } },
      reviewedBy: { select: { id: true, fullName: true, role: true } },
    },
  });

  let mapped = rows.map(serializeVerificationHistoryEntry);
  if (query.search) {
    const term = query.search.toLowerCase();
    mapped = mapped.filter((h) =>
      [h.organizationName, h.notes, h.reviewedBy?.fullName]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(term)
    );
  }

  const paged = paginateArray(mapped, page, limit);
  return {
    history: paged.items,
    pagination: paged.pagination,
  };
}

/**
 * 7. Paginated & Filterable Donation Oversight Records
 */
export async function listDonationsForAdmin(adminUser, query = {}, db = prisma) {
  assertAdminActor(adminUser);

  try {
    await expireOverdueDonations(db);
  } catch {
    // Allow reads even if sweep skipped
  }

  const page = Number(query.page || 1);
  const limit = Number(query.limit || 10);

  const rows = await db.donation.findMany({
    where: {
      ...(query.status && query.status !== "ALL" ? { status: query.status } : {}),
      ...(query.category && query.category !== "ALL"
        ? { category: query.category }
        : {}),
    },
    orderBy: { createdAt: "desc" },
    include: {
      donorProfile: true,
      delivery: {
        select: {
          id: true,
          status: true,
          volunteerProfileId: true,
          isSharingLocation: true,
          estimatedDistanceKm: true,
          estimatedArrivalAt: true,
          assignedAt: true,
          pickedUpAt: true,
          inTransitAt: true,
          deliveredAt: true,
          cancelledAt: true,
        },
      },
      reports: {
        where: { status: { in: ["OPEN", "UNDER_REVIEW"] } },
        select: { id: true, status: true },
      },
    },
  });

  let serialized = rows.map((row) => serializeDonation(row));

  if (query.reportedOnly) {
    serialized = serialized.filter((d) => d.openReportCount > 0);
  }

  if (query.search) {
    const term = query.search.toLowerCase();
    serialized = serialized.filter((d) =>
      [
        d.title,
        d.donorProfile?.organizationName,
        d.pickupAddress,
        d.allergens,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(term)
    );
  }

  const paged = paginateArray(serialized, page, limit);
  return {
    donations: paged.items,
    pagination: paged.pagination,
  };
}

/**
 * 8. Paginated & Filterable Delivery Oversight Records (Sanitized)
 */
export async function listDeliveriesForAdmin(adminUser, query = {}, db = prisma) {
  assertAdminActor(adminUser);

  const page = Number(query.page || 1);
  const limit = Number(query.limit || 10);

  const rows = await db.delivery.findMany({
    where: {
      ...(query.status && query.status !== "ALL" ? { status: query.status } : {}),
    },
    orderBy: { updatedAt: "desc" },
    include: {
      donation: {
        select: {
          id: true,
          title: true,
          status: true,
          donorProfile: { select: { organizationName: true } },
        },
      },
      donationRequest: {
        select: {
          ngoProfile: { select: { organizationName: true } },
        },
      },
      volunteerProfile: {
        select: {
          vehicleType: true,
          user: { select: { fullName: true } },
        },
      },
    },
  });

  let mapped = rows.map(serializeAdminDelivery);
  if (query.search) {
    const term = query.search.toLowerCase();
    mapped = mapped.filter((d) =>
      [d.donationTitle, d.donorOrganization, d.ngoOrganization, d.volunteerName]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(term)
    );
  }

  const paged = paginateArray(mapped, page, limit);
  return {
    deliveries: paged.items,
    pagination: paged.pagination,
  };
}

/**
 * 9. List Reported Donations (Paginated & Filterable)
 */
export async function listReportsForAdmin(adminUser, query = {}, db = prisma) {
  assertAdminActor(adminUser);

  const page = Number(query.page || 1);
  const limit = Number(query.limit || 10);

  const rows = await db.donationReport.findMany({
    where: {
      ...(query.status && query.status !== "ALL" ? { status: query.status } : {}),
      ...(query.reason && query.reason !== "ALL" ? { reason: query.reason } : {}),
    },
    orderBy: { createdAt: "desc" },
    include: {
      donation: {
        select: {
          id: true,
          title: true,
          status: true,
          expiresAt: true,
          donorProfile: { select: { organizationName: true } },
        },
      },
      reporter: { select: { id: true, fullName: true, role: true } },
      reviewedBy: { select: { id: true, fullName: true, role: true } },
    },
  });

  let mapped = rows.map(serializeDonationReport);
  if (query.search) {
    const term = query.search.toLowerCase();
    mapped = mapped.filter((r) =>
      [
        r.donation?.title,
        r.donation?.donorOrganization,
        r.details,
        r.resolutionNotes,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(term)
    );
  }

  const paged = paginateArray(mapped, page, limit);
  return {
    reports: paged.items,
    pagination: paged.pagination,
  };
}

/**
 * 10. Admin Review Reported Donation (+ Optional Donation Suspension/Cancellation)
 */
export async function reviewReportByAdmin(
  adminUser,
  reportId,
  { status, resolutionNotes, cancelDonation = false },
  meta = {},
  db = prisma
) {
  assertAdminActor(adminUser);

  const now = new Date();
  let stoppedDeliveryId = null;
  let createdNotifs = [];

  const updatedReport = await db.$transaction(async (tx) => {
    const existing = await tx.donationReport.findUnique({
      where: { id: reportId },
      include: {
        donation: {
          include: {
            donorProfile: { select: { userId: true, organizationName: true } },
            delivery: { select: { id: true, volunteerProfileId: true, status: true } },
          },
        },
        reporter: { select: { id: true, fullName: true, role: true } },
      },
    });

    if (!existing) {
      throw AppError.notFound("Donation report not found");
    }

    const report = await tx.donationReport.update({
      where: { id: reportId },
      data: {
        status,
        resolutionNotes,
        reviewedByUserId: adminUser.id,
        reviewedAt: now,
      },
      include: {
        donation: {
          select: {
            id: true,
            title: true,
            status: true,
            expiresAt: true,
            donorProfile: { select: { organizationName: true } },
          },
        },
        reporter: { select: { id: true, fullName: true, role: true } },
        reviewedBy: { select: { id: true, fullName: true, role: true } },
      },
    });

    let donationCancelled = false;
    const notifEntries = [];
    const cancellable = new Set(["AVAILABLE", "REQUESTED", "ACCEPTED", "ASSIGNED"]);
    if (
      cancelDonation &&
      existing.donation &&
      cancellable.has(existing.donation.status)
    ) {
      await tx.donation.updateMany({
        where: {
          id: existing.donationId,
          status: { in: [...cancellable] },
        },
        data: { status: "CANCELLED", cancelledAt: now },
      });

      await tx.donationRequest.updateMany({
        where: {
          donationId: existing.donationId,
          status: { in: ["PENDING", "APPROVED"] },
        },
        data: { status: "CANCELLED", respondedAt: now },
      });

      if (existing.donation.delivery && tx.delivery?.updateMany) {
        const stopped = await tx.delivery.updateMany({
          where: {
            id: existing.donation.delivery.id,
            status: { in: ["ACCEPTED", "VOLUNTEER_ASSIGNED"] },
          },
          data: {
            status: "CANCELLED",
            cancelledAt: now,
            isSharingLocation: false,
            locationSharingStoppedAt: now,
            volunteerLatitude: null,
            volunteerLongitude: null,
            volunteerHeading: null,
            volunteerSpeedKmh: null,
            pickupTokenCiphertext: null,
            deliveryTokenCiphertext: null,
          },
        });
        if (stopped.count > 0) {
          stoppedDeliveryId = existing.donation.delivery.id;
        }
      }

      donationCancelled = true;

      if (existing.donation.donorProfile?.userId) {
        notifEntries.push({
          userId: existing.donation.donorProfile.userId,
          type: "SYSTEM",
          title: "Donation Cancelled After Safety Review",
          message: `"${existing.donation.title}" was cancelled by an administrator following a food safety/compliance report: ${resolutionNotes}`,
          referenceType: "DONATION",
          referenceId: existing.donationId,
        });
      }
    }

    if (existing.reporterUserId) {
      notifEntries.push({
        userId: existing.reporterUserId,
        type: "SYSTEM",
        title: `Report Reviewed (${status})`,
        message: `Thank you for flagging "${existing.donation?.title || "this listing"}". Admin outcome: ${resolutionNotes}`,
        referenceType: "DONATION_REPORT",
        referenceId: reportId,
      });
    }

    createdNotifs = await createNotificationsInTx(tx, notifEntries);

    await recordAuditLog(tx, {
      actorUserId: adminUser.id,
      action: donationCancelled
        ? "DONATION_REPORT_RESOLVED_AND_CANCELLED"
        : "DONATION_REPORT_REVIEWED",
      entityType: "DONATION_REPORT",
      entityId: reportId,
      summary: `Reviewed report on "${existing.donation?.title || existing.donationId}" as ${status}${
        donationCancelled ? " and cancelled donation" : ""
      }`,
      metadata: {
        previousStatus: existing.status,
        newStatus: status,
        donationId: existing.donationId,
        donationCancelled,
        resolutionNotes,
      },
      ipAddress: meta.ipAddress,
    });

    return tx.donationReport.findUnique({
      where: { id: reportId },
      include: {
        donation: {
          select: {
            id: true,
            title: true,
            status: true,
            expiresAt: true,
            donorProfile: { select: { organizationName: true } },
          },
        },
        reporter: { select: { id: true, fullName: true, role: true } },
        reviewedBy: { select: { id: true, fullName: true, role: true } },
      },
    });
  });

  await broadcastPersistedNotifications(createdNotifs, db);

  if (stoppedDeliveryId) {
    emitDeliveryEvent(stoppedDeliveryId, "delivery:location_stopped", {
      deliveryId: stoppedDeliveryId,
      stoppedAt: now.toISOString(),
      reason: "Delivery cancelled by administrator following report review",
    });
    emitDeliveryEvent(stoppedDeliveryId, "delivery:status_updated", {
      deliveryId: stoppedDeliveryId,
      status: "CANCELLED",
      isSharingLocation: false,
    });
  }

  await safeRecalculateForDonation(updatedReport.donationId, db);
  return serializeDonationReport(updatedReport);
}

/**
 * 11. View Audit Logs (Paginated & Filterable)
 */
export async function listAuditLogsForAdmin(adminUser, query = {}, db = prisma) {
  assertAdminActor(adminUser);

  const page = Number(query.page || 1);
  const limit = Number(query.limit || 15);

  const rows = await db.auditLog.findMany({
    where: {
      ...(query.action ? { action: query.action } : {}),
      ...(query.entityType ? { entityType: query.entityType } : {}),
    },
    orderBy: { createdAt: "desc" },
    include: {
      actor: { select: { id: true, fullName: true, role: true } },
    },
  });

  let mapped = rows.map((log) => ({
    id: log.id,
    action: log.action,
    entityType: log.entityType,
    entityId: log.entityId,
    summary: log.summary,
    metadata: log.metadata ?? null,
    actor: log.actor
      ? {
          id: log.actor.id,
          fullName: log.actor.fullName,
          role: log.actor.role,
        }
      : null,
    createdAt: log.createdAt,
  }));

  if (query.search) {
    const term = query.search.toLowerCase();
    mapped = mapped.filter((log) =>
      [log.action, log.entityType, log.summary, log.actor?.fullName]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(term)
    );
  }

  const paged = paginateArray(mapped, page, limit);
  return {
    auditLogs: paged.items,
    pagination: paged.pagination,
  };
}
